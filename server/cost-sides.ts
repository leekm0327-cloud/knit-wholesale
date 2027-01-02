// 매장 비용 옮기기. 공통에 적힌 급여, 임대료, 매장 재료를 매장으로 옮기고 다음 달 자동 분류까지 맞춘다.
//
//  1) 대표가 목록을 보고 확인을 눌러야 바뀐다. 금액과 날짜는 바꾸지 않는다.
//  2) 매장 비용이 분명한 것만 미리 고른다. 나머지는 대표가 고르기 전에는 공통에 그대로 둔다.
//  3) 용도가 섞이거나 보낸 곳을 알 수 없는 것은 저절로 넣지 않고, 비용 자동 반영의 확인할 목록에서 매번 묻게 한다.
//  4) 통장에서 들어온 지출은 장부에서 바로 고칠 수 없어, 통장 반영을 취소하고 같은 금액으로 다시 넣는다.
import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { STOCK_ITEM, type CostPool, type CostSideGroup, type CostSides } from "../shared/cost-sides";
import { kstYmdFromTs } from "../shared/orderDate";
import { SECTOR_LABEL, sectorSchema, type FinancialStatement } from "../shared/schema";
import { Conflict, safeRoute } from "./auto-job";
import type { BankLive } from "./bank-review";
import { merchantKey } from "./expense-import";
import { currentCategory } from "./storage";

type DB = Database.Database;
type Spent = { id: number; date: string; category: string; amount: number; memo: string; sector: string; name: string; bank: number | null; posting: number | null; postingMemo: string | null };
type Rule = { merchant_key: string; sample_name: string; category: string; sector: string; personal: number; excluded: number; hits: number; updated_at: number; ask: number };
type Moved = { id: number; from: { category: string; sector: string }; to: { category: string; sector: string }; amount: number };
type Detail = { rows: Moved[]; rules: { key: string; before: Rule | null; after: Rule }[]; items: string[] };

/** 2026-12-28 대표 결정: 급여와 임대료는 매장 비용으로 본다. */
export const STORE_COSTS = new Set(["급여", "인건비", "4대보험", "퇴직급여", "임대료", "임대료·관리비"]);
/** '당타행5건'처럼 보낸 곳이 드러나지 않는 통장 적요. 다음 달에 다른 돈일 수 있어 매번 묻는다. */
const VAGUE = /\d+\s*건|타행|이체|송금|적요 없음/;
const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "달을 확인해 주세요.");
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
/** 그 달 1일부터 말일까지. 이번 달이면 오늘까지. */
export function monthPeriod(month: string, now: number) {
  const today = kstYmdFromTs(now), from = month + "-01", end = lastDay(month);
  if (from > today) throw new Conflict("아직 오지 않은 달입니다.");
  return { from, to: end < today ? end : today, thisMonth: today.slice(0, 7) };
}

export const readSpent = (db: DB, where: string, ...args: unknown[]) => db.prepare(`SELECT e.id,e.expense_date AS date,e.category,e.amount,e.memo,e.sector,
    COALESCE(NULLIF(TRIM(b.remark),''),NULLIF(TRIM(e.memo),''),'') AS name,p.bank_id AS bank,p.id AS posting,p.memo AS postingMemo
  FROM expenses e LEFT JOIN bank_live_postings p ON p.kind='expense' AND p.cancelled_at IS NULL AND p.ledger_id=e.id LEFT JOIN bank_review b ON b.id=p.bank_id WHERE ${where} ORDER BY e.expense_date,e.id`).all(...args) as Spent[];

/** 지출 한 줄의 항목과 부문을 바꾼다. 통장에서 온 지출은 다시 넣으므로 번호가 달라진다. */
export function putExpense(db: DB, bank: BankLive, e: Spent, to: { category: string; sector: string }, actor: number): number {
  if (e.bank === null) {
    db.prepare("UPDATE expenses SET category=?,sector=? WHERE id=?").run(to.category, to.sector, e.id);
    db.prepare("UPDATE cost_actions SET category=?,sector=?,actor=? WHERE target_id=? AND kind IN ('expense','link') AND undone_at IS NULL").run(to.category, to.sector, actor, e.id);
    return e.id;
  }
  bank.cancel(e.bank, e.posting!, "비용 항목이나 부문을 바꿈", actor);
  const posting = bank.post(e.bank, { kind: "expense", category: to.category, sector: to.sector as any, memo: e.postingMemo ?? "", duplicateChecked: true, confirmProduction: true }, actor, true);
  const id = (db.prepare("SELECT ledger_id AS id FROM bank_live_postings WHERE id=?").get(posting) as { id: number }).id;
  // 통장 메모와 다르게 고쳐 둔 내용이 있으면 이어받는다. 지출 장부는 막혀 있으므로 다를 일은 없지만 금액은 확인한다.
  const saved = db.prepare("SELECT amount,expense_date AS date FROM expenses WHERE id=?").get(id) as { amount: number; date: string };
  if (saved.amount !== e.amount || saved.date !== e.date) throw new Conflict("통장 내역과 장부 금액이 다른 지출이 있습니다. 아무것도 바꾸지 않았습니다.");
  db.prepare("UPDATE cost_actions SET posting_id=?,target_id=?,category=?,sector=?,actor=? WHERE source='bank' AND line_id=? AND undone_at IS NULL").run(posting, id, to.category, to.sector, actor, e.bank);
  db.prepare("UPDATE cost_actions SET target_id=? WHERE target_id=? AND source='card' AND kind IN ('link','exclude') AND undone_at IS NULL").run(id, e.id);
  return id;
}

export function registerCostSides(app: Express, db: DB, owner: RequestHandler, deps: { bank: () => BankLive; statement: (from: string, to: string) => Promise<FinancialStatement> },
  log: (req: any, action: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS cost_side_moves(id INTEGER PRIMARY KEY, month TEXT NOT NULL, detail TEXT NOT NULL, actor INTEGER NOT NULL, at INTEGER NOT NULL, undone_at INTEGER)");
  const base = "/api/admin/cost-sides", actorOf = (req: any) => z.number().int().positive().parse(req.session.userId);
  const items = () => new Map((db.prepare("SELECT name,sector,cost_type AS type,vat_included AS vat,active FROM fixed_cost_items").all() as { name: string; sector: string; type: string; vat: number; active: number }[]).map((i) => [i.name, i]));
  const ruleOf = (key: string) => db.prepare("SELECT * FROM expense_rules WHERE merchant_key=?").get(key) as Rule | undefined;

  const saveRule = (r: Rule) => db.prepare(`INSERT OR REPLACE INTO expense_rules(merchant_key,sample_name,category,sector,personal,excluded,hits,updated_at,ask)
    VALUES(@merchant_key,@sample_name,@category,@sector,@personal,@excluded,@hits,@updated_at,@ask)`).run(r);

  const period = (month: string) => monthPeriod(month, now());
  /** 매장으로 옮기면 다음부터 저절로 매장으로 넣어도 되는 곳인지. 항목이 한 가지로만 적힌 곳만 그렇다. */
  function lasting(key: string, name: string, category: string, past: Spent[]): boolean {
    if (!key || !name || VAGUE.test(name)) return false;
    const rule = ruleOf(key), now = currentCategory(); category = now(category); // 옛 항목과 합친 항목은 같은 항목으로 본다
    if (rule) return !rule.ask && !rule.personal && !rule.excluded && now(rule.category) === category && (rule.sector === "common" || rule.sector === "store");
    return past.every((p) => now(p.category) === category && (p.sector === "common" || p.sector === "store"));
  }
  function groups(from: string, to: string) {
    const known = items(), current = currentCategory(), history = new Map<string, Spent[]>(), found = new Map<string, CostSideGroup>(), rest = new Map<string, { category: string; count: number; amount: number }>();
    const every = readSpent(db, "1=1");
    for (const e of every) { const key = merchantKey(e.name); if (key) history.set(key, [...(history.get(key) ?? []), e]); }
    for (const e of every) {
      if (e.sector !== "common" || e.date < from || e.date > to) continue;
      const item = known.get(e.category), type = item?.type || (!item && e.category === "원부자재" ? "cogs" : "sga");
      if (type === "none") continue;
      const place = merchantKey(e.name), always = STORE_COSTS.has(e.category);
      if (!always && type !== "cogs") {
        const r = rest.get(e.category) ?? { category: e.category || "미분류", count: 0, amount: 0 }; r.count++; r.amount += e.amount; rest.set(e.category, r); continue;
      }
      const key = `${e.category}|${place || e.name}`, net = item?.vat === 0 ? e.amount : Math.round(e.amount / 1.1);
      const g = found.get(key);
      if (g) { g.ids.push(e.id); g.amount += e.amount; g.net += net; g.last = e.date; continue; }
      const past = place ? history.get(place) ?? [] : [], before = past.filter((p) => p.date < from && current(p.category) === current(e.category));
      const inStore = before.filter((p) => p.sector === "store").length, elsewhere = before.length - inStore, asked = !!ruleOf(place)?.ask;
      const usual = !asked && inStore >= 2 && inStore > elsewhere, only = !asked && item?.sector === "store";
      found.set(key, { key, name: e.name || e.category, category: e.category, pool: type === "cogs" ? "cogs" : type === "nonop" ? "nonOperating" : "sga",
        ids: [e.id], amount: e.amount, net, first: e.date, last: e.date, sure: always || only || usual, canStock: !always,
        reason: always ? "급여와 임대료는 매장 비용" : only ? "매장에서만 쓰는 항목" : usual ? "전에도 매장으로 적은 곳" : asked ? "매번 확인하기로 한 곳" : before.length ? "전에 공통으로 적은 곳" : "처음 적은 곳",
        next: lasting(place, e.name, e.category, past) ? "auto" : "ask" });
    }
    const big = (a: { amount: number }, b: { amount: number }) => Math.abs(b.amount) - Math.abs(a.amount);
    return { groups: Array.from(found.values()).sort(big), rest: Array.from(rest.values()).sort(big) };
  }
  const lastMove = () => db.prepare("SELECT * FROM cost_side_moves WHERE undone_at IS NULL ORDER BY id DESC LIMIT 1").get() as { id: number; at: number; detail: string } | undefined;
  async function view(month: string): Promise<CostSides> {
    const p = period(month), s = await deps.statement(p.from, p.to), last = lastMove(), rows = last ? (JSON.parse(last.detail) as Detail).rows : [];
    return { month, ...p, ...groups(p.from, p.to), lines: s.lines.map(({ sector, revenue, cogs, sga, nonOperating }) => ({ sector, revenue, cogs, sga, nonOperating })),
      undo: last ? { id: last.id, at: last.at, count: rows.length, amount: rows.reduce((n, r) => n + r.amount, 0) } : null };
  }

  const moveInput = z.object({ month: monthSchema, moves: z.array(z.object({ key: z.string().max(300), to: z.enum(["store", "stock"]), ids: z.array(z.number().int().positive()).min(1).max(1000), amount: z.number().int() })).min(1, "옮길 비용을 골라 주세요.").max(500) });
  function move(body: unknown, actor: number): string {
    const p = moveInput.parse(body), { from, to } = period(p.month);
    return db.transaction(() => {
      const now_ = new Map(groups(from, to).groups.map((g) => [g.key, g])), detail: Detail = { rows: [], rules: [], items: [] };
      if (new Set(p.moves.map((m) => m.key)).size !== p.moves.length) throw new Conflict("같은 비용을 두 번 골랐습니다. 새로 고쳐 주세요.");
      const picked = p.moves.map((m) => {
        const g = now_.get(m.key);
        // 화면에서 본 것과 같을 때만 바꾼다.
        if (!g || g.amount !== m.amount || g.ids.length !== m.ids.length || g.ids.some((id) => !m.ids.includes(id))) throw new Conflict("그사이 바뀐 지출이 있습니다. 새로 고친 뒤 다시 확인해 주세요.");
        if (m.to === "stock" && !g.canStock) throw new Conflict("급여와 임대료는 재고로 둘 수 없습니다.");
        return { g, to: m.to };
      });
      if (picked.some((x) => x.to === "stock")) {
        const item = items().get(STOCK_ITEM);
        if (!item) db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM fixed_cost_items),1,'common','none',1,?)").run(STOCK_ITEM, now());
        else if (item.type !== "none" || !item.active) throw new Conflict(`고정비 항목 '${STOCK_ITEM}'의 비용 구분을 '비용 아님'으로 바꾸고 사용으로 켜 주세요.`);
      }
      for (const { g, to: side } of picked) {
        const target = side === "store" ? { category: g.category, sector: "store" } : { category: STOCK_ITEM, sector: "common" };
        for (const e of readSpent(db, `e.id IN (${g.ids.map(() => "?").join(",")})`, ...g.ids)) detail.rows.push({ id: putExpense(db, deps.bank(), e, target, actor), from: { category: e.category, sector: e.sector }, to: target, amount: e.amount });
        if (side !== "store") continue;
        const key = merchantKey(g.name);
        if (key) {
          const before = ruleOf(key) ?? null, same = !before || (currentCategory()(before.category) === currentCategory()(g.category) && !before.personal && !before.excluded);
          const after: Rule = { ...(before ?? { merchant_key: key, sample_name: g.name.slice(0, 60), category: g.category, personal: 0, excluded: 0, hits: 1 }), sector: same ? "store" : before!.sector, ask: g.next === "ask" ? 1 : 0, updated_at: now() };
          if (!before || before.sector !== after.sector || before.ask !== after.ask) { saveRule(after); detail.rules.push({ key, before, after }); }
        }
        // 손으로 적을 때 처음 나오는 부문도 매장으로 맞춘다.
        if (STORE_COSTS.has(g.category) && db.prepare("UPDATE fixed_cost_items SET sector='store' WHERE name=? AND sector='common'").run(g.category).changes) detail.items.push(g.category);
      }
      db.prepare("INSERT INTO cost_side_moves(month,detail,actor,at) VALUES(?,?,?,?)").run(p.month, JSON.stringify(detail), actor, now());
      const sum = (side: string) => picked.filter((x) => x.to === side).reduce((n, x) => n + x.g.amount, 0).toLocaleString("ko-KR"), has = (side: string) => picked.some((x) => x.to === side);
      return [has("store") && `매장으로 ${sum("store")}원`, has("stock") && `재고로 ${sum("stock")}원`].filter(Boolean).join(", ") + ` 옮겼습니다. 다음부터 저절로 넣을 곳 ${detail.rules.filter((r) => !r.after.ask).length}곳`;
    })();
  }
  const oneInput = z.object({ id: z.number().int().positive(), from: sectorSchema, to: sectorSchema }).refine((p) => p.from !== p.to, "다른 구분을 골라 주세요.");
  /** 도매 손익에서 비용 한 건의 구분만 바꾼다. 그곳의 다음 비용을 정하는 규칙은 바꾸지 않는다. */
  function moveOne(body: unknown, actor: number) {
    const p = oneInput.parse(body);
    return db.transaction(() => {
      const e = readSpent(db, "e.id=?", p.id)[0];
      if (!e || e.sector !== p.from) throw new Conflict("그사이 바뀐 지출입니다. 새로 고친 뒤 다시 확인해 주세요.");
      const to = { category: e.category, sector: p.to }, detail: Detail = { rows: [{ id: putExpense(db, deps.bank(), e, to, actor), from: { category: e.category, sector: e.sector }, to, amount: e.amount }], rules: [], items: [] };
      const id = Number(db.prepare("INSERT INTO cost_side_moves(month,detail,actor,at) VALUES(?,?,?,?)").run(e.date.slice(0, 7), JSON.stringify(detail), actor, now()).lastInsertRowid);
      return { id, message: `${e.name || e.category}: ${SECTOR_LABEL[p.from]}에서 ${SECTOR_LABEL[p.to]}(으)로 바꿨습니다.` };
    })();
  }
  function undo(id: number, actor: number): string {
    return db.transaction(() => {
      const last = lastMove();
      if (!last || last.id !== id) throw new Conflict("마지막으로 옮긴 것만 되돌릴 수 있습니다. 새로 고쳐 주세요.");
      const d = JSON.parse(last.detail) as Detail; let back = 0;
      for (const r of d.rows) {
        const e = readSpent(db, "e.id=?", r.id)[0];
        // 그 뒤에 다시 고친 지출은 건드리지 않는다.
        if (!e || e.category !== r.to.category || e.sector !== r.to.sector || e.amount !== r.amount) continue;
        putExpense(db, deps.bank(), e, r.from, actor); back++;
      }
      for (const r of d.rules) {
        // 그 뒤에 대표가 다시 정한 규칙은 그대로 둔다.
        const at = ruleOf(r.key);
        if (!at || at.updated_at !== r.after.updated_at || at.sector !== r.after.sector || at.ask !== r.after.ask) continue;
        if (r.before) saveRule(r.before); else db.prepare("DELETE FROM expense_rules WHERE merchant_key=?").run(r.key);
      }
      for (const name of d.items) db.prepare("UPDATE fixed_cost_items SET sector='common' WHERE name=? AND sector='store'").run(name);
      db.prepare("UPDATE cost_side_moves SET undone_at=? WHERE id=?").run(now(), id);
      return `${back}건을 되돌렸습니다.${back < d.rows.length ? ` 그 뒤에 고친 ${d.rows.length - back}건은 그대로 두었습니다.` : ""}`;
    })();
  }

  app.get(base, owner, safeRoute(async (req, res) => res.json(await view(monthSchema.parse(req.query.month ?? kstYmdFromTs(now()).slice(0, 7))))));
  app.post(base + "/move", owner, safeRoute(async (req, res) => { const message = move(req.body, actorOf(req)); await log(req, "cost_sides.move", "공통 비용의 구분을 바꿈"); res.json({ message }); }));
  app.post(base + "/one", owner, safeRoute(async (req, res) => { const r = moveOne(req.body, actorOf(req)); await log(req, "cost_sides.move", "비용 한 건의 구분을 바꿈"); res.json(r); }));
  app.post(base + "/undo/:id", owner, safeRoute(async (req, res) => { const message = undo(z.coerce.number().int().positive().parse(req.params.id), actorOf(req)); await log(req, "cost_sides.undo", message); res.json({ message }); }));
}
