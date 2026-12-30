import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-sides-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
const { sqlite: db, storage } = await import("../../server/storage") as any;
const { registerAutomationRoutes, runJob } = await import("../../server/automation");
const { registerAutoLedger } = await import("../../server/auto-ledger");
const { registerBankReview, bankLive } = await import("../../server/bank-review");
const { registerCostSides } = await import("../../server/cost-sides");
const { sideProfit } = await import("../../shared/cost-sides");

let clock = Date.parse("2026-12-28T00:00:00Z"), cards: any[] = [];
const app = express(); app.use(express.json());
const session: any = { userId: 1, role: "admin", adminRole: "owner" }; app.use((req: any, _res, next) => { req.session = session; next(); });
const owner: any = (req: any, res: any, next: any) => (req.session.adminRole === "owner" ? next() : res.status(403).json({}));
registerAutomationRoutes(app); registerBankReview(app, db, owner);
const live = () => ({ ...bankLive(), configured: () => true, sync: async () => ({ received: 0, added: 0 }) });
registerAutoLedger(app, db, owner, { toss: { configured: () => false, orders: async () => [] }, bank: live, manage: async () => "", cards: async () => ({ cards: 1, lines: cards }) } as any,
  (key: string) => runJob(key, "manual"), async () => {}, () => clock);
const logs: string[] = [];
registerCostSides(app, db, owner, { bank: bankLive, statement: (f, t) => storage.getFinancialStatement(f, t, false) }, async (_r, _a, s) => { logs.push(s); }, () => clock);
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const http = async (method: string, path: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const view = async (month = "2026-12") => (await http("GET", "/cost-sides?month=" + month)).body;

db.exec("DELETE FROM fixed_cost_items; DELETE FROM expenses; DELETE FROM expense_rules");
const item = (name: string, type: string, sector = "common", vat = 1) => db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,0,1,?,?,?,1)").run(name, sector, type, vat);
item("인건비", "sga", "common", 0); item("임대료", "sga"); item("원부자재", "cogs"); item("식자재(매장)", "cogs", "store"); item("통신비", "sga"); item("소모품·비품", "sga", "store"); item("부가세 납부", "none");
const spend = (date: string, category: string, amount: number, memo: string, sector = "common") => Number(db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,?,1)").run(date, category, amount, memo, sector).lastInsertRowid);
let ref = 0;
const bank = (date: string, withdraw: number, remark: string, category: string, sector = "common") => {
  const id = Number(db.prepare("INSERT INTO bank_review(environment,account,ref,at,deposit,withdraw,remark,currency) VALUES('production','99990001111',?,?,0,?,?,'KRW')").run("r" + ++ref, date.replaceAll("-", "") + "100000", withdraw, remark).lastInsertRowid);
  db.transaction(() => bankLive().post(id, { kind: "expense", category, sector: sector as any, memo: "", duplicateChecked: true, confirmProduction: true }, 1, true))(); return id;
};
const sale = (date: string, amount: number, sector: string) => db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES(?,?,'',?,1)").run(date, amount, sector);
sale("2026-12-03", 33000000, "store"); sale("2026-12-03", 7700001, "online");
db.prepare(`INSERT INTO orders(order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,status,created_at,is_store_order) VALUES('T1',1,'{}','[]',19000000,1900000,20900000,'done',?,0)`).run(Date.parse("2026-12-04T00:00:00Z"));
for (const m of ["10", "11"]) { bank(`2026-${m}-01`, 2200000, "가상건물주", "임대료"); spend(`2026-${m}-05`, "원부자재", 50000, "가상식품", "store"); spend(`2026-${m}-06`, "원부자재", 90000, "가상포장"); spend(`2026-${m}-07`, "원부자재", 9000, "모두쇼핑", "store"); spend(`2026-${m}-08`, "소모품·비품", 7000, "모두쇼핑", "popup"); }
const pay = bank("2026-12-10", 12000000, "당타행5건", "인건비"), rent = bank("2026-12-01", 2200000, "가상건물주", "임대료"), tea = bank("2026-12-04", 3960000, "가상찻집", "원부자재"), milk = bank("2026-12-05", 1732680, "가상우유", "원부자재");
const food = spend("2026-12-06", "원부자재", 51111, "가상식품"), food2 = spend("2026-12-16", "원부자재", 62222, "가상식품"), pack = spend("2026-12-08", "원부자재", 343000, "가상포장"), mall = spend("2026-12-09", "원부자재", 7777, "모두쇼핑"), leaf = spend("2026-12-12", "식자재(매장)", 28700, "가상야채");
const phone = spend("2026-12-12", "통신비", 182760, "가상통신"), done = spend("2026-12-13", "원부자재", 5000, "가상식품", "store"), tax = spend("2026-12-14", "부가세 납부", 900000, "가상세금");

// 목록: 분명한 것만 미리 고르고 나머지는 묻는다
let d = await view(); const g = (name: string) => d.groups.find((x: any) => x.name === name);
assert.deepEqual([d.from, d.to], ["2026-12-01", "2026-12-28"]);
assert.deepEqual(d.groups.map((x: any) => [x.name, x.sure, x.next, x.ids.length]), [["당타행5건", true, "ask", 1], ["가상찻집", false, "auto", 1], ["가상건물주", true, "auto", 1], ["가상우유", false, "auto", 1], ["가상포장", false, "auto", 1], ["가상식품", true, "auto", 2], ["가상야채", true, "auto", 1], ["모두쇼핑", true, "ask", 1]]);
assert.deepEqual(d.rest, [{ category: "통신비", count: 1, amount: 182760 }]);
assert.equal(g("당타행5건").net, 12000000, "인건비에는 부가세가 없다"); assert.equal(g("가상건물주").net, 2000000);

// 지금 손익과 옮긴 뒤 손익이 재무제표와 1원까지 같다
const real = async () => { const s = await storage.getFinancialStatement("2026-12-01", "2026-12-28"), of = (k: string) => s.lines.find((l: any) => l.sector === k)?.netProfit ?? 0; return { store: of("store"), wholesale: of("wholesale"), total: s.totals.netProfit }; };
const start = await real(); assert.deepEqual(sideProfit(d.lines), start);
const sides: Record<string, "store" | "stock"> = { 당타행5건: "store", 가상건물주: "store", 가상식품: "store", 가상야채: "store", 모두쇼핑: "store", 가상우유: "store", 가상찻집: "stock" };
const moves = (view: any, pick = sides) => view.groups.filter((x: any) => pick[x.name]).map((x: any) => ({ key: x.key, to: pick[x.name], ids: x.ids, amount: x.amount }));
const expected = sideProfit(d.lines, d.groups.map((x: any) => ({ pool: x.pool, net: x.net, to: sides[x.name] ?? "keep" })));

// 막는 것
const all = () => JSON.stringify(db.prepare("SELECT id,category,sector,amount,expense_date FROM expenses ORDER BY id").all()), untouched = all();
session.adminRole = "manager"; assert.equal((await http("GET", "/cost-sides")).status, 403); assert.equal((await http("POST", "/cost-sides/move", {})).status, 403); session.adminRole = "owner";
assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: moves(d).map((m: any) => ({ ...m, amount: m.amount + 1 })) })).status, 409);
assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: [] })).status, 400); assert.equal((await http("GET", "/cost-sides?month=2027-01")).status, 409);
assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: moves(d, { 당타행5건: "stock" }) })).status, 409);
{ const m = moves(d); assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: [...m, m[0]] })).status, 409); }
assert.equal(all(), untouched, "확인 전에는 장부가 그대로다"); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM fixed_cost_items WHERE name='재료 재고'").get().n, 0);
// 기존 지출 재분류 화면은 통장에서 온 지출을 바꾸지 못한다. 이 화면이 따로 있는 이유다.
const ledgerOf = (bankId: number) => db.prepare("SELECT e.* FROM bank_live_postings p JOIN expenses e ON e.id=p.ledger_id WHERE p.bank_id=? AND p.cancelled_at IS NULL").get(bankId);
await assert.rejects(storage.bulkRecategorizeExpenses([ledgerOf(pay).id], { sector: "store" }), /통장 내역/);

// 옮기기
const rows = db.prepare("SELECT COUNT(*) AS n,SUM(amount) AS s FROM expenses").get();
const r = await http("POST", "/cost-sides/move", { month: "2026-12", moves: moves(d) }); assert.equal(r.status, 200, r.body.message);
assert.deepEqual(await real(), expected); assert.equal(expected.total, start.total + 3600000, "재고로 둔 만큼만 전체 손익이 달라진다"); assert(expected.wholesale > start.wholesale);
assert.deepEqual(db.prepare("SELECT COUNT(*) AS n,SUM(amount) AS s FROM expenses").get(), rows, "지출 건수와 금액은 그대로다");
assert.deepEqual([pay, rent, milk, tea].map((id) => [ledgerOf(id).category, ledgerOf(id).sector]), [["인건비", "store"], ["임대료", "store"], ["원부자재", "store"], ["재료 재고", "common"]]);
const sector = (id: number) => db.prepare("SELECT sector FROM expenses WHERE id=?").get(id).sector;
assert.deepEqual([food, food2, mall, leaf, pack, phone, done, tax].map(sector), ["store", "store", "store", "store", "common", "common", "store", "common"]);
assert.deepEqual(db.prepare("SELECT merchant_key AS k,category AS c,sector AS s,ask FROM expense_rules ORDER BY merchant_key").all(), [["가상건물주", "임대료", 0], ["가상식품", "원부자재", 0], ["가상야채", "식자재(매장)", 0], ["가상우유", "원부자재", 0], ["당타행5건", "인건비", 1], ["모두쇼핑", "원부자재", 1]].map(([k, c, ask]) => ({ k, c, s: "store", ask })), "섞이는 곳과 알 수 없는 적요는 매번 묻는다");
assert.deepEqual(db.prepare("SELECT name FROM fixed_cost_items WHERE sector='store' AND name IN ('인건비','임대료','원부자재') ORDER BY name").all().map((x: any) => x.name), ["인건비", "임대료"]);
d = await view(); assert.deepEqual(d.groups.map((x: any) => x.name), ["가상포장"]); assert.equal(d.undo.count, 8);
assert.equal((await http("POST", "/cost-sides/move", { month: "2026-12", moves: [{ key: "인건비|당타행5건", to: "store", ids: [1], amount: 1 }] })).status, 409, "두 번 눌러도 한 번만 옮긴다");

// 다음 달: 아는 곳은 저절로 매장으로, 모르는 곳은 묻는다
clock = Date.parse("2027-01-12T00:00:00Z");
const line = (date: string, amount: number, merchant: string) => ({ card: "c1", tail: "4444", key: "h" + ++ref, at: date.replaceAll("-", "") + "120000", type: "spend", approvalNo: "a" + ref, amount, currency: "KRW", merchant, debit: false });
cards = [line("2027-01-05", 55000, "가상식품"), line("2027-01-06", 8000, "모두쇼핑"), line("2027-01-07", 4000, "처음가게")];
const paper = (date: string, withdraw: number, remark: string) => db.prepare("INSERT INTO bank_review(environment,account,ref,at,deposit,withdraw,remark,currency) VALUES('production','99990001111',?,?,0,?,?,'KRW')").run("r" + ++ref, date.replaceAll("-", "") + "100000", withdraw, remark);
paper("2027-01-01", 2200000, "가상건물주"); paper("2027-01-10", 11000000, "당타행5건"); paper("2027-01-04", 1650000, "가상우유");
assert.equal((await http("PUT", "/auto-ledger/cost", { enabled: true, from: "2027-01-01", sources: ["bank", "card"] })).status, 200);
await http("POST", "/auto-ledger/cost/check"); let cost: any; for (let i = 0; i < 300; i++) { cost = (await http("GET", "/auto-ledger")).body.cost; if (!cost.running) break; await new Promise((x) => setTimeout(x, 10)); }
assert.deepEqual(db.prepare("SELECT amount AS a,category AS c,sector AS s FROM expenses WHERE expense_date>='2027-01-01' ORDER BY amount").all(), [{ a: 55000, c: "원부자재", s: "store" }, { a: 1650000, c: "원부자재", s: "store" }, { a: 2200000, c: "임대료", s: "store" }], cost.lastMessage);
assert.deepEqual(cost.asks.map((a: any) => a.name).sort(), ["당타행5건", "모두쇼핑", "처음가게"]);
assert.deepEqual(cost.asks.filter((a: any) => a.name === "당타행5건").map((a: any) => [a.category, a.sector]), [["인건비", "store"]], "급여는 분류를 채워 두고 확인만 받는다");

// 자동 반영이 넣은 통장·카드 지출을 옮겨도 기록이 이어지고 되돌릴 수 있다
const auto = cost.recent.find((a: any) => a.name === "가상우유"); assert(auto);
paper("2027-01-08", 440000, "가상통"); db.prepare("INSERT INTO expense_rules(merchant_key,sample_name,category,sector,personal,excluded,hits,updated_at) VALUES('가상통','가상통','원부자재','common',0,0,3,1)").run();
await http("POST", "/auto-ledger/cost/check"); for (let i = 0; i < 300; i++) { cost = (await http("GET", "/auto-ledger")).body.cost; if (!cost.running) break; await new Promise((x) => setTimeout(x, 10)); }
const jan = await view("2027-01"), barrel = jan.groups.find((x: any) => x.name === "가상통"); assert.equal(barrel.sure, false);
assert.equal((await http("POST", "/cost-sides/move", { month: "2027-01", moves: [{ key: barrel.key, to: "store", ids: barrel.ids, amount: barrel.amount }] })).status, 200);
cost = (await http("GET", "/auto-ledger")).body.cost; const act = cost.recent.find((a: any) => a.name === "가상통"); assert.equal(act.sector, "store");
let undone = await http("POST", "/cost-sides/undo/" + (await view("2027-01")).undo.id); assert.equal(undone.status, 200);
assert.equal(db.prepare("SELECT sector FROM expense_rules WHERE merchant_key='가상통'").get().sector, "common");
assert.equal((await http("POST", `/auto-ledger/cost/actions/${act.id}/undo`)).status, 200, "옮기고 되돌린 뒤에도 자동 반영에서 취소할 수 있다"); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE amount=440000").get().n, 0);

// 12월 것 되돌리기: 그 뒤에 고친 지출은 두고 나머지는 처음으로
clock = Date.parse("2026-12-28T00:00:00Z"); db.prepare("UPDATE expenses SET sector='popup' WHERE id=?").run(leaf);
undone = await http("POST", "/cost-sides/undo/" + d.undo.id); assert.equal(undone.status, 200, undone.body.message); assert.match(undone.body.message, /7건을 되돌렸습니다.*1건/);
db.prepare("UPDATE expenses SET sector='common' WHERE id=?").run(leaf); assert.deepEqual(await real(), start);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM expense_rules").get().n, 1); assert.equal((await http("POST", "/cost-sides/undo/" + d.undo.id)).status, 409);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bank_live_postings WHERE cancelled_at IS NULL AND bank_id=?").get(pay).n, 1); assert(logs.length >= 4);
// 한 건만 바꾸기: 통장에서 온 비용도 온라인으로 옮기고 되돌리며, 규칙은 그대로다
bank("2026-12-10", 33500, "가상이체", "통신비"); const single = () => db.prepare("SELECT id,sector,amount FROM expenses WHERE amount=33500").all() as any[], rulesNow = JSON.stringify(db.prepare("SELECT * FROM expense_rules").all()), one = { id: single()[0].id, from: "common", to: "online" };
const moved = await http("POST", "/cost-sides/one", one); assert.equal(moved.status, 200, moved.body.message); assert.deepEqual(single().map((x) => x.sector), ["online"]);
assert.equal((await http("POST", "/cost-sides/one", one)).status, 409); assert.equal((await http("POST", "/cost-sides/one", { ...one, to: "nowhere" })).status, 400);
session.adminRole = "manager"; assert.equal((await http("POST", "/cost-sides/one", one)).status, 403); session.adminRole = "owner";
assert.equal((await http("POST", "/cost-sides/undo/" + moved.body.id)).status, 200); assert.deepEqual(single().map((x) => x.sector), ["common"]); assert.equal(JSON.stringify(db.prepare("SELECT * FROM expense_rules").all()), rulesNow);
// 매출이 없는 달도 계산한다
assert.deepEqual(sideProfit([{ sector: "common", revenue: 0, cogs: 100, sga: 50, nonOperating: 0 }], [{ pool: "cogs", net: 40, to: "store" }]), { store: -40, wholesale: 0, total: -150 });
server.close(); console.log("cost-sides ok"); process.exit(0);
