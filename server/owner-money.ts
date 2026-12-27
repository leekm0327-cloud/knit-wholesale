// 대표 개인 가계부. 모든 주소가 대표 전용이고, 내역은 활동 기록에 남기지 않는다.
//
//  1) 회사에서 가져온 돈은 비용이 아니다. 가계부에만 들어온 돈으로 적고 회사 이익은 그대로 둔다.
//  2) 대표가 개인 돈으로 낸 회사 비용은 지출에 한 번 적고, 생활비에서는 뺀다.
import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import type { CostAsk } from "../shared/auto-ledger";
import { DRAW_CATEGORY, UNSORTED, type OwnerFront, type OwnerMoney, type OwnerMoneySums, type OwnerTaken } from "../shared/owner-money";
import { kstYmdFromTs } from "../shared/orderDate";
import { sectorSchema } from "../shared/schema";
import { dayPlus } from "../shared/staff-alerts";
import { Conflict, hasTable, safeRoute } from "./auto-job";
import { merchantKey } from "./expense-import";

type DB = Database.Database;

export function initOwnerMoney(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS personal_rules(merchant_key TEXT PRIMARY KEY, category_id INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS owner_fronts(id INTEGER PRIMARY KEY, ledger_id INTEGER NOT NULL UNIQUE, expense_id INTEGER NOT NULL, repaid_at INTEGER, created_at INTEGER NOT NULL);`);
}

function categoryId(db: DB, name: string, type: "income" | "expense", now: number): number {
  const found = db.prepare("SELECT id FROM personal_categories WHERE type=? AND name=? ORDER BY id LIMIT 1").get(type, name) as { id: number } | undefined;
  return found?.id ?? Number(db.prepare("INSERT INTO personal_categories(name,type,created_at) VALUES(?,?,?)").run(name, type, now).lastInsertRowid);
}
/** 전에 정한 가게면 그 분류, 아니면 아직 나누지 않은 분류 */
export function personalCategoryFor(db: DB, name: string, now = Date.now()): number {
  const known = db.prepare("SELECT r.category_id AS id FROM personal_rules r JOIN personal_categories c ON c.id=r.category_id AND c.type='expense' WHERE r.merchant_key=?").get(merchantKey(name)) as { id: number } | undefined;
  return known?.id ?? categoryId(db, UNSORTED, "expense", now);
}
export const addDraw = (db: DB, date: string, amount: number, name: string, now: number) =>
  Number(db.prepare("INSERT INTO personal_ledger(date,type,category_id,amount,memo,created_at) VALUES(?,'income',?,?,?,?)").run(date, categoryId(db, DRAW_CATEGORY, "income", now), amount, name, now).lastInsertRowid);

// 가계부 줄이나 지출을 다른 화면에서 지웠다면 대신 낸 돈으로 보지 않는다.
const FRONTS = "owner_fronts f JOIN personal_ledger l ON l.id=f.ledger_id JOIN expenses e ON e.id=f.expense_id";
export const openFront = (db: DB, amount: number) => (db.prepare(`SELECT f.id FROM ${FRONTS} WHERE f.repaid_at IS NULL AND l.amount=? ORDER BY l.date,f.id LIMIT 1`).get(amount) as { id: number } | undefined)?.id;
export const setRepaid = (db: DB, id: number, at: number | null) => db.prepare("UPDATE owner_fronts SET repaid_at=? WHERE id=?").run(at, id);
/** 자동 반영이 만든 가계부 쪽 기록을 되돌린다. */
export function revertPersonal(db: DB, a: { kind: string; target_id: number | null }) {
  if (a.kind === "personal" || a.kind === "draw") {
    db.prepare("DELETE FROM personal_ledger WHERE id=?").run(a.target_id);
  } else if (a.kind === "repay") setRepaid(db, a.target_id!, null);
}

/** 이름만 보고 대표 본인 계좌로 보낸 돈 같은지 가린다. 저절로 정하지 않고 물어볼 때만 쓴다. */
export function ownTransfer(db: DB): (name: string) => boolean {
  const me = db.prepare("SELECT manager_name AS name FROM customers WHERE role='admin' AND admin_role='owner' ORDER BY id LIMIT 1").get() as { name: string | null } | undefined;
  const name = String(me?.name ?? "").replace(/\s/g, "");
  return (raw) => { const s = String(raw).replace(/\s/g, ""); return !/이자|대출|원리금/.test(s) && ((name.length >= 2 && s.includes(name)) || /뱅크|은행/.test(s)); };
}

const LIVE = "cost_actions a JOIN personal_ledger l ON l.id=a.target_id WHERE a.undone_at IS NULL";
const sum = (rows: { amount: number }[]) => rows.reduce((n, r) => n + r.amount, 0);
function read(db: DB, from: string, to: string) {
  const fronts = (db.prepare(`SELECT f.id,l.date,l.memo AS name,l.amount,e.category,f.repaid_at IS NOT NULL AS repaid FROM ${FRONTS} WHERE l.date<=? AND (l.date>=? OR f.repaid_at IS NULL) ORDER BY l.date DESC,f.id DESC`).all(to, from) as (Omit<OwnerFront, "repaid"> & { repaid: number })[])
    .map((f) => ({ ...f, repaid: !!f.repaid }));
  const entries = (db.prepare(`SELECT l.id,l.date,l.memo AS name,l.amount,l.category_id AS categoryId,EXISTS(SELECT 1 FROM cost_actions a WHERE a.kind='personal' AND a.target_id=l.id AND a.undone_at IS NULL) AS company FROM personal_ledger l
    WHERE l.type='expense' AND l.date BETWEEN ? AND ? AND l.id NOT IN (SELECT f.ledger_id FROM ${FRONTS}) ORDER BY l.date DESC,l.id DESC`).all(from, to) as any[]).map((e) => ({ ...e, company: !!e.company }));
  const takenList = db.prepare(`SELECT a.id AS actionId,l.date,l.memo AS name,l.amount,a.kind FROM ${LIVE} AND a.kind IN ('draw','personal') AND l.date BETWEEN ? AND ? ORDER BY l.date DESC,a.id DESC`).all(from, to) as OwnerTaken[];
  const incomes = db.prepare(`SELECT l.id,l.date,CASE l.memo WHEN '' THEN COALESCE(c.name,'') ELSE l.memo END AS name,l.amount FROM personal_ledger l LEFT JOIN personal_categories c ON c.id=l.category_id
    WHERE l.type='income' AND l.date BETWEEN ? AND ? AND l.id NOT IN (SELECT target_id FROM cost_actions WHERE kind='draw' AND undone_at IS NULL) ORDER BY l.date DESC,l.id DESC`).all(from, to) as OwnerMoney["incomes"];
  const sums: OwnerMoneySums = { taken: sum(takenList), other: sum(incomes), spent: sum(entries), fronted: sum(fronts.filter((f) => !f.repaid && f.date >= from)) };
  return { ...sums, entries, takenList, incomes, fronts };
}
/** 토탈 대시보드에 보여 줄 회사와 대표 사이의 돈 */
export function ownerMoneySummary(db: DB, from: string, to: string) {
  if (!hasTable(db, "owner_fronts") || !hasTable(db, "cost_actions")) return { taken: 0, owed: 0 };
  return { taken: read(db, from, to).taken, owed: sum(db.prepare(`SELECT l.amount FROM ${FRONTS} WHERE f.repaid_at IS NULL`).all() as { amount: number }[]) };
}

type Cost = { asks: () => CostAsk[]; decide: (source: "bank" | "card", id: number, body: unknown, actor: number) => { message: string }; undo: (id: number, actor: number) => unknown };
export function registerOwnerMoney(app: Express, db: DB, owner: RequestHandler, cost: Cost, now = () => Date.now()) {
  const base = "/api/admin/owner-money", id = (req: any) => z.coerce.number().int().positive().parse(req.params.id);
  const actor = (req: any) => z.number().int().positive().parse(req.session.userId);
  const costCategories = () => db.prepare("SELECT name,sector FROM fixed_cost_items WHERE active=1 ORDER BY sort_order,id").all() as { name: string; sector: string }[];
  const expenseCategory = (n: number) => { if (!db.prepare("SELECT 1 FROM personal_categories WHERE id=? AND type='expense'").get(n)) throw new Conflict("분류를 골라 주세요."); return n; };
  const route = (fn: (req: any, res: any) => unknown): RequestHandler => safeRoute((req, res) => { res.setHeader("Cache-Control", "no-store"); return fn(req, res); });

  function view(month: string): OwnerMoney {
    const today = kstYmdFromTs(now()), current = month === today.slice(0, 7), from = month + "-01", to = month + "-31";
    const before = dayPlus(from, -1).slice(0, 7), prior = read(db, before + "-01", current ? `${before}-${today.slice(8)}` : before + "-31");
    const mine = ownTransfer(db), all = cost.asks(), asks = all.filter((a) => a.suggest === "personal" || (a.source === "bank" && mine(a.name)));
    const booked = (db.prepare("SELECT a.id AS actionId,b.at,b.remark AS name,b.withdraw AS amount FROM cost_actions a JOIN bank_review b ON b.id=a.line_id WHERE a.source='bank' AND a.kind='expense' AND a.undone_at IS NULL AND EXISTS(SELECT 1 FROM bank_live_postings p WHERE p.id=a.posting_id AND p.cancelled_at IS NULL) AND substr(b.at,1,6)=? ORDER BY b.at DESC").all(month.replace("-", "")) as any[])
      .filter((b) => mine(b.name)).map(({ at, ...b }) => ({ ...b, date: `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}` }));
    return { month, today, ...read(db, from, to), previousSpent: prior.entries.length ? prior.spent : null, booked, costCategories: costCategories(),
      categories: db.prepare("SELECT id,name FROM personal_categories WHERE type='expense' ORDER BY id").all() as { id: number; name: string }[],
      asks: asks.map((a) => ({ ...a, repayable: a.source === "bank" && openFront(db, a.amount) !== undefined })), otherAsks: all.length - asks.length };
  }
  app.get(base, owner, route((req, res) => res.json(view(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(req.query.month ?? kstYmdFromTs(now()).slice(0, 7))))));

  app.post(base + "/entries", owner, route((req, res) => {
    const p = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => Number.isFinite(Date.parse(d)) && d <= kstYmdFromTs(now()), "날짜를 확인해 주세요."), name: z.string().trim().max(100), amount: z.number().int().positive("금액을 적어 주세요.").max(1e12), categoryId: z.number().int().positive() }).parse(req.body);
    db.prepare("INSERT INTO personal_ledger(date,type,category_id,amount,memo,created_at) VALUES(?,'expense',?,?,?,?)").run(p.date, expenseCategory(p.categoryId), p.amount, p.name, now());
    res.json({ message: "적었습니다." });
  }));
  app.delete(base + "/entries/:id", owner, route((req, res) => {
    const n = id(req);
    if (db.prepare("SELECT 1 FROM cost_actions WHERE kind IN ('personal','draw') AND target_id=? AND undone_at IS NULL UNION SELECT 1 FROM owner_fronts WHERE ledger_id=?").get(n, n)) throw new Conflict("회사 돈과 연결된 내역은 되돌리기로 바꿔 주세요.");
    if (!db.prepare("DELETE FROM personal_ledger WHERE id=? AND type='expense'").run(n).changes) throw new Conflict("이미 지운 내역입니다.");
    res.json({ message: "지웠습니다." });
  }));
  // 분류를 바꾸면 같은 가게를 기억한다. 아직 나누지 않은 같은 가게 내역도 함께 옮긴다.
  app.put(base + "/entries/:id/category", owner, route((req, res) => {
    const p = z.object({ categoryId: z.number().int().positive() }).parse(req.body), to = expenseCategory(p.categoryId), n = id(req);
    const row = db.prepare("SELECT memo FROM personal_ledger WHERE id=? AND type='expense'").get(n) as { memo: string } | undefined;
    if (!row) throw new Conflict("이미 지운 내역입니다.");
    const key = merchantKey(row.memo), unsorted = categoryId(db, UNSORTED, "expense", now());
    const moved = db.transaction(() => {
      const move = db.prepare("UPDATE personal_ledger SET category_id=? WHERE id=?");
      move.run(to, n);
      if (!key || to === unsorted) { db.prepare("DELETE FROM personal_rules WHERE merchant_key=?").run(key); return 0; }
      db.prepare("INSERT INTO personal_rules VALUES(?,?) ON CONFLICT(merchant_key) DO UPDATE SET category_id=excluded.category_id").run(key, to);
      const same = (db.prepare("SELECT id,memo FROM personal_ledger WHERE type='expense' AND category_id=?").all(unsorted) as { id: number; memo: string }[]).filter((r) => merchantKey(r.memo) === key);
      for (const r of same) move.run(to, r.id);
      return same.length;
    })();
    res.json({ message: moved ? `같은 곳 ${moved}건도 함께 옮겼습니다.` : "분류를 바꿨습니다." });
  }));

  app.post(base + "/fronts", owner, route((req, res) => {
    const p = z.object({ ledgerId: z.number().int().positive(), category: z.string().trim().min(1), sector: sectorSchema }).parse(req.body);
    if (!costCategories().some((c) => c.name === p.category)) throw new Conflict("비용 항목을 골라 주세요.");
    db.transaction(() => {
      const l = db.prepare("SELECT date,memo,amount FROM personal_ledger WHERE id=? AND type='expense'").get(p.ledgerId) as { date: string; memo: string; amount: number } | undefined;
      if (!l || l.amount <= 0) throw new Conflict("회사 비용으로 바꿀 수 없는 내역입니다.");
      if (db.prepare("SELECT 1 FROM cost_actions WHERE kind='personal' AND target_id=? AND undone_at IS NULL").get(p.ledgerId)) throw new Conflict("회사 돈으로 낸 내역입니다. 매출·비용 자동 반영에서 바꿔 주세요.");
      if (db.prepare(`SELECT 1 FROM ${FRONTS} WHERE f.ledger_id=?`).get(p.ledgerId)) throw new Conflict("이미 회사 비용으로 넣은 내역입니다.");
      const expense = db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,?,?)").run(l.date, p.category, l.amount, l.memo, p.sector, now()).lastInsertRowid;
      db.prepare("DELETE FROM owner_fronts WHERE ledger_id=?").run(p.ledgerId);
      db.prepare("INSERT INTO owner_fronts(ledger_id,expense_id,created_at) VALUES(?,?,?)").run(p.ledgerId, expense, now());
    })();
    res.json({ message: "회사 비용에 넣었습니다." });
  }));
  const settled = (n: number) => !!db.prepare("SELECT 1 FROM cost_actions WHERE kind='repay' AND target_id=? AND undone_at IS NULL").get(n);
  const front = (n: number) => { const f = db.prepare("SELECT * FROM owner_fronts WHERE id=?").get(n) as { id: number; expense_id: number; repaid_at: number | null } | undefined; if (!f) throw new Conflict("이미 바뀐 내역입니다."); return f; };
  app.put(base + "/fronts/:id/repaid", owner, route((req, res) => {
    const f = front(id(req)), on = z.object({ on: z.boolean() }).parse(req.body).on;
    if (!on && settled(f.id)) throw new Conflict("통장 이체와 연결된 내역입니다. 매출·비용 자동 반영에서 되돌려 주세요.");
    setRepaid(db, f.id, on ? now() : null);
    res.json({ message: on ? "돌려받은 것으로 적었습니다." : "다시 받을 돈으로 바꿨습니다." });
  }));
  app.delete(base + "/fronts/:id", owner, route((req, res) => {
    const f = front(id(req));
    if (f.repaid_at) throw new Conflict("이미 돌려받은 내역입니다.");
    // 통장이나 카드 한 줄과 짝지어진 지출을 지우면 그 줄이 빈 곳을 가리킨다.
    if (db.prepare("SELECT 1 FROM cost_actions WHERE kind IN ('link','exclude') AND target_id=? AND undone_at IS NULL").get(f.expense_id)) throw new Conflict("통장이나 카드 내역과 연결된 지출입니다. 매출·비용 자동 반영에서 먼저 되돌려 주세요.");
    db.transaction(() => { db.prepare("DELETE FROM expenses WHERE id=?").run(f.expense_id); db.prepare("DELETE FROM owner_fronts WHERE id=?").run(f.id); })();
    res.json({ message: "생활비로 되돌렸습니다." });
  }));

  app.post(base + "/asks/:source/:id", owner, route((req, res) => {
    const source = z.enum(["bank", "card"]).parse(req.params.source), line = id(req), { message } = cost.decide(source, line, req.body, actor(req));
    const a = db.prepare("SELECT id FROM cost_actions WHERE source=? AND line_id=? AND undone_at IS NULL").get(source, line) as { id: number } | undefined;
    res.json({ message, undo: a?.id ?? null });
  }));
  app.post(base + "/actions/:id/undo", owner, route((req, res) => { cost.undo(id(req), actor(req)); res.json({ message: "되돌렸습니다. 다시 골라 주세요." }); }));
}
