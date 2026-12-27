import type Database from "better-sqlite3";
import { z } from "zod";
import { LEDGER_START_LIMIT, STORE_RECHECK_DAYS, type StoreAutoStatus, type StoreDay } from "../shared/auto-ledger";
import { kstYmdFromTs } from "../shared/orderDate";
import { dayPlus } from "../shared/staff-alerts";
import { Conflict, hasTable, once, readJob, saveJob, span, startError } from "./auto-job";
import { sumTossOrders, tossOrderDays, type StoreDaySum, type TossClient } from "./tossplace-client";

type DB = Database.Database;
export const STORE_JOB = "store_sales";
const MEMO = "토스포스 자동 반영";
type Row = { id: number; amount: number; memo: string };
export const storeJob = (db: DB) => readJob(db, STORE_JOB, 6, 20);

export function initStoreAuto(db: DB) {
  // 날짜별 합계와 상품별 판매만 남긴다. 주문번호, 결제 수단, 주문한 사람은 저장하지 않는다.
  db.exec(`CREATE TABLE IF NOT EXISTS store_auto_days(date TEXT PRIMARY KEY, amount INTEGER NOT NULL, orders INTEGER NOT NULL, detail TEXT NOT NULL, checked_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS store_auto_posts(date TEXT PRIMARY KEY, sale_id INTEGER NOT NULL, amount INTEGER NOT NULL, posted_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS store_auto_kept(date TEXT PRIMARY KEY, total INTEGER NOT NULL, kept_at INTEGER NOT NULL);`);
}

/** 하루하루의 상태. 화면과 반영이 같은 판단을 쓴다. */
export function storeDays(db: DB, dates: string[], s = storeJob(db)): (StoreDay & { rows: Row[] })[] {
  const fact = db.prepare("SELECT amount,orders FROM store_auto_days WHERE date=?"), sales = db.prepare("SELECT id,amount,memo FROM store_sales WHERE sector='store' AND sale_date=? ORDER BY id");
  const posted = db.prepare("SELECT sale_id,amount FROM store_auto_posts WHERE date=?"), kept = db.prepare("SELECT total FROM store_auto_kept WHERE date=?");
  return dates.map((date) => {
    const f = fact.get(date) as { amount: number; orders: number } | undefined, rows = sales.all(date) as Row[], post = posted.get(date) as { sale_id: number; amount: number } | undefined;
    const total = f?.amount ?? null, ledger = rows.length ? rows.reduce((n, r) => n + r.amount, 0) : null;
    const ours = !!post && rows.length === 1 && rows[0].id === post.sale_id && rows[0].amount === post.amount && rows[0].memo === MEMO;
    const on = s.enabled && !!s.from && date >= s.from;
    const state: StoreDay["state"] = !on ? "before" : total === null ? (rows.length && !ours ? "hand" : "unread")
      : ours ? (post!.amount === total ? "auto" : "waiting")
      : rows.length ? (ledger === total ? "same" : "hand")
      : post ? "removed" : total > 0 ? "waiting" : "none";
    const differs = on && ["hand", "removed"].includes(state) && total !== null && total !== (ledger ?? 0) && (kept.get(date) as { total: number } | undefined)?.total !== total;
    return { date, state, total, orders: f?.orders ?? 0, ledger, differs, rows };
  });
}

/** 하루를 통째로 바꾼다. 매출 한 줄과 상품별·시간대별 판매가 늘 같은 주문에서 나온다. */
function putDay(db: DB, d: StoreDay & { rows: Row[] }, now: number) {
  let id = d.rows[0]?.id;
  if (id) db.prepare("UPDATE store_sales SET amount=?,memo=? WHERE id=?").run(d.total, MEMO, id);
  else id = Number(db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES(?,?,?,'store',?)").run(d.date, d.total, MEMO, now).lastInsertRowid);
  const detail = JSON.parse((db.prepare("SELECT detail FROM store_auto_days WHERE date=?").get(d.date) as { detail: string }).detail) as Pick<StoreDaySum, "products" | "hourly">;
  db.prepare("DELETE FROM pos_product_sales WHERE sale_date=?").run(d.date);
  db.prepare("DELETE FROM pos_hourly_sales WHERE sale_date=?").run(d.date);
  const product = db.prepare("INSERT INTO pos_product_sales(sale_date,category,product,qty,amount,created_at) VALUES(?,?,?,?,?,?)"), hourly = db.prepare("INSERT INTO pos_hourly_sales(sale_date,hour,category,qty,amount,created_at) VALUES(?,?,?,?,?,?)");
  for (const p of detail.products) product.run(d.date, p.category, p.product, p.qty, p.amount, now);
  for (const h of detail.hourly) hourly.run(d.date, h.hour, h.category, h.qty, h.amount, now);
  db.prepare("INSERT INTO store_auto_posts VALUES(?,?,?,?) ON CONFLICT(date) DO UPDATE SET sale_id=excluded.sale_id,amount=excluded.amount,posted_at=excluded.posted_at").run(d.date, id, d.total, now);
}

/** 대표 화면에 알릴 것. 켜져 있지 않으면 null. */
export function storeAutoSummary(db: DB, today: string) {
  if (!hasTable(db, "store_auto_days")) return null;
  const s = storeJob(db);
  if (!s.enabled || !s.from) return null;
  const oldest = dayPlus(today, -LEDGER_START_LIMIT), days = storeDays(db, span(s.from > oldest ? s.from : oldest, dayPlus(today, -1)), s);
  return { failed: s.lastStatus === "fail", differs: days.filter((d) => d.differs).length, until: days.filter((d) => d.total !== null).at(-1)?.date ?? null };
}

export function createStoreAuto(db: DB, toss: TossClient, now = () => Date.now()) {
  initStoreAuto(db);
  const today = () => kstYmdFromTs(now());
  const job = once(async () => {
    const s = storeJob(db), t = today(), until = dayPlus(t, -1), oldest = dayPlus(t, -LEDGER_START_LIMIT);
    if (!toss.configured()) throw new Error("토스포스 연결 정보가 없습니다. 인증 키와 매장 ID를 서버에 넣어 주세요.");
    const on = s.enabled && !!s.from, start = on ? (s.from > oldest ? s.from : oldest) : dayPlus(t, -30);
    if (start > until) return "아직 반영할 날이 없습니다. 시작일 다음 날부터 반영합니다.";
    // 오래 멈췄다면 멈춘 날부터 다시 읽는다. 판 날에서 며칠 지난 뒤 읽은 금액만 확정으로 본다.
    const settled = new Set((db.prepare("SELECT date,checked_at AS at FROM store_auto_days").all() as { date: string; at: number }[]).filter((r) => kstYmdFromTs(r.at) >= dayPlus(r.date, STORE_RECHECK_DAYS)).map((r) => r.date));
    const dates = span(start, until), first = dates.find((d) => !settled.has(d)) ?? dayPlus(until, -STORE_RECHECK_DAYS);
    const read = dates.filter((d) => d >= first), orders = await toss.orders(first), sums = sumTossOrders(orders), came = tossOrderDays(orders);
    // 매출이 있던 가게에서 주문이 하나도 오지 않으면 연결 문제다. 0원으로 덮어쓰지 않는다.
    if (!read.some((d) => sums.has(d)) && read.length >= 3) throw new Error(`${read[0]}부터 받은 주문이 하나도 없습니다. 토스포스 매장 ID를 확인해 주세요.`);
    // 매출이 있던 날의 주문이 취소 표시도 없이 통째로 빠졌으면 덜 받은 것이다. 그날은 그대로 둔다.
    const had = db.prepare("SELECT 1 FROM store_auto_days WHERE date=? AND amount>0"), lost = read.filter((d) => !came.has(d) && had.get(d));
    let added = 0, changed = 0;
    db.transaction(() => {
      const save = db.prepare("INSERT INTO store_auto_days VALUES(?,?,?,?,?) ON CONFLICT(date) DO UPDATE SET amount=excluded.amount,orders=excluded.orders,detail=excluded.detail,checked_at=excluded.checked_at");
      for (const date of read) { if (lost.includes(date)) continue; const d = sums.get(date); save.run(date, d?.amount ?? 0, d?.orders ?? 0, JSON.stringify({ products: d?.products ?? [], hourly: d?.hourly ?? [] }), now()); }
      const current = storeJob(db);
      for (const d of storeDays(db, dates, current)) if (d.state === "waiting") { if (d.rows.length) changed++; else added++; putDay(db, d, now()); }
    })();
    if (lost.length) throw new Error(`${lost[0]}${lost.length > 1 ? ` 외 ${lost.length - 1}일` : ""} 주문이 오지 않아 전에 읽은 금액을 그대로 두었습니다.`);
    if (!on) return `${read.length}일치를 확인했습니다. 장부에는 넣지 않았습니다.`;
    const differs = storeDays(db, dates).filter((d) => d.differs).length;
    return `${read.length}일 확인 · 새로 ${added}일, 고침 ${changed}일${differs ? ` · 적힌 금액과 다른 날 ${differs}일` : ""}`;
  });
  function status(): StoreAutoStatus {
    const { config, ...s } = storeJob(db), t = today();
    return { ...s, connected: toss.configured(), running: job.busy(), checkError: job.error(), today: t,
      days: storeDays(db, span(dayPlus(t, -LEDGER_START_LIMIT), dayPlus(t, -1))).map(({ rows, ...d }) => d).reverse() };
  }
  const settingsInput = z.object({ enabled: z.boolean(), from: z.string() });
  function save(body: unknown) {
    const p = settingsInput.parse(body), wrong = startError(p, storeJob(db), today());
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 바꿔 주세요.");
    if (wrong) throw new Conflict(wrong);
    if (p.enabled && !toss.configured()) throw new Conflict("토스포스 연결 정보를 먼저 넣어 주세요.");
    saveJob(db, STORE_JOB, p, today(), now()); job.clear();
    return `매장 매출 자동 반영 ${p.enabled ? `켜짐, ${p.from}부터` : "꺼짐"}`;
  }
  /** 대표가 누른 하루만 바꾼다. 화면에서 본 금액과 다르면 멈춘다. */
  function decide(date: string, what: "apply" | "keep", body: unknown) {
    const seen = z.object({ total: z.number().int(), ledger: z.number().int().nullable() }).parse(body), d = storeDays(db, [date])[0];
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 눌러 주세요.");
    if (!d.differs || d.total === null) throw new Conflict("지금은 바꿀 수 없는 날입니다.");
    if (seen.total !== d.total || seen.ledger !== d.ledger) throw new Conflict("그사이 금액이 바뀌었습니다. 다시 확인해 주세요.");
    if (what === "keep") {
      db.prepare("INSERT INTO store_auto_kept VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET total=excluded.total,kept_at=excluded.kept_at").run(date, d.total, now());
      return `매장 매출 ${date} 적힌 금액 유지`;
    }
    if (d.rows.length > 1) throw new Conflict("같은 날 매장 매출이 여러 건입니다. 기타매출에서 먼저 정리해 주세요.");
    db.transaction(() => { putDay(db, d, now()); db.prepare("DELETE FROM store_auto_kept WHERE date=?").run(date); })();
    return `매장 매출 ${date} ${d.ledger === null ? "없음" : d.ledger.toLocaleString("ko-KR") + "원"} → 토스포스 ${d.total.toLocaleString("ko-KR")}원`;
  }
  return { run: job.run, busy: job.busy, status, save, decide };
}
