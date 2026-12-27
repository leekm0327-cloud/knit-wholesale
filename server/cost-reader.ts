// 비용 읽기 열쇠. 대표가 만든 열쇠로 카드 내역과 지출을 읽기만 한다. 바꾸는 길은 두지 않는다.
//
//  1) 열쇠는 한 개만 살아 있고 30일 뒤 끊긴다. 원문은 만들 때 한 번만 보여 주고 해시만 남긴다.
//     직원 발주 기록은 카드 결제의 용도를 가리려고 함께 읽는다. 직원 이름, 메모, 구매 링크는 보내지 않는다.
//  2) 카드번호와 승인번호는 보내지 않는다. 통장에서 온 지출과 급여는 사람 이름이 섞이므로 메모를 비운다.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import type { CostAutoStatus, CostReaderStatus } from "../shared/auto-ledger";
import { kstYmdFromTs } from "../shared/orderDate";
import { safeRoute, ymd } from "./auto-job";
import { cardCurrency, takenExpenses } from "./cost-auto";
import { matchSupplies } from "./supply-match";
import { readWholesale } from "./wholesale-reader";

const DAY = 86400000, LIFE = 30 * DAY, MAX_DAYS = 93, WHOLESALE_DAYS = 400;
const PEOPLE = /급여|인건비|상여|퇴직|월급|알바|4대/;
const digest = (key: string) => createHash("sha256").update("knit-cost-reader:" + key).digest();

export function readCosts(db: Database.Database, status: CostAutoStatus, from: string, to: string) {
  const taken = takenExpenses(db), low = from.replaceAll("-", ""), high = to.replaceAll("-", "");
  const card = db.prepare(`SELECT c.id,c.at,c.merchant,c.amount,c.currency,c.type,c.state,a.category,a.sector,a.actor FROM card_lines c
    LEFT JOIN cost_actions a ON a.source='card' AND a.line_id=c.id AND a.undone_at IS NULL WHERE substr(c.at,1,8) BETWEEN ? AND ? ORDER BY c.at,c.id`).all(low, high) as any[];
  const expenses = db.prepare("SELECT id,expense_date AS date,category,sector,amount,memo FROM expenses WHERE expense_date BETWEEN ? AND ? ORDER BY expense_date,id").all(from, to) as any[];
  const supply = matchSupplies(db, from, to);
  return {
    from, to, enabled: status.enabled, startedFrom: status.from,
    card: card.map((c) => ({ at: c.at, name: c.merchant, amount: c.amount, currency: cardCurrency(c), type: c.type, state: c.state, category: c.category ?? "", sector: c.sector ?? "", by: c.actor === null ? "" : c.actor === 0 ? "auto" : "hand", supply: supply.found.get(c.id) ?? null })),
    expenses: expenses.map(({ id, memo, ...e }) => { const source = taken.get(id) ?? "hand"; return { ...e, source, memo: source === "bank" || PEOPLE.test(e.category) ? "" : memo }; }),
    asks: status.asks.filter((a) => a.source === "card" && a.date >= from && a.date <= to).map((a) => ({ date: a.date, name: a.name, amount: a.amount, foreign: a.foreign, refund: a.refund, reason: a.reason, category: a.category, suggest: a.suggest })),
    supplies: supply.orders.map(({ id, ...o }) => ({ ...o, body: o.body.slice(0, 300), matched: supply.used.has(id) })),
    categories: status.categories,
  };
}

export function registerCostReader(app: Express, db: Database.Database, owner: RequestHandler, status: () => CostAutoStatus,
  log: (req: any, action: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS cost_reader(id INTEGER PRIMARY KEY CHECK(id=1), hash BLOB NOT NULL, expires_at INTEGER NOT NULL, last_read_at INTEGER)");
  const row = () => db.prepare("SELECT * FROM cost_reader WHERE id=1 AND expires_at>?").get(now()) as { hash: Buffer; expires_at: number; last_read_at: number | null } | undefined;
  const view = (): CostReaderStatus => { const r = row(); return { expiresAt: r?.expires_at ?? null, lastReadAt: r?.last_read_at ?? null }; };
  const base = "/api/admin/cost-reader";
  app.get(base, owner, safeRoute((_req, res) => res.json(view())));
  app.post(base, owner, safeRoute(async (req, res) => {
    const key = "knitread_" + randomBytes(32).toString("hex");
    db.prepare("INSERT INTO cost_reader VALUES(1,?,?,NULL) ON CONFLICT(id) DO UPDATE SET hash=excluded.hash,expires_at=excluded.expires_at,last_read_at=NULL").run(digest(key), now() + LIFE);
    await log(req, "auto_ledger.reader", "비용 읽기 열쇠 만듦");
    res.json({ ...view(), key });
  }));
  app.delete(base, owner, safeRoute(async (req, res) => {
    db.prepare("DELETE FROM cost_reader").run();
    await log(req, "auto_ledger.reader", "비용 읽기 열쇠 끊음");
    res.json(view());
  }));
  const read = (path: string, max: number, make: (from: string, to: string) => unknown) => app.get(path, safeRoute((req, res) => {
    const key = /^Bearer (knitread_[0-9a-f]{64})$/.exec(String(req.headers.authorization ?? ""))?.[1], r = row();
    if (!key || !r || !timingSafeEqual(digest(key), r.hash)) return void res.status(401).json({ message: "읽기 열쇠가 없거나 끊겼습니다." });
    const today = kstYmdFromTs(now()), from = ymd.parse(req.query.from ?? today.slice(0, 8) + "01"), to = ymd.parse(req.query.to ?? today);
    const days = (Date.parse(to) - Date.parse(from)) / DAY;
    if (days < 0 || days > max) return void res.status(400).json({ message: `기간은 ${max}일 안에서 골라 주세요.` });
    db.prepare("UPDATE cost_reader SET last_read_at=? WHERE id=1").run(now());
    res.json(make(from, to));
  }));
  read("/api/read/costs", MAX_DAYS, (from, to) => readCosts(db, status(), from, to));
  read("/api/read/wholesale", WHOLESALE_DAYS, (from, to) => readWholesale(db, from, to));
}
