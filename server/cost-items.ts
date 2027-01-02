// 비용 항목 줄이기. 대표가 미리 보고 확인을 눌러야 바뀐다. 올해 지출과 자동 분류 규칙만 새 항목으로 옮기고, 지난 지출은 옛 항목 그대로 둔다.
// 옛 항목은 지우지 않고 숨긴다. 지우면 지난해 손익의 비용 구분이 바뀐다.
import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { COST_ITEMS, COST_ITEMS_FROM, type CostItemsPlan } from "../shared/cost-items";
import { Conflict, safeRoute } from "./auto-job";
import type { BankLive } from "./bank-review";
import { putExpense, readSpent } from "./cost-sides";

type Item = { id: number; name: string; sort_order: number; active: number; cost_type: string; vat_included: number; merged_into: string };
type Detail = { items: Pick<Item, "id" | "sort_order" | "active" | "merged_into">[]; added: number[]; rows: { id: number; from: string; to: string; amount: number }[]; rules: { key: string; from: string; to: string }[] };

export function registerCostItems(app: Express, db: Database.Database, owner: RequestHandler, bank: () => BankLive,
  log: (req: any, action: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS cost_item_merges(id INTEGER PRIMARY KEY, detail TEXT NOT NULL, actor INTEGER NOT NULL, at INTEGER NOT NULL, undone_at INTEGER)");
  const base = "/api/admin/cost-items", actorOf = (req: any) => z.number().int().positive().parse(req.session.userId);
  const items = () => db.prepare("SELECT id,name,sort_order,active,cost_type,vat_included,merged_into FROM fixed_cost_items ORDER BY sort_order,id").all() as Item[];
  const last = () => db.prepare("SELECT id,at,detail FROM cost_item_merges WHERE undone_at IS NULL ORDER BY id DESC LIMIT 1").get() as { id: number; at: number; detail: string } | undefined;
  const targets = new Map(COST_ITEMS.flatMap((t) => t.from.map((name) => [name, t.name] as const)));
  /** 부문, 비용 구분, 부가세가 같은 지출끼리의 건수와 합계. 이것이 같으면 손익도 같다. */
  const totals = () => JSON.stringify(db.prepare(`SELECT e.expense_date>=? AS year,e.sector,COALESCE(i.cost_type,'') AS type,COALESCE(i.vat_included,1) AS vat,COUNT(*) AS n,SUM(e.amount) AS amount
    FROM expenses e LEFT JOIN fixed_cost_items i ON i.id=(SELECT id FROM fixed_cost_items WHERE name=e.category ORDER BY id LIMIT 1) GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`).all(COST_ITEMS_FROM));

  function plan(): CostItemsPlan {
    const all = items(), active = all.filter((i) => i.active), done = last(), names = new Set(all.map((i) => i.name));
    const spent = new Map((db.prepare("SELECT category,COUNT(*) AS n,SUM(amount) AS amount FROM expenses WHERE expense_date>=? GROUP BY category").all(COST_ITEMS_FROM) as { category: string; n: number; amount: number }[]).map((r) => [r.category, r]));
    const groups = COST_ITEMS.map((t) => {
      const from = t.from.filter((n) => names.has(n)), moved = from.map((n) => spent.get(n)).filter((x) => !!x);
      return { name: t.name, costType: t.costType, isNew: !names.has(t.name), from, count: moved.reduce((n, r) => n + r.n, 0), amount: moved.reduce((n, r) => n + r.amount, 0) };
    });
    const odd = COST_ITEMS.flatMap((t) => all.filter((i) => (i.name === t.name || t.from.includes(i.name)) && (i.cost_type !== t.costType || i.vat_included !== t.vatIncluded)).map((i) => i.name));
    const kept = active.map((i) => i.name).filter((n) => !targets.has(n) && !COST_ITEMS.some((t) => t.name === n)), sum = (k: "count" | "amount") => groups.reduce((n, g) => n + g[k], 0);
    return { from: COST_ITEMS_FROM, before: active.length, after: COST_ITEMS.length + kept.length, groups, kept, count: sum("count"), amount: sum("amount"),
      rules: (db.prepare("SELECT category FROM expense_rules").all() as { category: string }[]).filter((r) => targets.has(r.category)).length,
      blocked: odd.length ? `${odd.join(", ")}의 비용 구분이나 부가세가 묶을 항목과 달라, 합치면 손익이 바뀝니다. 아래 목록에서 먼저 맞춰 주세요.` : "",
      applied: done ? { id: done.id, at: done.at, count: (JSON.parse(done.detail) as Detail).rows.length } : null };
  }

  const seen = z.object({ count: z.number().int(), amount: z.number().int() });
  function apply(body: unknown, actor: number): string {
    const p = seen.parse(body);
    return db.transaction(() => {
      const view = plan();
      if (view.applied) throw new Conflict("이미 줄였습니다. 새로 고쳐 주세요.");
      if (view.blocked) throw new Conflict(view.blocked);
      if (view.count !== p.count || view.amount !== p.amount) throw new Conflict("그사이 바뀐 지출이 있습니다. 새로 고친 뒤 다시 확인해 주세요.");
      const all = items(), before = totals(), detail: Detail = { items: all.map(({ id, sort_order, active, merged_into }) => ({ id, sort_order, active, merged_into })), added: [], rows: [], rules: [] };
      // 묶음에 없는 항목은 새 항목 뒤에 그대로 둔다.
      db.prepare("UPDATE fixed_cost_items SET sort_order=sort_order+?").run(COST_ITEMS.length);
      COST_ITEMS.forEach((t, order) => {
        const same = all.find((i) => i.name === t.name);
        if (same) db.prepare("UPDATE fixed_cost_items SET active=1,sort_order=?,merged_into='' WHERE id=?").run(order, same.id);
        else detail.added.push(Number(db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,?,1,?,?,?,?)").run(t.name, order, t.sector, t.costType, t.vatIncluded, now()).lastInsertRowid));
        for (const name of t.from) db.prepare("UPDATE fixed_cost_items SET active=0,merged_into=? WHERE name=?").run(t.name, name);
      });
      for (const e of readSpent(db, "e.expense_date>=?", COST_ITEMS_FROM)) {
        const to = targets.get(e.category);
        if (to) detail.rows.push({ id: putExpense(db, bank(), e, { category: to, sector: e.sector }, actor), from: e.category, to, amount: e.amount });
      }
      for (const r of db.prepare("SELECT merchant_key AS key,category FROM expense_rules").all() as { key: string; category: string }[]) {
        const to = targets.get(r.category); if (!to) continue;
        db.prepare("UPDATE expense_rules SET category=? WHERE merchant_key=?").run(to, r.key); detail.rules.push({ key: r.key, from: r.category, to });
      }
      if (detail.rows.length !== view.count || totals() !== before) throw new Conflict("바꾸기 전과 합계가 달라 아무것도 바꾸지 않았습니다.");
      db.prepare("INSERT INTO cost_item_merges(detail,actor,at) VALUES(?,?,?)").run(JSON.stringify(detail), actor, now());
      return `비용 항목을 ${view.before}개에서 ${view.after}개로 줄이고, 지출 ${detail.rows.length}건을 새 항목으로 바꿨습니다. 바꾸기 전과 합계가 같습니다.`;
    })();
  }
  function undo(id: number, actor: number): string {
    return db.transaction(() => {
      const done = last();
      if (!done || done.id !== id) throw new Conflict("이미 되돌렸습니다. 새로 고쳐 주세요.");
      const d = JSON.parse(done.detail) as Detail, before = totals(); let back = 0;
      for (const i of d.items) db.prepare("UPDATE fixed_cost_items SET active=?,sort_order=?,merged_into=? WHERE id=?").run(i.active, i.sort_order, i.merged_into, i.id);
      for (const r of d.rows) {
        const e = readSpent(db, "e.id=?", r.id)[0];
        // 그 뒤에 다시 고친 지출은 건드리지 않는다.
        if (!e || e.category !== r.to || e.amount !== r.amount) continue;
        putExpense(db, bank(), e, { category: r.from, sector: e.sector }, actor); back++;
      }
      for (const r of d.rules) db.prepare("UPDATE expense_rules SET category=? WHERE merchant_key=? AND category=?").run(r.from, r.key, r.to);
      // 줄인 뒤에 새 항목으로 적은 지출이 있으면 그 항목은 남긴다.
      for (const n of d.added) db.prepare("DELETE FROM fixed_cost_items WHERE id=? AND name NOT IN (SELECT category FROM expenses) AND name NOT IN (SELECT category FROM expense_rules)").run(n);
      if (totals() !== before) throw new Conflict("되돌리기 전과 합계가 달라 아무것도 바꾸지 않았습니다.");
      db.prepare("UPDATE cost_item_merges SET undone_at=? WHERE id=?").run(now(), id);
      return `옛 항목으로 되돌렸습니다. 지출 ${back}건을 되돌렸습니다.${back < d.rows.length ? ` 그 뒤에 고친 ${d.rows.length - back}건은 그대로 두었습니다.` : ""}`;
    })();
  }

  app.get(base, owner, safeRoute((_req, res) => res.json(plan())));
  app.post(base + "/apply", owner, safeRoute(async (req, res) => { const message = apply(req.body, actorOf(req)); await log(req, "fixed_cost_item.merge", message); res.json({ message }); }));
  app.post(base + "/undo/:id", owner, safeRoute(async (req, res) => { const message = undo(z.coerce.number().int().positive().parse(req.params.id), actorOf(req)); await log(req, "fixed_cost_item.merge", message); res.json({ message }); }));
}
