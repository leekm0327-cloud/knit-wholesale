import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import type { FinancialMonth, FinancialStatement } from "../shared/schema";
import { overviewPeriods, type OverviewInput, type OverviewMoney, type OverviewTask, type OverviewToday, type OwnerOverview } from "../shared/owner-overview";
import { findTopic, parseSourceList, SOURCE_LIMIT, SOURCE_ROLES, validSourceUrl, type OwnerSource, type OwnerSourceInput } from "../shared/source-map";
import { improvementSteps, type StepState } from "../shared/sales-channels";
import { effectiveOrderYm, kstYmdFromTs } from "../shared/orderDate";
import { dayPlus } from "../shared/staff-alerts";
import { readTodayTasks } from "./today-tasks";
import { onlineSalesSummary } from "./online-sales";
import { storeAutoSummary } from "./store-auto";
import { costAutoSummary } from "./cost-auto";
import { ownerMoneySummary } from "./owner-money";
import { unpriced } from "./purchase-link";

type DB = Database.Database;
type Finance = {
  getFinancialStatement(from: string, to: string, allocate?: boolean): Promise<FinancialStatement>;
  getFinancialMonthly(from: string, to: string, allocate?: boolean): Promise<FinancialMonth[]>;
  countChatUnreadForAdmin(): Promise<number>;
};
const DAY = 86400000;
const hasTable = (db: DB, name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const one = <T,>(db: DB, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T;

// 손익은 재무제표와 같은 함수로만 계산한다. 여기서 매출이나 비용을 다시 더하지 않는다.
async function readMoney(db: DB, finance: Finance, today: string): Promise<OverviewMoney> {
  const p = overviewPeriods(today);
  const current = await finance.getFinancialStatement(p.from, p.to);
  const previous = await finance.getFinancialStatement(p.previousFrom, p.previousTo);
  const months = await finance.getFinancialMonthly(p.trendFrom, p.to);
  const figures = (t: { revenue: number; netProfit: number }) => ({ revenue: t.revenue, cost: t.revenue - t.netProfit, netProfit: t.netProfit });
  const before = new Map(previous.lines.map((l) => [l.sector, l]));
  const sectors = current.lines.map((l) => ({
    sector: l.sector, label: l.label, revenue: l.revenue, netProfit: l.netProfit, previousRevenue: before.get(l.sector)?.revenue ?? 0,
  }));
  for (const l of previous.lines) {
    if (l.revenue && !sectors.some((s) => s.sector === l.sector))
      sectors.push({ sector: l.sector, label: l.label, revenue: 0, netProfit: 0, previousRevenue: l.revenue });
  }
  return {
    from: p.from, to: p.to, previousFrom: p.previousFrom, previousTo: p.previousTo,
    current: figures(current.totals), previous: figures(previous.totals), sectors,
    months: months.map((m) => ({ month: m.month, ...figures(m), partial: m.month === today.slice(0, 7) })),
    receivables: current.workingCapital.receivables, payables: current.workingCapital.payables,
    owner: ownerMoneySummary(db, p.from, p.to),
  };
}

// 앞에 올 일의 순서: 고객이 기다리는 일 → 기한이 있는 정산 → 직원이 기다리는 일 → 구매.
async function readTasks(db: DB, finance: Finance, today: string, now: number): Promise<OverviewTask[]> {
  const groups = new Map(readTodayTasks(db, true, now).groups.map((g) => [g.key, g]));
  const month = today.slice(0, 7);
  const waiting = (at: number | null) => (at ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(kstYmdFromTs(at))) / DAY)) : 0);
  const since = (days: number) => (days > 0 ? `가장 오래된 것은 ${days}일 전` : "모두 오늘 들어옴");
  const tasks: OverviewTask[] = [];
  const add = (key: string, title: string, count: number, reason: string, href: string, urgent = false) => {
    if (count > 0) tasks.push({ key, title, count, reason, href, urgent });
  };

  const order = one<{ at: number | null }>(db, "SELECT MIN(created_at) AS at FROM orders WHERE status='pending'");
  add("orders", "확정하지 않은 주문", groups.get("orders")?.count ?? 0, since(waiting(order.at)), groups.get("orders")?.href ?? "", waiting(order.at) >= 1);
  const inquiry = one<{ n: number; at: number | null }>(db, "SELECT COUNT(*) AS n,MIN(created_at) AS at FROM wholesale_inquiries WHERE status='new'");
  add("inquiries", "답하지 않은 납품 문의", inquiry.n, since(waiting(inquiry.at)), "#/admin/inquiries", waiting(inquiry.at) >= 1);
  add("chat", "읽지 않은 거래처 채팅", await finance.countChatUnreadForAdmin(), "거래처가 답을 기다리고 있음", "#/admin/chat");
  const visit = one<{ n: number; at: number | null }>(db, "SELECT COUNT(*) AS n,MIN(created_at) AS at FROM visit_requests WHERE status='new'");
  add("visits", "날짜를 정하지 않은 방문 신청", visit.n, since(waiting(visit.at)), "#/admin/visit-setups", waiting(visit.at) >= 2);

  const invoices = groups.get("invoices");
  // 월합계 세금계산서는 공급한 달의 다음 달 10일까지 발행한다. 목록은 오래된 주문부터 온다.
  const oldest = invoices?.items[0] && one<{ createdAt: number; ecountDate: string }>(db, "SELECT created_at AS createdAt,ecount_date AS ecountDate FROM orders WHERE id=?", invoices.items[0].id);
  const pastMonth = !!oldest && effectiveOrderYm(oldest) < month;
  add("invoices", "발행·확인할 세금계산서", invoices?.count ?? 0,
    pastMonth ? (Number(today.slice(8)) <= 10 ? "지난달분은 이번 달 10일까지 발행" : "지난달 이전 주문 포함 · 발행 기한이 지났는지 확인") : "이번 달 주문", invoices?.href ?? "", pastMonth);
  const deposits = groups.get("deposits");
  add("deposits", "확인하지 않은 입금", deposits?.count ?? 0, "확인해야 미수금이 맞음", deposits?.href ?? "");
  const leave = groups.get("leave"), schedule = groups.get("schedule"), supply = groups.get("supply");
  add("leave", "승인을 기다리는 연차", leave?.count ?? 0, "직원이 답을 기다리고 있음", leave?.href ?? "");
  add("schedule", "승인을 기다리는 근무 변경", schedule?.count ?? 0, "승인하면 근무표에 반영됨", schedule?.href ?? "");
  if (hasTable(db, "review_alert_items"))
    add("reviews", "새 자사몰 리뷰", one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM review_alert_items WHERE unread=1").n, "마지막으로 가져온 리뷰 기준", "#/admin/review-alerts");
  add("supply", "진행 중인 매장 발주", supply?.count ?? 0, "발주 필요·입고·환불 대기", supply?.href ?? "");
  const beans = new Set((db.prepare("SELECT items FROM purchases").all() as { items: string }[]).flatMap((p) => unpriced(JSON.parse(p.items || "[]")).map((i) => i.name)));
  add("unpriced", "매입가가 정해지지 않은 원두", beans.size, "정하기 전까지 비용이 실제보다 적게 보임", "#/admin/purchases");
  const online = onlineSalesSummary(db, today);
  if (online?.failed) add("online-failed", "온라인 매출 반영 실패", 1, "판매처를 읽지 못해 매출이 빠져 있음", "#/admin/online-sales", true);
  add("online-differs", "판매처와 다른 온라인 매출", online?.differs ?? 0, "직접 적은 금액과 판매처 금액이 다름", "#/admin/online-sales");
  const store = storeAutoSummary(db, today), cost = costAutoSummary(db), ledger = "#/admin/auto-ledger";
  if (store?.failed) add("store-failed", "매장 매출 반영 실패", 1, "토스포스를 읽지 못해 매출이 빠져 있음", ledger, true);
  add("store-differs", "토스포스와 다른 매장 매출", store?.differs ?? 0, "적힌 금액과 토스포스 금액이 다름", ledger);
  if (cost?.failed) add("cost-failed", "비용 반영 실패", 1, "통장이나 카드를 읽지 못해 비용이 빠져 있음", ledger, true);
  add("cost-ask", "정하지 않은 비용", cost?.asks ?? 0, "한 번 정하면 다음부터 저절로 들어감", ledger);
  const written = one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM expenses WHERE substr(expense_date,1,7)=?", month).n;
  if (written === 0 && Number(today.slice(8)) >= 10)
    add("expenses", "이번 달 지출 입력", 1, "입력하지 않으면 이익이 실제보다 커 보임", "#/admin/money");
  // 급한 일을 앞으로. 같은 급함 안에서는 위에서 정한 순서를 지킨다.
  return tasks.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}

// 숫자마다 마지막 입력일을 같이 보여 준다. 빠진 입력은 이익을 부풀린다.
function readInputs(db: DB, today: string): OverviewInput[] {
  const list: OverviewInput[] = [];
  const add = (key: string, label: string, date: string | null, limit: number, href: string) => {
    const days = date ? Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / DAY)) : null;
    list.push({ key, label, date, days, late: days === null || days > limit, href });
  };
  const last = (sql: string) => one<{ d: string | null }>(db, sql, today).d;
  const store = storeAutoSummary(db, today);
  if (store) add("store", "매장 매출", store.until, 2, "/admin/auto-ledger");
  else add("store", "매장 매출", last("SELECT MAX(sale_date) AS d FROM store_sales WHERE sector='store' AND sale_date<=?"), 3, "/admin/store-sales");
  add("pos", "POS 상품별 판매", last("SELECT MAX(sale_date) AS d FROM pos_product_sales WHERE sale_date<=?"), 7, "/admin/pos-sales");
  // 자동 반영을 켜면 매출이 없는 날도 있으므로, 판매처를 어디까지 읽었는지로 본다.
  const online = onlineSalesSummary(db, today);
  if (online) add("online", "온라인 매출", online.until, 2, "/admin/online-sales");
  else add("online", "온라인 매출", last("SELECT MAX(sale_date) AS d FROM store_sales WHERE sector='online' AND sale_date<=?"), 31, "/admin/store-sales");
  add("bank", "통장 내역", last("SELECT MAX(substr(at,1,4)||'-'||substr(at,5,2)||'-'||substr(at,7,2)) AS d FROM bank_review WHERE environment='production' AND substr(at,1,8)<=replace(?,'-','')"), 3, "/admin/bank-review");
  add("expenses", "지출", last("SELECT MAX(expense_date) AS d FROM expenses WHERE expense_date<=?"), 7, "/admin/money");
  add("purchases", "원두 발주", last("SELECT MAX(purchase_date) AS d FROM purchases WHERE purchase_date<=?"), 14, "/admin/purchases");
  const stock = one<{ at: number | null }>(db, "SELECT MAX(updated_at) AS at FROM staff_bean_stock WHERE tracked=1").at;
  add("stock", "원두 재고 실측", stock ? kstYmdFromTs(stock) : null, 7, "/admin");
  return list;
}

function readNow(db: DB, today: string): OverviewToday {
  const until = dayPlus(today, 7);
  const staff = db.prepare("SELECT DISTINCT COALESCE(p.name,'미등록 직원') AS name FROM shifts s LEFT JOIN staff p ON p.id=s.staff_id WHERE s.work_date=? ORDER BY s.start_time").all(today) as { name: string }[];
  const low = db.prepare("SELECT p.name FROM staff_bean_stock s JOIN products p ON p.id=s.product_id WHERE s.tracked=1 AND s.grams IS NOT NULL AND s.minimum_grams IS NOT NULL AND s.grams<s.minimum_grams ORDER BY p.sort_order,p.id").all() as { name: string }[];
  const receiving = one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM supply_order_meta WHERE status IN ('ordered','partial')").n;
  const events = db.prepare("SELECT title,start_date AS date FROM staff_events WHERE start_date<=? AND end_date>=?").all(until, today) as { title: string; date: string }[];
  const visits = db.prepare("SELECT business_name AS name,substr(confirmed_date,1,10) AS date FROM visit_requests WHERE status='confirmed' AND substr(confirmed_date,1,10) BETWEEN ? AND ?").all(today, until) as { name: string; date: string }[];
  return {
    staff: staff.map((s) => s.name), lowStock: low.map((s) => s.name), receiving,
    events: [
      ...events.map((e) => ({ date: e.date, title: e.title, href: "/admin/operations-calendar" })),
      ...visits.map((v) => ({ date: v.date, title: `${v.name} 방문 세팅`, href: "/admin/visit-setups" })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function initOwnerSteps(db: DB) {
  db.exec("CREATE TABLE IF NOT EXISTS owner_steps(key TEXT PRIMARY KEY, done_at INTEGER NOT NULL)");
}
function readSteps(db: DB): StepState[] {
  const done = new Map((db.prepare("SELECT key,done_at AS doneAt FROM owner_steps").all() as { key: string; doneAt: number }[]).map((s) => [s.key, s.doneAt]));
  return improvementSteps.map((s) => ({ key: s.key, doneAt: done.get(s.key) ?? null }));
}

export async function readOwnerOverview(db: DB, finance: Finance, now = Date.now()): Promise<OwnerOverview> {
  const today = kstYmdFromTs(now);
  const section = async <T,>(name: string, read: () => T | Promise<T>): Promise<T | null> => {
    try { return await read(); } catch (error) { console.error(`[owner-overview] ${name}`, error); return null; }
  };
  return {
    checkedAt: now, today,
    money: await section("money", () => readMoney(db, finance, today)),
    tasks: await section("tasks", () => readTasks(db, finance, today, now)),
    inputs: await section("inputs", () => readInputs(db, today)),
    now: await section("now", () => readNow(db, today)),
    steps: await section("steps", () => readSteps(db)),
    autoChannels: (await section("autoChannels", () => [...(onlineSalesSummary(db, today)?.channels ?? []), ...(storeAutoSummary(db, today) ? ["store"] : [])])) ?? [],
  };
}

export function initOwnerSources(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS owner_sources(
    id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT NOT NULL, title TEXT NOT NULL, place TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'reference', url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)`);
}
const selectSource = "SELECT id,topic,title,place,role,url,note,updated_at AS updatedAt FROM owner_sources";
export const listOwnerSources = (db: DB) =>
  db.prepare(`${selectSource} ORDER BY CASE role WHEN 'origin' THEN 0 WHEN 'reference' THEN 1 ELSE 2 END,updated_at DESC,id`).all() as OwnerSource[];

const sourceInput = z.object({
  topic: z.string().refine((v) => !!findTopic(v), "주제를 골라 주세요."),
  title: z.string().trim().min(1, "이름을 적어 주세요.").max(SOURCE_LIMIT.title, "이름이 너무 깁니다."),
  place: z.string().trim().max(SOURCE_LIMIT.place, "위치가 너무 깁니다.").default(""),
  role: z.enum(SOURCE_ROLES),
  url: z.string().trim().max(SOURCE_LIMIT.url, "주소가 너무 깁니다.").refine(validSourceUrl, "주소는 https로 시작해야 합니다.").default(""),
  note: z.string().trim().max(SOURCE_LIMIT.note, "메모가 너무 깁니다.").default(""),
});

/** 같은 주소(주소가 없으면 같은 주제·이름)는 새로 만들지 않고 고친다. 여러 번 넣어도 늘어나지 않는다. */
export function importOwnerSources(db: DB, rows: OwnerSourceInput[], now = Date.now()) {
  let added = 0, updated = 0;
  db.transaction(() => {
    for (const r of rows) {
      const found = (r.url
        ? db.prepare("SELECT id FROM owner_sources WHERE url=? AND topic=?").get(r.url, r.topic)
        : db.prepare("SELECT id FROM owner_sources WHERE url='' AND topic=? AND title=?").get(r.topic, r.title)) as { id: number } | undefined;
      if (found) {
        db.prepare("UPDATE owner_sources SET title=?,place=?,role=?,note=?,updated_at=? WHERE id=?").run(r.title, r.place, r.role, r.note, now, found.id);
        updated++;
      } else {
        db.prepare("INSERT INTO owner_sources(topic,title,place,role,url,note,updated_at) VALUES(?,?,?,?,?,?,?)").run(r.topic, r.title, r.place, r.role, r.url, r.note, now);
        added++;
      }
    }
  })();
  return { added, updated };
}

export function registerOwnerOverview(app: Express, db: DB, owner: RequestHandler, finance: Finance) {
  initOwnerSources(db);
  initOwnerSteps(db);
  const safe = (fn: (req: any, res: any) => unknown): RequestHandler => (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    Promise.resolve().then(() => fn(req, res)).catch((e) =>
      e instanceof z.ZodError ? res.status(400).json({ message: e.errors[0].message }) : next(e));
  };
  const id = (v: unknown) => z.coerce.number().int().positive().parse(v);
  const missing = (res: any) => res.status(404).json({ message: "이미 지웠거나 없는 자료입니다." });

  app.get("/api/admin/overview", owner, safe(async (_req, res) => res.json(await readOwnerOverview(db, finance))));
  app.put("/api/admin/overview/steps/:key", owner, safe((req, res) => {
    const key = z.string().refine((v) => improvementSteps.some((s) => s.key === v), "없는 항목입니다.").parse(req.params.key);
    const { done } = z.object({ done: z.boolean() }).parse(req.body);
    if (done) db.prepare("INSERT INTO owner_steps(key,done_at) VALUES(?,?) ON CONFLICT(key) DO NOTHING").run(key, Date.now());
    else db.prepare("DELETE FROM owner_steps WHERE key=?").run(key);
    res.json(readSteps(db));
  }));
  app.get("/api/admin/sources", owner, safe((_req, res) => res.json(listOwnerSources(db))));
  app.post("/api/admin/sources", owner, safe((req, res) => {
    const p = sourceInput.parse(req.body);
    const r = db.prepare("INSERT INTO owner_sources(topic,title,place,role,url,note,updated_at) VALUES(?,?,?,?,?,?,?)").run(p.topic, p.title, p.place, p.role, p.url, p.note, Date.now());
    res.json(db.prepare(`${selectSource} WHERE id=?`).get(r.lastInsertRowid));
  }));
  app.post("/api/admin/sources/import", owner, safe((req, res) => {
    const { text } = z.object({ text: z.string().min(1, "넣을 목록이 없습니다.").max(400000, "목록이 너무 큽니다.") }).parse(req.body);
    const { rows, errors } = parseSourceList(text);
    // 한 줄이라도 틀리면 아무것도 넣지 않는다.
    if (errors.length) return res.status(400).json({ message: errors.slice(0, 3).join(" ") });
    if (!rows.length) return res.status(400).json({ message: "넣을 목록이 없습니다." });
    res.json(importOwnerSources(db, rows));
  }));
  app.put("/api/admin/sources/:id", owner, safe((req, res) => {
    const p = sourceInput.parse(req.body);
    const r = db.prepare("UPDATE owner_sources SET topic=?,title=?,place=?,role=?,url=?,note=?,updated_at=? WHERE id=?").run(p.topic, p.title, p.place, p.role, p.url, p.note, Date.now(), id(req.params.id));
    return r.changes ? res.json({ ok: true }) : missing(res);
  }));
  app.delete("/api/admin/sources/:id", owner, safe((req, res) =>
    db.prepare("DELETE FROM owner_sources WHERE id=?").run(id(req.params.id)).changes ? res.json({ ok: true }) : missing(res)));
}
