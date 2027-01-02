import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-items-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
const { sqlite: db, storage } = await import("../../server/storage") as any;
const { registerAutomationRoutes } = await import("../../server/automation");
const { registerAutoLedger } = await import("../../server/auto-ledger");
const { registerBankReview, bankLive } = await import("../../server/bank-review");
const { registerCostSides } = await import("../../server/cost-sides");
const { registerCostItems } = await import("../../server/cost-items");
const { classifyRows, rememberRule } = await import("../../server/expense-import");
const { COST_ITEMS } = await import("../../shared/cost-items");
const { suggestUse } = await import("../../server/supply-match");

const clock = Date.parse("2027-01-05T03:00:00Z"), app = express(); app.use(express.json());
const session: any = { userId: 1, role: "admin", adminRole: "owner" }; app.use((req: any, _res, next) => { req.session = session; next(); });
const owner: any = (req: any, res: any, next: any) => (req.session.adminRole === "owner" ? next() : res.status(403).json({}));
registerAutomationRoutes(app); registerBankReview(app, db, owner);
registerAutoLedger(app, db, owner, { toss: { configured: () => false, orders: async () => [] }, bank: bankLive, manage: async () => "", cards: async () => ({ cards: 1, lines: [] }) } as any, async () => ({}) as any, async () => {}, () => clock);
const logs: string[] = [];
registerCostSides(app, db, owner, { bank: bankLive, statement: (f, t) => storage.getFinancialStatement(f, t, false) }, async () => {}, () => clock);
registerCostItems(app, db, owner, bankLive, async (_r, _a, s) => { logs.push(s); }, () => clock);
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const http = async (method: string, path: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const plan = async () => (await http("GET", "/cost-items")).body;

// 운영과 같은 모양의 항목: 관리비는 숨긴 것과 쓰는 것 두 개, 재료 재고는 묶음에 없는 항목
db.exec("DELETE FROM fixed_cost_items; DELETE FROM expenses; DELETE FROM expense_rules");
let order = 0;
const item = (name: string, type = "sga", vat = 1, sector = "common", active = 1) => db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,?,?,?,?,?,1)").run(name, order++, active, sector, type, vat);
item("임대료", "sga", 1, "store"); item("인건비", "sga", 0, "store"); for (const n of ["공과금", "통신비"]) item(n); item("원부자재", "cogs"); item("장비 리스·할부", "sga", 1, "common", 0); item("POS 이용료", "sga", 1, "common", 0); item("보험료", "sga", 0, "common", 0);
item("마케팅·콘텐츠"); item("기타"); item("식자재(매장)", "cogs", 1, "store"); item("포장·부자재", "cogs"); item("생산 외주(도매)", "cogs", 1, "wholesale"); for (const n of ["급여", "4대보험", "퇴직급여"]) item(n, "sga", 0); item("관리비", "sga", 1, "common", 0);
for (const n of ["소프트웨어·구독료", "지급수수료", "차량비", "여비교통비", "교육훈련비", "시설관리·보안", "소모품·비품", "수선비"]) item(n); item("이자비용", "nonop", 0); item("부가세·세금 납부", "none", 0); item("자산 취득(장비)", "none", 0); item("사업주 개인", "none", 0); item("관리비"); item("물류비", "sga", 1, "online"); item("재료 재고", "none", 1);

const spend = (date: string, category: string, amount: number, memo: string, sector = "common") => Number(db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,?,1)").run(date, category, amount, memo, sector).lastInsertRowid);
let ref = 0;
const bank = (date: string, withdraw: number, remark: string, category: string, sector = "common") => {
  const id = Number(db.prepare("INSERT INTO bank_review(environment,account,ref,at,deposit,withdraw,remark,currency) VALUES('production','99990001111',?,?,0,?,?,'KRW')").run("r" + ++ref, date.replaceAll("-", "") + "100000", withdraw, remark).lastInsertRowid);
  db.transaction(() => bankLive().post(id, { kind: "expense", category, sector: sector as any, memo: remark, duplicateChecked: true, confirmProduction: true }, 1, true))(); return id;
};
// 모든 항목을 두 해에 하나씩. 11로 나누어떨어지지 않는 금액으로 반올림까지 본다.
const names = db.prepare("SELECT DISTINCT name FROM fixed_cost_items").all().map((x: any) => x.name) as string[];
names.forEach((n, i) => { spend("2026-12-" + String(1 + i % 28).padStart(2, "0"), n, 10007 + i * 131, "가상" + i, (["store", "wholesale", "common", "online"])[i % 4]); spend("2027-01-0" + (1 + i % 5), n, 20011 + i * 137, "가상" + i, (["common", "store", "wholesale", "atelier"])[i % 4]); });
const oldRent = bank("2026-12-01", 3300000, "가상건물주", "임대료", "store"), rent = bank("2027-01-01", 3300000, "가상건물주", "임대료", "store"), oldPay = bank("2026-12-10", 2000001, "가상급여", "급여");
spend("2026-11-03", "통신비", 5000, "가상통신사"); spend("2026-12-03", "통신비", 5000, "가상통신사"); spend("2026-12-04", "소프트웨어·구독료", 7000, "가상통신사");
rememberRule("가상우유", "식자재(매장)", "store", false, false); rememberRule("가상개인", "", "common", true, false); rememberRule("가상기타", "기타", "common", false, false);
db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES('2026-12-03',33000001,'','store',1),('2027-01-03',22000001,'','store',1),('2027-01-03',7700001,'','online',1)").run();
db.prepare(`INSERT INTO orders(order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,status,created_at,is_store_order) VALUES('T1',1,'{}','[]',19000000,1900000,20900000,'done',?,0)`).run(Date.parse("2027-01-04T00:00:00Z"));

const ledger = (where: string) => JSON.stringify(db.prepare(`SELECT expense_date,category,sector,amount,memo FROM expenses WHERE ${where} ORDER BY expense_date,amount,memo`).all());
const figures = async () => { const out: any[] = []; for (const [f, t] of [["2026-12-01", "2026-12-31"], ["2027-01-01", "2027-01-31"], ["2026-12-01", "2027-01-31"]]) { for (const a of [true, false]) { const s = await storage.getFinancialStatement(f, t, a); out.push([s.lines, s.totals, s.excluded]); }
  const d = await storage.getDashboardSummary(f, t, "month", "all"); out.push([d.sectorBreakdown, d.totalExpense, d.netProfit, d.buckets]); } return JSON.stringify(out); };
const rules = () => JSON.stringify(db.prepare("SELECT merchant_key,category,sector,personal FROM expense_rules ORDER BY merchant_key").all());
const itemsNow = () => JSON.stringify(db.prepare("SELECT name,sort_order,active,merged_into FROM fixed_cost_items ORDER BY id").all());

// 미리보기는 아무것도 바꾸지 않는다
const last = ledger("expense_date<'2027-01-01'"), year = ledger("expense_date>='2027-01-01'"), money = await figures(), ruled = rules(), listed = itemsNow();
let d = await plan();
assert.equal(COST_ITEMS.length, 14); assert.deepEqual([d.before, d.after, d.kept, d.blocked, d.applied, d.rules], [28, 15, ["재료 재고"], "", null, 1]);
assert.equal(d.count, db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE expense_date>='2027-01-01' AND category NOT IN ('인건비','마케팅·콘텐츠','기타','이자비용','자산 취득(장비)','보험료','재료 재고')").get().n);
session.adminRole = "manager"; assert.equal((await http("GET", "/cost-items")).status, 403); assert.equal((await http("POST", "/cost-items/apply", {})).status, 403); session.adminRole = "owner";
assert.equal((await http("POST", "/cost-items/apply", { count: d.count, amount: d.amount + 1 })).status, 409);
db.exec("UPDATE fixed_cost_items SET vat_included=0 WHERE name='수선비'"); assert.match((await plan()).blocked, /수선비/); assert.equal((await http("POST", "/cost-items/apply", { count: d.count, amount: d.amount })).status, 409, "부가세가 다른 항목은 합치지 않는다"); db.exec("UPDATE fixed_cost_items SET vat_included=1 WHERE name='수선비'");
assert.deepEqual([ledger("expense_date<'2027-01-01'"), ledger("expense_date>='2027-01-01'"), rules(), itemsNow()], [last, year, ruled, listed]);

// 줄이기: 지난해 지출은 글자까지 그대로, 올해는 항목 이름만, 손익은 1원까지 같다
const done = await http("POST", "/cost-items/apply", { count: d.count, amount: d.amount }); assert.equal(done.status, 200, JSON.stringify(done.body)); assert.match(logs[0], /28개에서 15개/);
assert.equal(ledger("expense_date<'2027-01-01'"), last); assert.equal(await figures(), money);
const active = (await storage.listFixedCostItems()).map((i: any) => i.name); assert.deepEqual(active, [...COST_ITEMS.map((i) => i.name), "재료 재고"]);
assert.ok(db.prepare("SELECT DISTINCT category AS c FROM expenses WHERE expense_date>='2027-01-01'").all().every((r: any) => active.includes(r.c) || r.c === "보험료"));
assert.equal(db.prepare("SELECT e.category AS c FROM bank_live_postings p JOIN expenses e ON e.id=p.ledger_id WHERE p.bank_id=? AND p.cancelled_at IS NULL").get(rent).c, "임대료·관리비");
d = await plan(); assert.equal(d.applied.count, done.body.message.match(/지출 (\d+)건/)[1] * 1); assert.equal((await http("POST", "/cost-items/apply", { count: 0, amount: 0 })).status, 409, "두 번 줄이지 않는다");

// 다음 비용: 정해 둔 곳과 옛 기록으로 배운 곳 모두 새 항목으로 들어간다
const guess = (merchant: string) => { const r = classifyRows([{ date: "2027-01-20", merchant, amount: 4321 }])[0]; return [r.category, r.confidence]; };
assert.deepEqual([guess("가상우유"), guess("가상통신사"), guess("가상건물주"), guess("가상기타")], [["원부자재·포장", "high"], ["공과금·통신·구독", "high"], ["임대료·관리비", "high"], ["기타", "high"]]);
assert.equal((await storage.suggestExpenseClassification("가상통신사")).category, "공과금·통신·구독");
const list = active.map((name: string) => ({ name })), use = (body: string) => suggestUse({ date: "", vendor: "", body, destination: "" }, { category: "", sector: "common" }, list)?.category;
assert.deepEqual([use("우유 1L"), use("냅킨")], ["원부자재·포장", "소모품·수리"]);

// 지난해 지출의 부문은 옛 항목 그대로 바꿀 수 있다. 통장에서 온 것도 마찬가지다.
const dec = (await http("GET", "/cost-sides?month=2026-12")).body, pay = dec.groups.find((g: any) => g.name === "가상급여"); assert.ok(pay.sure);
assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: [{ key: pay.key, to: "store", ids: pay.ids, amount: pay.amount }] })).status, 200);
assert.deepEqual(db.prepare("SELECT e.category AS c,e.sector AS s FROM bank_live_postings p JOIN expenses e ON e.id=p.ledger_id WHERE p.bank_id=? AND p.cancelled_at IS NULL").get(oldPay), { c: "급여", s: "store" });
assert.equal((await http("POST", "/cost-sides/undo/" + (await http("GET", "/cost-sides?month=2026-12")).body.undo.id)).status, 200);
assert.ok((await http("GET", "/cost-sides?month=2027-01")).body.groups.some((g: any) => g.category === "임대료·관리비" && g.sure), "새 항목의 임대료도 매장 비용으로 본다");

// 되돌리기: 그 뒤에 적은 지출은 남고 나머지는 처음과 같다
const later = spend("2027-01-05", "거래처 접대비", 55000, "가상접대");
const back = await http("POST", "/cost-items/undo/" + d.applied.id); assert.equal(back.status, 200, JSON.stringify(back.body));
assert.ok((await storage.listFixedCostItems()).some((i: any) => i.name === "거래처 접대비"), "쓰인 새 항목은 남긴다");
db.prepare("DELETE FROM expenses WHERE id=?").run(later); db.exec("DELETE FROM fixed_cost_items WHERE name='거래처 접대비'");
assert.deepEqual([ledger("expense_date<'2027-01-01'"), ledger("expense_date>='2027-01-01'"), rules().replaceAll("가상급여", ""), itemsNow()], [last, year, ruled.replaceAll("가상급여", ""), listed]);
assert.equal(await figures(), money); assert.equal((await http("POST", "/cost-items/undo/" + d.applied.id)).status, 409); assert.ok(oldRent);
server.close(); console.log("cost-items ok"); process.exit(0);
