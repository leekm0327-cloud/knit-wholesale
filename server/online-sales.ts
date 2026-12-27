import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { ONLINE_CHANNELS, onlineChannelKeys, RECHECK_DAYS, START_LIMIT_DAYS, type OnlineChannel, type OnlineDay, type OnlineSalesStatus } from "../shared/online-sales";
import { paidCafe24, paidSmartstore, sumCafe24, sumSmartstore } from "../shared/sales-channels";
import { kstYmdFromTs } from "../shared/orderDate";
import { dayPlus } from "../shared/staff-alerts";
import type { Cafe24Connection, Cafe24Order } from "../shared/cafe24";
import type { SmartstoreConnection, SmartstoreOrder } from "../shared/smartstore";

type DB = Database.Database;
export type OnlineClients = {
  cafe24: { status(): Cafe24Connection; paidOrders(start: string, end: string): Promise<Cafe24Order[]> };
  smartstore: { status(): SmartstoreConnection; list(q: { date: string; page: number }): Promise<{ orders: SmartstoreOrder[]; hasMore: boolean }> };
};
export const ONLINE_JOB = "online_sales";
type Settings = { enabled: boolean; from: string; channels: OnlineChannel[]; hour: number; minute: number; lastRunAt: number; lastStatus: string; lastMessage: string };
type Fact = { date: string; channel: OnlineChannel; amount: number; orders: number; other_paid: number };
type Row = { id: number; amount: number; memo: string };
type Post = { sale_id: number; amount: number; memo: string; channels: string };

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => { const t = Date.parse(v); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v; }, "날짜를 확인해 주세요.");
const channelList = z.array(z.enum(["cafe24", "smartstore"])).min(1, "판매처를 하나 이상 골라 주세요.").transform((v) => onlineChannelKeys.filter((c) => v.includes(c)));
const hasTable = (db: DB, name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const span = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = dayPlus(d, 1)) out.push(d); return out; };

export function initOnlineSales(db: DB) {
  // 날짜별 합계만 남긴다. 주문번호와 구매자 정보는 저장하지 않는다.
  db.exec(`CREATE TABLE IF NOT EXISTS online_sales_days(date TEXT NOT NULL, channel TEXT NOT NULL, amount INTEGER NOT NULL, orders INTEGER NOT NULL, other_paid INTEGER NOT NULL DEFAULT 0, checked_at INTEGER NOT NULL, PRIMARY KEY(date,channel));
    CREATE TABLE IF NOT EXISTS online_sales_posts(date TEXT PRIMARY KEY, sale_id INTEGER NOT NULL, amount INTEGER NOT NULL, memo TEXT NOT NULL, channels TEXT NOT NULL, posted_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS online_sales_kept(date TEXT PRIMARY KEY, total INTEGER NOT NULL, kept_at INTEGER NOT NULL);`);
}

export function onlineSettings(db: DB): Settings {
  const row = hasTable(db, "automation_jobs") ? db.prepare("SELECT * FROM automation_jobs WHERE job_key=?").get(ONLINE_JOB) as any : null;
  let config: any = {};
  try { config = JSON.parse(row?.config ?? "{}"); } catch { /* 아래 기본값 */ }
  const from = ymd.safeParse(config.from), channels = channelList.safeParse(config.channels);
  return {
    enabled: row?.enabled === 1, from: from.success ? from.data : "", channels: channels.success ? channels.data : onlineChannelKeys,
    hour: row?.hour ?? 6, minute: row?.minute ?? 10, lastRunAt: row?.last_run_at ?? 0, lastStatus: row?.last_status ?? "", lastMessage: row?.last_message ?? "",
  };
}

function linkedSales(db: DB): Set<number> {
  const ids = new Set<number>();
  if (hasTable(db, "bank_online_settlements"))
    for (const r of db.prepare("SELECT sales FROM bank_online_settlements").all() as { sales: string }[])
      try { for (const id of JSON.parse(r.sales)) ids.add(id); } catch { /* 읽을 수 없는 연결은 건너뛴다 */ }
  return ids;
}

/** 하루하루의 상태. 화면과 반영이 같은 판단을 쓴다. */
export function onlineDays(db: DB, dates: string[], s = onlineSettings(db)): (OnlineDay & { rows: Row[] })[] {
  const linked = linkedSales(db);
  const facts = db.prepare("SELECT date,channel,amount,orders,other_paid FROM online_sales_days WHERE date=?");
  const sales = db.prepare("SELECT id,amount,memo FROM store_sales WHERE sector='online' AND sale_date=? ORDER BY id");
  const posted = db.prepare("SELECT sale_id,amount,memo,channels FROM online_sales_posts WHERE date=?");
  const kept = db.prepare("SELECT total FROM online_sales_kept WHERE date=?");
  return dates.map((date) => {
    const found = new Map((facts.all(date) as Fact[]).map((f) => [f.channel, f]));
    const rows = sales.all(date) as Row[], post = posted.get(date) as Post | undefined;
    const used = s.channels.map((c) => found.get(c));
    const total = used.every(Boolean) ? used.reduce((n, f) => n + f!.amount, 0) : null;
    const ledger = rows.length ? rows.reduce((n, r) => n + r.amount, 0) : null;
    const ours = !!post && rows.length === 1 && rows[0].id === post.sale_id && rows[0].amount === post.amount && rows[0].memo === post.memo;
    const on = s.enabled && !!s.from && date >= s.from;
    const state: OnlineDay["state"] = !on ? "before" : rows.length && !ours ? "hand"
      : ours && post!.channels !== s.channels.join() ? "older"
      : total === null ? "unread"
      : ours ? (post!.amount === total ? "auto" : linked.has(rows[0].id) ? "linked" : "waiting")
      : post ? "removed" : total > 0 ? "waiting" : "none";
    const keptTotal = (kept.get(date) as { total: number } | undefined)?.total;
    // 판매처를 뺀 뒤에는 예전 매출이 더 큰 것이 맞으므로, 판매처를 더했을 때만 알린다.
    const grown = state === "older" && post!.channels.split(",").every((c) => s.channels.includes(c as OnlineChannel));
    const differs = (grown || ["hand", "linked", "removed"].includes(state)) && total !== null && total !== (ledger ?? 0) && keptTotal !== total;
    const amount = (c: OnlineChannel) => found.get(c)?.amount ?? null;
    return { date, state, amounts: { cafe24: amount("cafe24"), smartstore: amount("smartstore") }, total, ledger, differs, rows,
      orders: used.reduce((n, f) => n + (f?.orders ?? 0), 0), otherPaid: used.reduce((n, f) => n + (f?.other_paid ?? 0), 0) };
  });
}

function putDay(db: DB, d: OnlineDay & { rows: Row[] }, s: Settings, now: number) {
  const memo = dayMemo(d, s);
  let id = d.rows[0]?.id;
  if (id) db.prepare("UPDATE store_sales SET amount=?,memo=? WHERE id=?").run(d.total, memo, id);
  else id = Number(db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES(?,?,?,'online',?)").run(d.date, d.total, memo, now).lastInsertRowid);
  db.prepare("INSERT INTO online_sales_posts VALUES(?,?,?,?,?,?) ON CONFLICT(date) DO UPDATE SET sale_id=excluded.sale_id,amount=excluded.amount,memo=excluded.memo,channels=excluded.channels,posted_at=excluded.posted_at").run(d.date, id, d.total, memo, s.channels.join(), now);
}
const dayMemo = (d: OnlineDay, s: Settings) => `판매처 자동 반영 · ${s.channels.map((c) => `${ONLINE_CHANNELS[c]} ${won(d.amounts[c] ?? 0)}`).join(", ")}`;
/** 자동으로 넣은 매출만 만들고 고친다. 직접 적은 금액, 통장 정산에 연결된 금액, 직접 지운 날은 그대로 둔다. */
export function postOnlineDays(db: DB, dates: string[], now: number) {
  let added = 0, changed = 0;
  db.transaction(() => {
    const s = onlineSettings(db);
    for (const d of onlineDays(db, dates, s)) {
      if (d.state !== "waiting") continue;
      if (d.rows.length) changed++; else added++;
      putDay(db, d, s, now);
    }
  })();
  return { added, changed };
}

/** 대표 화면에 알릴 것: 판매처와 다른 날, 어디까지 읽었는지. 켜져 있지 않으면 null. */
export function onlineSalesSummary(db: DB, today: string) {
  if (!hasTable(db, "online_sales_days")) return null;
  const s = onlineSettings(db);
  if (!s.enabled || !s.from) return null;
  const days = onlineDays(db, span(s.from > dayPlus(today, -START_LIMIT_DAYS) ? s.from : dayPlus(today, -START_LIMIT_DAYS), dayPlus(today, -1)), s);
  return { channels: s.channels, failed: s.lastStatus === "fail", differs: days.filter((d) => d.differs).length,
    until: days.filter((d) => d.total !== null).at(-1)?.date ?? null };
}

export function createOnlineSales(db: DB, clients: OnlineClients, now = () => Date.now()) {
  initOnlineSales(db);
  let active: Promise<string> | null = null, progress: { done: number; total: number } | null = null, checkError = "";
  const save = (date: string, channel: OnlineChannel, sum: { count: number; amount: number }, otherPaid = 0) => {
    db.prepare("INSERT INTO online_sales_days VALUES(?,?,?,?,?,?) ON CONFLICT(date,channel) DO UPDATE SET amount=excluded.amount,orders=excluded.orders,other_paid=excluded.other_paid,checked_at=excluded.checked_at")
      .run(date, channel, Math.round(sum.amount), sum.count, Math.round(otherPaid), now());
  };
  // 금액을 알 수 없는 주문이 있는 날은 0원이나 반쪽 금액으로 넣지 않고 비워 둔다. 다른 날은 그대로 반영한다.
  const unknown = new Map<string, string>();
  const skip = (date: string, channel: OnlineChannel, why: string) => {
    db.prepare("DELETE FROM online_sales_days WHERE date=? AND channel=?").run(date, channel);
    unknown.set(date, why);
  };
  const connected = (): OnlineSalesStatus["connected"] => {
    const c = clients.cafe24.status(), n = clients.smartstore.status();
    return { cafe24: { ok: c.state === "connected", message: c.message }, smartstore: { ok: n.state !== "not_configured", message: n.message } };
  };

  async function readSmartstore(dates: string[], orderIds: Set<string>) {
    for (const date of dates) {
      const rows: SmartstoreOrder[] = [];
      for (let page = 1; ; page++) {
        const part = await clients.smartstore.list({ date, page });
        rows.push(...part.orders);
        if (!part.hasMore) break;
        if (page >= 100) throw new Error(`${date} 주문이 많아 다 읽지 못했습니다.`);
      }
      rows.forEach((r) => orderIds.add(r.orderId));
      if (paidSmartstore(rows).some((r) => (r.remainingAmount ?? r.amount) === null)) skip(date, "smartstore", "금액을 알 수 없는 주문");
      else save(date, "smartstore", sumSmartstore(rows));
      if (progress) progress.done++;
    }
  }
  async function readCafe24(dates: string[], seen: Set<string>, both: boolean) {
    // 같은 주문이 두 판매처에서 함께 읽히면 스마트스토어 쪽에서만 센다.
    const orders = paidCafe24(await clients.cafe24.paidOrders(dates[0], dates[dates.length - 1]), both).filter((o) => !(o.marketOrderNo && seen.has(o.marketOrderNo)));
    const byDay = new Map<string, Cafe24Order[]>();
    for (const o of orders) {
      const at = Date.parse(o.paidAt);
      if (!Number.isFinite(at)) throw new Error("결제일을 알 수 없는 주문이 있습니다.");
      const day = kstYmdFromTs(at); byDay.set(day, [...(byDay.get(day) ?? []), o]);
    }
    db.transaction(() => { for (const date of dates) { const list = byDay.get(date) ?? [];
      if (list.some((o) => o.currency !== "KRW")) { skip(date, "cafe24", "원화가 아닌 주문"); continue; }
      if (list.some((o) => o.currentAmount === null)) { skip(date, "cafe24", "금액을 알 수 없는 주문"); continue; }
      save(date, "cafe24", sumCafe24(both ? list : list.map((o) => ({ ...o, place: "" }))), list.reduce((n, o) => n + o.otherPaid, 0)); } })();
  }

  async function check(): Promise<string> {
    const s = onlineSettings(db), today = kstYmdFromTs(now()), until = dayPlus(today, -1), recent = dayPlus(today, -RECHECK_DAYS);
    const on = s.enabled && !!s.from;
    if (s.enabled && !s.from) throw new Error("온라인 매출 화면에서 시작일을 정해 주세요.");
    const oldest = dayPlus(today, -START_LIMIT_DAYS), first = on ? (s.from > oldest ? s.from : oldest) : recent;
    // 판 날에서 30일이 지난 뒤 읽은 금액만 확정으로 본다. 그 전에 멈췄던 날은 다시 읽는다.
    const settled = (r: { date: string; at: number }) => kstYmdFromTs(r.at) >= dayPlus(r.date, RECHECK_DAYS);
    const known = new Set((db.prepare("SELECT date,MIN(checked_at) AS at FROM online_sales_days WHERE date BETWEEN ? AND ? AND channel IN (SELECT value FROM json_each(?)) GROUP BY date HAVING COUNT(*)=?").all(first, until, JSON.stringify(s.channels), s.channels.length) as { date: string; at: number }[]).filter(settled).map((r) => r.date));
    const dates = span(first, until).filter((d) => d >= recent || !known.has(d));
    if (!dates.length) return "아직 반영할 날이 없습니다. 내일부터 반영합니다.";
    progress = { done: 0, total: dates.length }; unknown.clear();
    const failures: string[] = [], links = connected(), orderIds = new Set<string>();
    for (const c of ["smartstore", "cafe24"] as const) {
      if (!s.channels.includes(c)) continue;
      try {
        if (!links[c].ok) throw new Error(links[c].message);
        if (c === "smartstore") await readSmartstore(dates, orderIds);
        // 스마트스토어 주문번호를 다 알지 못하면 겹치는 주문을 가릴 수 없다.
        else if (failures.length) throw new Error("스마트스토어를 읽은 뒤 다시 확인합니다.");
        else await readCafe24(dates, orderIds, s.channels.includes("smartstore"));
      } catch (e) { failures.push(`${ONLINE_CHANNELS[c]}: ${(e as Error).message}`); }
    }
    // 한 판매처라도 읽지 못했으면 이번에는 장부를 건드리지 않는다.
    if (failures.length) throw new Error(failures.join(" · "));
    const missing = (list: string[]) => list.length ? `${list.map((d) => `${d}(${unknown.get(d)})`).join(", ")}은 넣지 못했습니다. 기타매출에 직접 적어 주세요.` : "";
    if (!on) return `${dates.length}일치를 확인했습니다. 장부에는 넣지 않았습니다. ${missing(Array.from(unknown.keys()).sort())}`.trim();
    const all = span(first, until), r = postOnlineDays(db, all, now()), after = onlineDays(db, all);
    // 직접 적으면 알림이 멈춘다.
    const left = after.filter((d) => unknown.has(d.date) && d.state !== "hand").map((d) => d.date);
    if (left.length) throw new Error(missing(left) + " 다른 날은 반영했습니다.");
    const differs = after.filter((d) => d.differs).length;
    return `${dates.length}일 확인 · 새로 ${r.added}일, 고침 ${r.changed}일${differs ? ` · 직접 적은 금액과 다른 날 ${differs}일` : ""}`;
  }
  /** 두 번 눌러도 한 번만 돈다. */
  function run(): Promise<string> {
    if (!active) {
      checkError = "";
      active = check().catch((e) => { checkError = e.message; throw e; }).finally(() => { active = null; progress = null; });
    }
    return active;
  }
  function status(): OnlineSalesStatus {
    const s = onlineSettings(db), today = kstYmdFromTs(now()), first = dayPlus(today, -START_LIMIT_DAYS);
    return { ...s, running: progress, checkError, today, connected: connected(), days: onlineDays(db, span(first, dayPlus(today, -1)), s).map(({ rows, ...d }) => d).reverse() };
  }
  return { run, status, busy: () => !!active, clearError: () => { checkError = ""; } };
}
let service: ReturnType<typeof createOnlineSales> | null = null;
export async function runOnlineSalesJob(): Promise<string> {
  if (!service) throw new Error("판매처 연결이 준비되지 않았습니다.");
  return service.run();
}

export function registerOnlineSales(app: Express, db: DB, owner: RequestHandler, clients: OnlineClients,
  runJob: () => Promise<unknown>, log: (req: any, action: string, id: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  const sales = service = createOnlineSales(db, clients, now);
  const base = "/api/admin/online-sales";
  const safe = (fn: (req: any, res: any) => unknown): RequestHandler => (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    Promise.resolve().then(() => fn(req, res)).catch((e) => e instanceof z.ZodError ? res.status(400).json({ message: e.errors[0].message }) : next(e));
  };
  const conflict = (res: any, message: string) => res.status(409).json({ message });
  app.get(base, owner, safe((_req, res) => res.json(sales.status())));
  // 하루씩 읽어 시간이 걸리므로 시작만 하고 돌려준다. 진행은 화면이 다시 물어본다.
  app.post(base + "/check", owner, safe((_req, res) => {
    if (!sales.busy()) void (onlineSettings(db).enabled ? runJob() : sales.run()).catch(() => {});
    res.status(202).json({ ok: true });
  }));
  app.put(base + "/settings", owner, safe(async (req, res) => {
    const p = z.object({ enabled: z.boolean(), from: z.union([ymd, z.literal("")]), channels: channelList }).parse(req.body);
    const today = kstYmdFromTs(now()), before = onlineSettings(db);
    if (sales.busy()) return conflict(res, "확인하는 중입니다. 끝난 뒤 바꿔 주세요.");
    if (p.enabled && !p.from) return res.status(400).json({ message: "시작일을 정해 주세요." });
    if (p.enabled && p.from !== before.from && (p.from < dayPlus(today, -START_LIMIT_DAYS) || p.from > dayPlus(today, 31)))
      return res.status(400).json({ message: `시작일은 ${START_LIMIT_DAYS}일 전부터 한 달 뒤까지 고를 수 있습니다.` });
    const row = db.prepare("SELECT config FROM automation_jobs WHERE job_key=?").get(ONLINE_JOB) as { config: string };
    let config = {}; try { config = JSON.parse(row.config); } catch { /* 새로 적는다 */ }
    // 켠 날은 저절로 돌지 않는다. 바로 넣고 싶으면 '지금 확인'을 누른다.
    db.transaction(() => {
    // 판매처 구성이 바뀌면 겹치는 주문을 가리는 기준도 바뀐다. 읽어 둔 금액을 버리고 다시 읽는다.
    if (p.channels.join() !== before.channels.join()) db.exec("DELETE FROM online_sales_days");
    db.prepare("UPDATE automation_jobs SET enabled=?,config=?,last_run_date=CASE WHEN ?=1 AND enabled=0 THEN ? ELSE last_run_date END,updated_at=? WHERE job_key=?")
      .run(p.enabled ? 1 : 0, JSON.stringify({ ...config, from: p.from, channels: p.channels }), p.enabled ? 1 : 0, today, now(), ONLINE_JOB);
    })();
    sales.clearError();
    await log(req, "online_sales.settings", ONLINE_JOB, `온라인 매출 자동 반영 ${p.enabled ? `켜짐, ${p.from}부터` : "꺼짐"}`);
    res.json(sales.status());
  }));
  const target = (req: any) => {
    const date = ymd.parse(req.params.date), s = onlineSettings(db);
    return { s, d: onlineDays(db, [date], s)[0] };
  };
  // 대표가 누른 하루만 판매처 금액으로 바꾼다. 화면에서 본 금액과 다르면 멈춘다.
  const seenInput = z.object({ total: z.number().int(), ledger: z.number().int().nullable() });
  app.post(base + "/:date/apply", owner, safe(async (req, res) => {
    const seen = seenInput.parse(req.body);
    const { s, d } = target(req);
    if (sales.busy()) return conflict(res, "확인하는 중입니다. 끝난 뒤 눌러 주세요.");
    if (!(["hand", "removed"].includes(d.state) || (d.state === "older" && d.differs)) || d.total === null) return conflict(res, "지금은 바꿀 수 없는 날입니다.");
    if (seen.total !== d.total || seen.ledger !== d.ledger) return conflict(res, "그사이 금액이 바뀌었습니다. 다시 확인해 주세요.");
    if (d.rows.length > 1) return conflict(res, "같은 날 온라인 매출이 여러 건입니다. 기타매출에서 먼저 정리해 주세요.");
    if (d.rows[0] && linkedSales(db).has(d.rows[0].id)) return conflict(res, "통장 정산에 연결된 매출입니다. 연결을 먼저 풀어 주세요.");
    db.transaction(() => {
      putDay(db, d, s, now());
      db.prepare("DELETE FROM online_sales_kept WHERE date=?").run(d.date);
    })();
    await log(req, "online_sales.apply", d.date, `온라인 매출 ${d.date} ${d.ledger === null ? "없음" : `${won(d.ledger)}(메모: ${d.rows[0].memo || "없음"})`} → 판매처 ${won(d.total)}`);
    res.json(sales.status());
  }));
  app.post(base + "/:date/keep", owner, safe((req, res) => {
    const seen = seenInput.parse(req.body), { d } = target(req);
    if (seen.total !== d.total || seen.ledger !== d.ledger) return conflict(res, "그사이 금액이 바뀌었습니다. 다시 확인해 주세요.");
    if (!d.differs || d.total === null) return conflict(res, "다른 금액이 없습니다.");
    db.prepare("INSERT INTO online_sales_kept VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET total=excluded.total,kept_at=excluded.kept_at").run(d.date, d.total, now());
    res.json(sales.status());
  }));
}
