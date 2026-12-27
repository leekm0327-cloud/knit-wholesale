// 대표 개인 가계부. 가상 자료로 회사와 대표 사이의 돈, 분류 기억, 권한, 활동 기록을 확인한다.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-owner-money-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
const { sqlite: db, storage, seedPersonalCategories } = await import("../../server/storage") as any; seedPersonalCategories();
const { registerAutomationRoutes } = await import("../../server/automation");
const { registerAutoLedger, runCostJob } = await import("../../server/auto-ledger");
const { registerBankReview, bankLive } = await import("../../server/bank-review");
const { ownerMoneySummary } = await import("../../server/owner-money");
const { moneyLeft } = await import("../../shared/owner-money");

const clock = Date.parse("2026-12-27T00:00:00Z"), logs: string[] = [];
const app = express(); app.use(express.json());
const session: any = { userId: 1, role: "admin", adminRole: "owner" }; app.use((req: any, _res, next) => { req.session = session; next(); });
const owner: any = (req: any, res: any, next: any) => req.session.adminRole === "owner" ? next() : res.status(403).json({});
registerAutomationRoutes(app); registerBankReview(app, db, owner);
registerAutoLedger(app, db, owner, { toss: { configured: () => false, orders: async () => [] }, bank: () => ({ ...bankLive(), configured: () => true, sync: async () => ({ received: 0, added: 0 }) }), manage: async () => "", cards: async () => ({ cards: 1, lines: [] }) } as any,
  async () => {}, async (_r: any, _a: string, s: string) => { logs.push(s); }, () => clock);
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const api = async (method: string, path: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const ok = async (method: string, path: string, body?: object) => { const r = await api(method, "/owner-money" + path, body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const view = (month = "2026-12") => ok("GET", "?month=" + month);
// 회사 이익이 바뀌는 길은 지출뿐이다. 재무제표는 부가세를 빼므로 지출 합계로 비교한다.
const profit = async () => -(db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM expenses").get().n);

await storage.createCustomer({ email: 'owner@example.test', password: 'x', role: 'admin', adminRole: 'owner', businessName: '시험상점', managerName: '김대표', phone: '', bizRegNo: '', taxEmail: '', defaultAddress: '', paymentMethod: 'transfer' });
if (!db.prepare("SELECT 1 FROM fixed_cost_items WHERE name='소모품비'").get()) db.prepare("INSERT INTO fixed_cost_items(name,sector,active,sort_order,created_at) VALUES('소모품비','common',1,1,1)").run();
let ref = 0;
const bank = (date: string, amount: number, remark: string) => Number(db.prepare("INSERT INTO bank_review(environment,account,ref,at,deposit,withdraw,remark,currency) VALUES('production','11112222',?,?,0,?,?,'KRW')").run("r" + ++ref, date.replaceAll("-", "") + "100000", amount, remark).lastInsertRowid);
const card = (date: string, amount: number, merchant: string) => Number(db.prepare("INSERT INTO card_lines(card,tail,key,at,type,approval_no,amount,currency,merchant,debit,created_at) VALUES('h','3456',?,?,'spend',?,?,'KRW',?,0,1)").run("c" + ++ref, date.replaceAll("-", "") + "120000", String(ref), amount, merchant).lastInsertRowid);
assert.equal((await api("PUT", "/auto-ledger/cost", { enabled: true, from: "2026-12-01", sources: ["bank", "card"] })).status, 200);

// 본인 이체와 처음 보는 가게를 가른다
const draw = bank("2026-12-02", 300000, "토스뱅크 김대표"), keep = bank("2026-12-03", 500000, "김대표"), firm = bank("2026-12-04", 70000, "간판수리"), loan = bank("2026-12-04", 90000, "가나은행이자");
let m = await view(), start = await profit();
assert.deepEqual([m.asks.map((a: any) => a.id).sort(), m.otherAsks, m.taken], [[draw, keep], 2, 0]);
assert(m.asks.every((a: any) => a.remember !== true), "본인 이체는 기억하지 않는 것이 처음 값이다");

// 생활비로 가져온 돈은 들어온 돈이 되고 회사 이익은 그대로다
let r = await ok("POST", `/asks/bank/${draw}`, { kind: "draw", seen: 300000 });
m = await view(); assert.deepEqual([m.taken, m.spent, moneyLeft(m), m.asks.length], [300000, 0, 300000, 1]); assert.equal(await profit(), start);
await ok("POST", `/actions/${r.undo}/undo`); m = await view(); assert.deepEqual([m.taken, m.asks.length], [0, 2]); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM personal_ledger").get().n, 0);
await ok("POST", `/asks/bank/${draw}`, { kind: "draw", seen: 300000 }); assert.equal((await api("POST", `/owner-money/asks/bank/${draw}`, { kind: "draw", seen: 300000 })).status, 409);
// 옮겨 둔 돈은 양쪽 다 그대로다. 같은 이름의 다음 이체도 다시 묻는다
await ok("POST", `/asks/bank/${keep}`, { kind: "exclude", seen: 500000, remember: false });
const again = bank("2026-12-05", 100000, "김대표"); m = await view(); assert.deepEqual([m.taken, m.asks.map((a: any) => a.id)], [300000, [again]]); assert.equal(await profit(), start);
// 사업 비용으로 들어간 이체는 다시 고를 수 있다
r = await ok("POST", `/asks/bank/${again}`, { kind: "expense", category: "소모품비", sector: "common", seen: 100000, remember: false });
assert.equal(await profit(), start - 100000); m = await view(); assert.equal(m.booked.length, 1); await ok("POST", `/actions/${m.booked[0].actionId}/undo`);
assert.equal(await profit(), start); m = await view(); assert.deepEqual([m.booked.length, m.asks.length], [0, 1]); await ok("POST", `/asks/bank/${again}`, { kind: "exclude", seen: 100000, remember: false });

// 회사 카드로 쓴 개인 지출은 가져온 돈이면서 쓴 돈이다. 분류를 바꾸면 가게를 기억한다
const shop = [card("2026-12-06", 20000, "바다식당"), card("2026-12-07", 30000, "바다식당")];
await ok("GET", ""); assert.equal((await api("POST", `/owner-money/asks/card/${shop[0]}`, { kind: "draw", seen: 20000 })).status, 409);
await ok("POST", `/asks/card/${shop[0]}`, { kind: "personal", seen: 20000, remember: true });
m = await view(); assert.deepEqual([m.taken, m.spent, moneyLeft(m), m.entries.length, m.entries[0].company], [350000, 50000, 300000, 2, true]);
const food = m.categories.find((c: any) => c.name === "식비").id;
assert.match((await ok("PUT", `/entries/${m.entries[0].id}/category`, { categoryId: food })).message, /1건/);
const third = card("2026-12-08", 10000, "바다식당"); await runCostJob();
m = await view(); assert(third && m.entries.length === 3 && m.entries.every((e: any) => e.categoryId === food)); assert.equal((await api("DELETE", `/owner-money/entries/${m.entries[0].id}`)).status, 409); assert.equal(await profit(), start);
assert.equal((await api("POST", "/owner-money/fronts", { ledgerId: m.entries[0].id, category: "소모품비", sector: "store" })).status, 409, "회사 돈으로 낸 것은 대신 낸 돈이 아니다");

// 개인 돈으로 낸 회사 비용: 비용은 한 번만 늘고, 통장에서 돌려주면 받을 돈이 없어진다
await ok("POST", "/entries", { date: "2026-12-10", name: "비품", amount: 84000, categoryId: food }); await ok("POST", "/entries", { date: "2026-12-11", name: "점심", amount: 9000, categoryId: food });
m = await view(); const item = m.entries.find((e: any) => e.name === "비품");
await ok("POST", "/fronts", { ledgerId: item.id, category: "소모품비", sector: "store" }); assert.equal((await api("POST", "/owner-money/fronts", { ledgerId: item.id, category: "소모품비", sector: "store" })).status, 409);
m = await view(); assert.deepEqual([m.spent, m.fronted, moneyLeft(m)], [69000, 84000, 360000 - 69000 - 84000]); assert.equal(await profit(), start - 84000); assert.equal((await view("2027-01")).fronts.length, 1, "받을 돈은 다음 달에도 보인다");
assert.deepEqual(ownerMoneySummary(db, "2026-12-01", "2026-12-31"), { taken: 360000, owed: 84000 });
const back = bank("2026-12-20", 84000, "토스뱅크 김대표"); m = await view(); assert.equal(m.asks[0].repayable, true);
r = await ok("POST", `/asks/bank/${back}`, { kind: "repay", seen: 84000 }); m = await view(); assert.deepEqual([m.fronted, m.taken, m.fronts[0].repaid], [0, 360000, true]); assert.equal(await profit(), start - 84000);
assert.equal((await api("PUT", `/owner-money/fronts/${m.fronts[0].id}/repaid`, { on: false })).status, 409); await ok("POST", `/actions/${r.undo}/undo`); assert.equal((await view()).fronted, 84000);
// 통장 내역 화면에서 분류를 바꿔도 가계부 쪽이 함께 풀린다
await ok("POST", `/asks/bank/${back}`, { kind: "draw", seen: 84000 }); assert.equal((await view()).taken, 444000);
assert.equal((await api("PATCH", `/bank-live/${back}`, { state: "transfer", targetId: null, memo: "" })).status, 200); assert.equal((await view()).taken, 360000);
await ok("DELETE", `/fronts/${m.fronts[0].id}`); m = await view(); assert.deepEqual([m.fronts.length, m.spent], [0, 153000]); assert.equal(await profit(), start); await ok("DELETE", `/entries/${item.id}`);
assert.equal((await api("POST", "/owner-money/entries", { date: "2027-02-01", name: "", amount: 1, categoryId: food })).status, 400);

// 활동 기록에는 개인 지출의 상호와 금액이 없고, 매니저는 예전 비용 기록도 보지 못한다
await api("POST", `/auto-ledger/cost/bank/${firm}`, { kind: "expense", category: "소모품비", sector: "store", seen: 70000 }); await api("POST", `/auto-ledger/cost/bank/${loan}`, { kind: "exclude", seen: 90000 });
const text = logs.join("\n"); assert.match(text, /간판수리/); for (const word of ["바다식당", "김대표", "비품", "점심", "가나은행", "90,000"]) assert(!text.includes(word), word);
for (const action of ["auto_ledger.decide", "expense.dedupe", "expense_import", "order.admin_update"]) await storage.logActivity({ actorUserId: 1, actorEmail: "x", actorRole: "owner", action, targetType: "", targetId: "", summary: "" });
assert.deepEqual((await storage.listActivityLogs({ hide: ["auto_ledger.", "expense"] })).logs.map((l: any) => l.action), ["order.admin_update"]); assert.equal((await storage.listActivityLogs({ action: "auto_ledger.decide", hide: ["auto_ledger."] })).total, 0);
session.adminRole = "manager"; for (const [method, path] of [["GET", ""], ["POST", "/entries"], ["DELETE", "/entries/1"], ["PUT", "/entries/1/category"], ["POST", "/fronts"], ["PUT", "/fronts/1/repaid"], ["DELETE", "/fronts/1"], ["POST", "/asks/bank/1"], ["POST", "/actions/1/undo"]]) assert.equal((await api(method, "/owner-money" + path, method === "GET" ? undefined : {})).status, 403, path);
server.close();
console.log("PASS owner money: draws, transfers, fronts, repayment, categories, undo, logs, permissions");
process.exit(0);
