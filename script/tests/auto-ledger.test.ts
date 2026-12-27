import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-ledger-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
const { createTossClient, sumTossOrders } = await import("../../server/tossplace-client");
const { readCardLines, normalizeCardLine, manageUrl } = await import("../../server/barobill-card");
const { sqlite: db, storage } = await import("../../server/storage") as any;
const { registerAutomationRoutes, runJob } = await import("../../server/automation");
const { registerAutoLedger } = await import("../../server/auto-ledger");
const { registerBankReview, bankLive } = await import("../../server/bank-review");
const { readOwnerOverview } = await import("../../server/owner-overview");
const { overviewParts } = await import("../../shared/overview-parts");

// ── 토스포스 주문 더하기
let no = 0;
const item = (title: string, price: number, quantity = 1, extra: object = {}, category = "커피") => ({ item: { title, category: { title: category } }, itemPrice: { priceType: "FIXED", priceUnit: 1, priceValue: price }, optionChoices: [], appliedDiscounts: [], quantity, ...extra });
const order = (openedAt: string, total: number, lineItems: object[], extra: object = {}) => ({ id: String(++no), orderState: "COMPLETED", createdAt: openedAt, openedAt, lineItems, payments: [{ state: "APPROVED", amount: total }], chargePrice: { totalAmount: total, tipAmount: 0, serviceChargeAmount: 0 }, ...extra });
const sums = sumTossOrders([
  order("2026-12-24T15:00:00Z", 9000, [item("라떼", 5000, 1, { optionChoices: [{ priceValue: 500, quantity: 1 }] }), item("쿠키", 4000, 1, { appliedDiscounts: [{ amount: 500 }] }, "디저트"), item("3번", 0, 1, {}, "Seat")]), // 한국 시간 25일 0시
  order("2026-12-25T14:59:59Z", 10000, [item("필터", 4000, 3), item("포장", 0)]),                       // 주문 할인 2천원
  order("2026-12-25T01:00:00Z", 0, [item("라떼", 5000, 2)]),                                              // 선결제로 마신 음료는 수량만
  order("2026-12-25T01:00:00Z", 7000, [item("라떼", 7000)], { orderState: "CANCELLED" }),
  order("2026-12-25T01:00:00Z", 7000, [item("라떼", 7000)], { payments: [{ state: "CANCELLED" }] }),
  order("2026-12-25T01:00:00Z", 3300, [item("차", 3000)], { chargePrice: { totalAmount: 3300, tipAmount: 300 } }),
]);
const xmas = sums.get("2026-12-25")!;
assert.deepEqual([sums.size, xmas.amount, xmas.orders], [1, 22000, 4]);
assert.deepEqual(xmas.products.map((p) => [p.product, p.qty, p.amount]), [["라떼", 3, 5500], ["쿠키", 1, 3500], ["필터", 3, 10000], ["차", 1, 3000]]);
assert.equal(xmas.hourly.reduce((n, h) => n + h.amount, 0), 22000); assert(xmas.hourly.some((h) => h.hour === 0) && xmas.hourly.some((h) => h.hour === 23));
const thirds = sumTossOrders([order("2026-12-25T01:00:00Z", 100, [item("가", 1), item("나", 1), item("다", 1)])]).get("2026-12-25")!;
assert.equal(thirds.products.reduce((n, p) => n + p.amount, 0), 100, "나눈 금액의 합은 주문 금액과 같다");
const odd = sumTossOrders([order("2026-12-25T01:00:00Z", 10000, []), order("2026-12-25T01:00:00Z", 10000, [item("라떼", 10000)], { payments: [{ state: "APPROVED", amount: 6000 }, { state: "CANCELLED", amount: 4000 }] }), order("2026-12-25T01:00:00Z", 5000, [item("라떼", 5000)], { payments: [{ state: "CANCELLED", amount: 5000 }, { state: "APPROVED", amount: 5000 }] })]).get("2026-12-25")!;
assert.deepEqual([odd.amount, odd.products.map((p) => [p.product, p.amount]), odd.hourly.reduce((n, h) => n + h.amount, 0)], [21000, [["상품명 없음", 10000], ["라떼", 11000]], 21000]);
assert.throws(() => sumTossOrders([order("2026-12-25T01:00:00", 100, [item("가", 1)])]), /시각/);

const asked: any[] = [];
const toss = createTossClient({ TOSSPLACE_ACCESS_KEY: "a", TOSSPLACE_SECRET_KEY: "s", TOSSPLACE_MERCHANT_ID: "42" } as any, (async (u: string, init: any) => {
  const url = new URL(u); asked.push([url, init.headers]);
  return Response.json({ resultType: "SUCCESS", success: url.searchParams.get("cursor") ? { items: [{ id: "2" }], cursor: null } : { items: [{ id: "1" }, { id: "2" }], cursor: "next" } });
}) as any);
assert.equal((await toss.orders("2026-12-20")).length, 2); assert.equal(asked.length, 2);
assert.equal(asked[0][0].pathname, "/api-public/openapi/v1/merchants/42/order/orders/by-cursor"); assert.equal(asked[0][0].searchParams.get("from"), "2026-12-19T15:00:00.000Z"); assert.equal(asked[0][1]["x-access-key"], "a");
await assert.rejects(createTossClient({ TOSSPLACE_ACCESS_KEY: "a", TOSSPLACE_SECRET_KEY: "s", TOSSPLACE_MERCHANT_ID: "42" } as any, (async () => new Response("", { status: 403 })) as any).orders("2026-12-20"), /권한/);
assert.equal(createTossClient({} as any).configured(), false);

// ── 바로빌 카드 응답
const realFetch = globalThis.fetch; let cardXml = "<CardInfo><CardNum>1234567890123456</CardNum></CardInfo>"; const calls: string[] = [];
const soap = (m: string, inner: string) => new Response(`<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${m}Response xmlns="http://ws.baroservice.com/"><${m}Result>${inner}</${m}Result></${m}Response></soap:Body></soap:Envelope>`);
const history = (key: string, amount: string, extra = "") => `<CardApprovalHistory><HistoryKey>${key}</HistoryKey><ApprovalType>승인</ApprovalType><ApprovalNum>1</ApprovalNum><ApprovalDT>20261225101010</ApprovalDT><ApprovalAmount>${amount}</ApprovalAmount><CurrencyCode>KRW</CurrencyCode><StoreName>가게 &amp; 점</StoreName><IsDebit>false</IsDebit>${extra}</CardApprovalHistory>`;
globalThis.fetch = (async (_u: any, init: any) => { const body = String(init.body); calls.push(body);
  if (body.includes("GetCards")) return soap("GetCards", cardXml);
  const page = body.includes("<CurrentPage>2<") ? 2 : 1;
  return soap("GetApprovalHistories", `<CurrentPage>${page}</CurrentPage><MaxPageNum>2</MaxPageNum><Histories>${history("k" + page, "5000")}</Histories>`); }) as any;
const creds = { key: "k".repeat(20), corp: "0".repeat(10), id: "id" };
const got = await readCardLines("2026-12-01", "2026-12-27", creds);
assert.deepEqual([got.cards, got.lines.map((l) => [l.key, l.amount, l.type, l.merchant, l.tail])], [1, [["k1", 5000, "spend", "가게 & 점", "3456"], ["k2", 5000, "spend", "가게 & 점", "3456"]]]);
assert(!JSON.stringify(got).includes("1234567890123456"), "카드번호를 남기지 않는다"); assert(calls[1].includes("<StartDate>20261201<"));
cardXml = "<CardInfo><CardNum>-50101</CardNum></CardInfo>"; assert.equal((await readCardLines("2026-12-01", "2026-12-02", creds)).cards, 0);
cardXml = "<CardInfo><CardNum>-10002</CardNum></CardInfo>"; await assert.rejects(readCardLines("2026-12-01", "2026-12-02", creds), /-10002/);
// 등록 창 주소: 바로빌 https 주소만 넘긴다
{ let asked = "", reply = "https://www.barobill.co.kr/x?t=1&amp;u=2"; globalThis.fetch = (async (u: any, init: any) => { asked = String(u); return soap(String(init.body).includes("<GetCardManagementURL") ? "GetCardManagementURL" : "GetBankAccountManagementURL", reply); }) as any;
  assert.equal(await manageUrl("card", creds), "https://www.barobill.co.kr/x?t=1&u=2"); assert.match(asked, /CARD\.asmx$/); await manageUrl("bank", creds); assert.match(asked, /BANKACCOUNT\.asmx$/);
  reply = "-10002"; await assert.rejects(manageUrl("card", creds), /-10002/); for (reply of ["http://www.barobill.co.kr/", "https://barobill.co.kr.evil.test/", "x"]) await assert.rejects(manageUrl("card", creds), /주소/); }
globalThis.fetch = realFetch;
const raw = (o: object) => normalizeCardLine({ HistoryKey: "x", ApprovalDT: "20261225101010", ApprovalType: "승인", ApprovalAmount: "1000", ...o }, "1111222233334444");
assert.deepEqual([raw({ ApprovalAmount: "12.50" }).currency, raw({ UseLocation: "해외" }).currency, raw({ CurrencyCode: "USD", ApprovalAmount: "12.5" }).amount, raw({ ApprovalType: "승인 취소", ApprovalAmount: "-1000" }).type, raw({ ApprovalAmount: "-1,000" }).amount, raw({ ApprovalType: "?" }).type], ["외화", "외화", 12.5, "refund", 1000, "unknown"]);
assert.throws(() => raw({ ApprovalAmount: "" }), /금액/);

// ── 장부 반영
let clock = Date.parse("2026-12-27T00:00:00Z"); // 한국 시간 12월 27일 9시
let shop: any[] = [], tossOn = true, tossError = "", cards: any[] = [], cardCount = 1, cardError = "", bankError = "";
const app = express(); app.use(express.json());
const session: any = { userId: 1, role: "admin", adminRole: "owner" }; app.use((req: any, _res, next) => { req.session = session; next(); });
const owner: any = (req: any, res: any, next: any) => req.session.adminRole === "owner" ? next() : res.status(403).json({});
registerAutomationRoutes(app); registerBankReview(app, db, owner);
const asks: string[] = [], logs: string[] = [];
registerAutoLedger(app, db, owner, {
  toss: { configured: () => tossOn, orders: async (from: string) => { asks.push(from); if (tossError) throw new Error(tossError); return shop; } },
  bank: () => ({ ...bankLive(), configured: () => true, sync: async () => { if (bankError) throw new Error(bankError); return { received: 0, added: 0 }; } }),
  manage: async (source: string) => { if (source === "bank") throw new Error("secret detail"); return "https://www.barobill.co.kr/card"; },
  cards: async () => { if (cardError) throw new Error(cardError); return { cards: cardCount, lines: cards }; },
}, (key: string) => runJob(key, "manual"), async (_r: any, _a: string, s: string) => { logs.push(s); }, () => clock);
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const call = async (method: string, path = "", body?: object) => { const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin/auto-ledger${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const state = async () => (await call("GET")).body;
const check = async (id: "store" | "cost") => { await call("POST", `/${id}/check`); for (let i = 0; i < 400; i++) { const s = (await state())[id]; if (!s.running) return s; await new Promise((r) => setTimeout(r, 10)); } throw Error("끝나지 않음"); };

// 매장 매출
const sold = (date: string) => db.prepare("SELECT amount,memo FROM store_sales WHERE sector='store' AND sale_date=? ORDER BY id").all(date);
const put = (date: string, amount: number, memo = "") => db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES(?,?,?,'store',1)").run(date, amount, memo);
const at = (date: string, total: number, name = "라떼") => order(`${date}T03:00:00Z`, total, [item(name, total)]);
put("2026-12-24", 11111, "손으로 적음"); put("2026-12-25", 5000, "POS 자동 반영");
shop = [at("2026-12-23", 3000), at("2026-12-24", 4000), at("2026-12-25", 5000), at("2026-12-26", 6000), at("2026-12-27", 9999)];
let s = await check("store");
assert.match(s.checkError, /^$/); assert.equal(sold("2026-12-26").length, 0, "켜기 전에는 장부를 바꾸지 않는다"); assert.equal(s.days[0].total, 6000);
assert.equal((await call("PUT", "/store", { enabled: true, from: "" })).status, 409); assert.equal((await call("PUT", "/store", { enabled: true, from: "2025-01-01" })).status, 409);
assert.equal((await call("PUT", "/store", { enabled: true, from: "2026-12-24" })).status, 200);
s = await check("store"); assert.equal(s.lastStatus, "ok", s.lastMessage);
assert.deepEqual([sold("2026-12-23").length, sold("2026-12-24")[0].amount, sold("2026-12-25")[0].memo, sold("2026-12-26")[0], sold("2026-12-27").length], [0, 11111, "POS 자동 반영", { amount: 6000, memo: "토스포스 자동 반영" }, 0]);
assert.deepEqual(s.days.slice(0, 3).map((d: any) => [d.state, d.differs]), [["auto", false], ["same", false], ["hand", true]]);
assert.equal(db.prepare("SELECT SUM(amount) AS n FROM pos_product_sales WHERE sale_date='2026-12-26'").get().n, 6000);
// 나중에 생긴 취소는 판 날에서 빠지고, 읽지 못하면 장부를 그대로 둔다
shop[3] = at("2026-12-26", 2500); await check("store"); assert.equal(sold("2026-12-26")[0].amount, 2500); assert.equal(db.prepare("SELECT SUM(amount) AS n FROM pos_product_sales WHERE sale_date='2026-12-26'").get().n, 2500);
tossError = "끊김"; s = await check("store"); assert.equal(s.lastStatus, "fail"); assert.equal(sold("2026-12-26")[0].amount, 2500); tossError = "";
{ const keep = shop; shop = []; s = await check("store"); assert.match(s.lastMessage, /하나도 없습니다/); assert.equal(sold("2026-12-26")[0].amount, 2500); shop = keep; }
{ const keep = shop; shop = shop.filter((x) => !x.openedAt.startsWith("2026-12-26")); s = await check("store"); assert.match(s.lastMessage, /2026-12-26 주문이 오지 않아/); assert.equal(sold("2026-12-26")[0].amount, 2500); shop = keep; }
await check("store");
assert.equal((await call("POST", "/store/2026-12-24/apply", { total: 4000, ledger: 1 })).status, 409); assert.equal((await call("POST", "/store/2026-12-24/apply", { total: 4000, ledger: 11111 })).status, 200);
assert.deepEqual(sold("2026-12-24"), [{ amount: 4000, memo: "토스포스 자동 반영" }]);
db.prepare("DELETE FROM store_sales WHERE sale_date='2026-12-26' AND sector='store'").run(); s = await check("store"); assert.equal(sold("2026-12-26").length, 0, "직접 지운 날은 다시 넣지 않는다");
assert.equal((await call("POST", "/store/2026-12-26/keep", { total: 2500, ledger: null })).status, 200); assert.equal((await state()).store.days[0].differs, false);
clock += 40 * 86400000; shop.push(at("2027-01-20", 1000)); asks.length = 0; await check("store"); assert(asks[0] <= "2026-12-28", "오래 멈췄으면 멈춘 날부터 읽는다"); clock -= 40 * 86400000;

// 비용
const category = (name: string, type: string, sector = "common") => db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,0,1,?,?,0,1)").run(name, sector, type);
db.exec("DELETE FROM fixed_cost_items; DELETE FROM expenses; DELETE FROM expense_rules; DELETE FROM personal_ledger"); category("급여", "sga"); category("식자재", "cogs", "store"); category("부가세 납부", "none"); category("소모품", "sga");
let ref = 0;
const bank = (date: string, withdraw: number, remark: string, deposit = 0) => Number(db.prepare("INSERT INTO bank_review(environment,account,ref,at,deposit,withdraw,remark,currency) VALUES('production','99990001111',?,?,?,?,?,'KRW')").run("r" + ++ref, date.replaceAll("-", "") + "100000", deposit, withdraw, remark).lastInsertRowid);
const card = (date: string, amount: number, merchant: string, extra: object = {}) => ({ card: "c1", tail: "4444", key: "h" + ++ref, at: date.replaceAll("-", "") + "120000", type: "spend", approvalNo: "a" + ref, amount, currency: "KRW", merchant, debit: false, ...extra });
const spend = (date: string, category: string, amount: number, memo: string) => Number(db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,'common',1)").run(date, category, amount, memo).lastInsertRowid);
const ledger = () => db.prepare("SELECT expense_date AS d,category AS c,amount AS a,memo AS m FROM expenses WHERE id>? ORDER BY id").all(base) as any[];
const rule = (key: string, category: string, excluded = 0, personal = 0) => db.prepare("INSERT INTO expense_rules(merchant_key,sample_name,category,sector,personal,excluded,hits,updated_at) VALUES(?,?,?,'common',?,?,1,1)").run(key, key, category, personal, excluded);
db.prepare("INSERT INTO suppliers(name,created_at) SELECT '클라리멘토',1 WHERE NOT EXISTS(SELECT 1 FROM suppliers WHERE name='클라리멘토')").run();
spend("2026-10-01", "식자재", 100, "우유상회"); spend("2026-11-01", "식자재", 200, "우유상회"); spend("2026-11-02", "소모품", 300, "한번가게");
const handMade = spend("2026-12-21", "소모품", 7700, "문구점"); const lump = spend("2026-12-22", "소모품", 8800, "카드값 모음");
const base = lump;
rule("김직원", "급여"); rule("이직원", "급여"); rule("국세", "부가세 납부"); rule("내통장", "", 1); rule("편의점", "", 0, 1);
const kim = bank("2026-12-20", 2000000, "김직원"), _lee = bank("2026-12-20", 2000000, "이직원"); // 같은 날 같은 금액 급여 두 건
const milk = bank("2026-12-20", 50000, "우유상회"), once1 = bank("2026-12-20", 60000, "한번가게"), fresh = bank("2026-12-20", 70000, "처음가게");
const _tax = bank("2026-12-20", 900000, "국세"), mine = bank("2026-12-20", 5000000, "내통장"), issuer = bank("2026-12-20", 1500000, "국민카드"), factory = bank("2026-12-20", 3000000, "클라리멘토"), early = bank("2026-12-01", 44000, "우유상회");
bank("2026-12-20", 0, "입금", 77777); const same = bank("2026-12-21", 7700, "문구점"), near = bank("2026-12-23", 8800, "우유상회");
let c = await check("cost");
assert.equal(ledger().length, 0, "켜기 전에는 넣지 않는다"); assert(c.ready.count >= 4); assert.equal(c.written.reduce((n: number, d: any) => n + d.count, 0), 4);
assert.equal((await call("PUT", "/cost", { enabled: true, from: "2026-12-15", sources: [] })).status, 400);
assert.equal((await call("PUT", "/cost", { enabled: true, from: "2026-12-15", sources: ["bank"] })).status, 200);
c = await check("cost"); assert.equal(c.lastStatus, "ok", c.lastMessage);
assert.deepEqual(ledger().map((e) => [e.c, e.a, e.m]), [["급여", 2000000, "김직원"], ["급여", 2000000, "이직원"], ["식자재", 50000, "우유상회"], ["부가세 납부", 900000, "국세"]]);
const bankState = (id: number) => db.prepare("SELECT state,target_id AS t FROM bank_review WHERE id=?").get(id);
assert.deepEqual([bankState(same), bankState(mine).state, bankState(factory).state, bankState(early).state], [{ state: "expense", t: handMade }, "other", "pending", "pending"]);
const ask = (id: number, source = "bank") => c.asks.find((a: any) => a.source === source && a.id === id);
assert.deepEqual(c.asks.map((a: any) => a.id).sort(), [once1, fresh, issuer, near].sort()); assert.equal(ask(issuer).suggest, "exclude"); assert.equal(ask(near).similar.id, lump); assert.match(ask(fresh).reason, /처음/);
await check("cost"); assert.equal(ledger().length, 4, "두 번 돌아도 두 번 넣지 않는다");

// 정하면 기억하고, 같은 곳의 나머지도 따라간다
const fresh2 = bank("2026-12-24", 71000, "처음가게");
const pick = (id: number, body: object, source = "bank") => call("POST", `/cost/${source}/${id}`, { kind: "expense", category: "소모품", sector: "store", remember: true, ...body });
assert.equal((await pick(fresh, { seen: 1 })).status, 409); assert.equal((await pick(fresh, { seen: 70000, category: "없는 항목" })).status, 409);
let r = await pick(fresh, { seen: 70000 }); assert.equal(r.status, 200, r.body.message); assert.match(r.body.message, /같은 곳 1건/);
assert.deepEqual(ledger().slice(-2).map((e) => e.a), [70000, 71000]); assert.equal((await pick(fresh, { seen: 70000 })).status, 409);
// 이미 적은 지출과 연결하면 새로 넣지 않는다
assert.equal((await pick(near, { kind: "link", expenseId: handMade, seen: 8800 })).status, 409); assert.equal((await pick(near, { kind: "link", expenseId: lump, seen: 8800 })).status, 200); assert.equal(ledger().length, 6); assert.equal(bankState(near).t, lump);
// '다음부터 이대로'를 끄면 다음에도 묻는다
await pick(once1, { seen: 60000, remember: false }); const once2 = bank("2026-12-24", 61000, "한번가게"); c = await check("cost"); assert.match(ask(once2).reason, /매번/); assert.equal(ask(once2).category, "소모품");
await pick(issuer, { kind: "exclude", seen: 1500000 }); bank("2026-12-25", 1400000, "국민카드"); c = await check("cost"); assert(!c.asks.some((a: any) => a.name === "국민카드")); assert(!ledger().some((e) => e.m === "국민카드"));

// 카드: 취소, 외화, 체크카드, 개인 지출, 같은 곳에서 두 번
rule("빵집", "식자재");
const paid = card("2026-12-22", 30000, "빵집"), twice = [card("2026-12-23", 4500, "빵집"), card("2026-12-23", 4500, "빵집")];
cards = [paid, ...twice, card("2026-12-22", 50000, "우유상회"), card("2026-12-21", 60000, "체크가게", { debit: true }), card("2026-12-23", 12.5, "해외앱", { currency: "USD" }), card("2026-12-23", 3300, "편의점"), card("2026-12-23", 999, "거절가게", { type: "void" }), card("2026-12-10", 100, "빵집")];
await call("PUT", "/cost", { enabled: true, from: "2026-12-15", sources: ["bank", "card"] }); c = await check("cost"); assert.equal(c.lastStatus, "ok", c.lastMessage); assert.equal(c.cards, 1);
const bakery = () => ledger().filter((e) => e.m === "빵집").map((e) => e.a);
assert.deepEqual(bakery(), [30000, 4500, 4500]); assert.equal(db.prepare("SELECT amount AS a FROM personal_ledger").get().a, 3300);
assert.deepEqual(c.asks.filter((a: any) => a.source === "card").map((a: any) => a.name).sort(), ["우유상회", "해외앱"].sort());
const debit = c.asks.find((a: any) => a.name === "우유상회" && a.source === "card"); assert.match(debit.reason, /이미 있습니다/); assert.equal(debit.remember, null);
assert(!ledger().some((e) => e.m === "체크가게"), "체크카드는 통장 쪽만 비용이다");
r = await pick(debit.id, { kind: "link", expenseId: debit.similar.id, seen: 50000 }, "card"); assert.equal(r.status, 200, r.body.message); assert.equal(ledger().filter((e) => e.a === 50000).length, 1);
const rules = (k: string) => db.prepare("SELECT category,excluded,ask FROM expense_rules WHERE merchant_key=?").get(k);
assert.equal(rules("우유상회"), undefined, "겹침에 대한 답은 규칙이 되지 않는다");
const usd = c.asks.find((a: any) => a.name === "해외앱"); assert.equal((await pick(usd.id, { seen: 12.5 }, "card")).status, 409); assert.equal((await pick(usd.id, { seen: 12.5, amount: 18000 }, "card")).status, 200); assert.equal(ledger().at(-1)!.a, 18000);
cards = [card("2026-12-25", 30000, "빵집", { type: "refund", approvalNo: paid.approvalNo }), card("2026-12-25", 1000, "빵집", { type: "refund", approvalNo: twice[0].approvalNo })];
c = await check("cost"); assert.deepEqual(bakery(), [4500, 4500], "전액 취소는 지출을 지운다"); const part = c.asks.find((a: any) => a.refund); assert.equal(part.amount, 1000);
await pick(part.id, { category: "식자재", seen: 1000 }, "card"); assert.deepEqual(bakery(), [4500, 4500, -1000], "부분 취소는 뺀 금액으로 적는다");
await check("cost"); assert.equal(bakery().length, 3);

// 되돌리기: 다시 저절로 들어가지 않는다. 통장 내역 화면에서 되돌려도 같다
c = (await state()).cost; const act = (name: string) => c.recent.find((a: any) => a.name === name);
const n = ledger().length; assert.equal((await call("POST", `/cost/actions/${act("김직원").id}/undo`, {})).status, 200); assert.equal((await call("POST", `/cost/actions/${act("김직원").id}/undo`, {})).status, 409);
c = await check("cost"); assert.equal(ledger().length, n - 1); assert.match(ask(kim).reason, /되돌린/);
const posting = db.prepare("SELECT id FROM bank_live_postings WHERE bank_id=? AND cancelled_at IS NULL").get(milk).id; db.transaction(() => bankLive().cancel(milk, posting, "화면에서 취소", 1))();
c = await check("cost"); assert.match(ask(milk).reason, /되돌린/); assert(!c.recent.some((a: any) => a.source === "bank" && a.name === "우유상회" && a.amount === 50000)); assert.equal((await pick(milk, { category: "식자재", seen: 50000 })).status, 200);
await call("POST", `/cost/actions/${act("편의점").id}/undo`, {}); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM personal_ledger").get().n, 0);
await call("POST", `/cost/actions/${act("문구점").id}/undo`, {}); assert(db.prepare("SELECT 1 FROM expenses WHERE id=?").get(handMade), "직접 적은 지출은 되돌려도 남는다");
// 독립 검토에서 나온 경우들
{
  const ofName = (name: string) => ledger().filter((e) => e.m === name).map((e) => e.a), cardAsk = (name: string) => c.asks.find((a: any) => a.name === name && a.source === "card");
  rule("겹침가게", "소모품"); rule("간식", "", 0, 1);
  // 겹친 카드 줄에 '비용 아님'을 골라도 그곳의 다음 결제는 들어간다
  bank("2026-12-25", 45000, "겹침가게"); cards = [card("2026-12-25", 45000, "겹침가게")]; c = await check("cost"); assert.deepEqual(ofName("겹침가게"), [45000]);
  await pick(cardAsk("겹침가게").id, { kind: "exclude", seen: 45000 }, "card"); bank("2026-12-26", 46000, "겹침가게"); await check("cost"); assert.deepEqual(ofName("겹침가게"), [45000, 46000]);
  // 처음 보는 곳이 통장과 카드에 함께 나와도 규칙을 만들지 않는다
  bank("2026-12-25", 47000, "새가게"); cards = [card("2026-12-25", 47000, "새가게")]; c = await check("cost"); assert.equal(cardAsk("새가게").remember, null); await pick(cardAsk("새가게").id, { kind: "exclude", seen: 47000 }, "card"); assert.equal(rules("새가게"), undefined);
  // 손 기록, 통장, 카드가 한꺼번에 들어와도 한 번만
  spend("2026-12-25", "소모품", 48000, "겹침가게"); bank("2026-12-25", 48000, "겹침가게"); cards = [card("2026-12-25", 48000, "겹침가게")]; c = await check("cost"); assert.equal(ledger().filter((e) => e.a === 48000).length, 1); assert(cardAsk("겹침가게"));
  // 통장 쪽으로 잡힌 결제나 손으로 적은 결제가 취소되면 조용히 닫지 않고 묻는다
  const linked = cards[0]; await pick(cardAsk("겹침가게").id, { kind: "link", expenseId: cardAsk("겹침가게").similar.id, seen: 48000 }, "card");
  spend("2026-12-24", "소모품", 49000, "겹침가게"); const byHand = card("2026-12-24", 49000, "겹침가게"), lone = card("2026-12-24", 51000, "다른새가게");
  cards = [card("2026-12-26", 48000, "겹침가게", { type: "refund", approvalNo: linked.approvalNo }), byHand, card("2026-12-26", 49000, "겹침가게", { type: "refund", approvalNo: byHand.approvalNo }), lone, card("2026-12-26", 51000, "다른새가게", { type: "refund", approvalNo: lone.approvalNo })];
  c = await check("cost"); assert.deepEqual(c.asks.filter((a: any) => a.refund).map((a: any) => a.amount).sort(), [48000, 49000]); assert(!c.asks.some((a: any) => a.name === "다른새가게"));
  // 개인 지출도 통장과 카드에 함께 나오면 한 번만. 다음 날 들어와도 같다
  const house = () => db.prepare("SELECT COUNT(*) AS n FROM personal_ledger").get().n; const h0 = house();
  bank("2026-12-25", 5200, "간식"); cards = [card("2026-12-25", 5200, "간식")]; c = await check("cost"); assert.equal(house(), h0 + 1); assert(cardAsk("간식"));
  const snack = bank("2026-12-26", 5300, "간식"); await check("cost"); cards = [card("2026-12-26", 5300, "간식")]; await check("cost"); assert.equal(house(), h0 + 2);
  // 통장 내역 화면에서 다시 분류하면 가계부 줄도 빠진다
  const patched = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin/bank-live/${snack}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: "pending", targetId: null, memo: "" }) });
  assert.equal(patched.status, 200, await patched.text()); assert.equal(house(), h0 + 1);
  // 오래 열어 둔 화면에서 같은 손 기록에 두 줄을 연결하지 못한다
  const one = spend("2026-12-25", "소모품", 8900, "메모"), a1 = bank("2026-12-25", 8900, "가게A"), b1 = bank("2026-12-25", 8900, "가게B");
  assert.equal((await pick(a1, { kind: "link", expenseId: one, seen: 8900 })).status, 200); assert.equal((await pick(b1, { kind: "link", expenseId: one, seen: 8900 })).status, 409);
}
// 가게별로 나누기: 고른 것만 바뀌고, 규칙과 금액은 그대로다
{
  rule("쇼핑몰", "소모품"); cards = [11000, 12000, 13000, 14000].map((n, i) => card(`2026-12-2${i + 1}`, n, "쇼핑몰")); c = await check("cost");
  const mall = () => c.places.find((p: any) => p.name === "쇼핑몰"), of = (n: number) => mall().items.find((i: any) => i.amount === n), row = (n: number) => db.prepare("SELECT category AS c,sector AS s FROM expenses WHERE amount=? AND memo='쇼핑몰'").get(n);
  const home = (n: number) => db.prepare("SELECT COUNT(*) AS n FROM personal_ledger WHERE amount=? AND memo='쇼핑몰'").get(n).n, move = async (body: object) => { const r = await call("POST", "/cost/places/move", body); if (r.status === 200) c = r.body.cost; return r; };
  assert.equal(mall().items.length, 4); assert(mall().items.every((i: any) => i.auto && i.category === "소모품")); assert.equal(mall().ask, false);
  assert.equal((await move({ ids: [], kind: "keep" })).status, 400); assert.equal((await move({ ids: [of(11000).id], kind: "expense", category: "없는 항목" })).status, 409);
  assert.equal((await move({ ids: [of(11000).id, 999999], kind: "personal" })).status, 409); assert.deepEqual([home(11000), row(11000)], [0, { c: "소모품", s: "common" }], "하나라도 어긋나면 모두 그대로다");
  assert.equal((await move({ ids: [of(11000).id, of(12000).id], kind: "expense", category: "식자재", sector: "store" })).status, 200);
  assert.deepEqual([row(11000), row(12000), row(13000)], [{ c: "식자재", s: "store" }, { c: "식자재", s: "store" }, { c: "소모품", s: "common" }]); assert.deepEqual([of(11000).auto, of(13000).auto], [false, true]);
  const old = of(13000).id; await move({ ids: [old], kind: "personal" }); assert.deepEqual([row(13000), home(13000), of(13000).kind], [undefined, 1, "personal"]); assert.equal((await move({ ids: [old], kind: "keep" })).status, 409, "옛 화면에서 누르면 막힌다");
  await move({ ids: [of(13000).id], kind: "expense", category: "소모품", sector: "popup" }); assert.deepEqual([row(13000), home(13000)], [{ c: "소모품", s: "popup" }, 0]);
  await move({ ids: [of(14000).id], kind: "keep" }); assert.equal(of(14000).auto, false); assert.deepEqual(row(14000), { c: "소모품", s: "common" });
  await check("cost"); assert.equal(ledger().filter((e) => e.m === "쇼핑몰").length, 4, "다시 확인해도 두 번 들어가지 않는다"); assert.equal(rules("쇼핑몰").category, "소모품");
  assert(!c.places.some((p: any) => p.items.some((i: any) => i.id === c.recent.find((a: any) => a.source === "bank")?.id)), "통장 것은 섞이지 않는다");
  // 직원 발주 기록과 맞추기
  await import("../../server/staff-storage"); (await import("../../server/supply-workflow")).initSupplyWorkflow(db);
  const supply = (date: string, vendor: string, amount: number, body: string, status = "received") => { const id = Number(db.prepare("INSERT INTO supply_orders(order_date,vendor,body,amount,staff_id,staff_name,created_at,updated_at) VALUES(?,?,?,?,1,'직원이름',1,1)").run(date, vendor, body, amount).lastInsertRowid); db.prepare("INSERT INTO supply_order_meta(order_id,status,destination) VALUES(?,?,'매장')").run(id, status); };
  supply("2026-12-20", "쇼핑몰", 11000, "종이컵 2"); supply("2026-12-22", "다른곳", 12000, "다른 데서 산 것"); supply("2026-12-23", "", 13000, "취소한 것", "cancelled"); supply("2026-12-10", "쇼핑몰", 14000, "너무 먼 날");
  c = (await state()).cost; assert.deepEqual([of(11000).supply, of(12000).supply, of(13000).supply, of(14000).supply], [{ date: "2026-12-20", vendor: "쇼핑몰", body: "종이컵 2", destination: "매장" }, null, null, null]);
  supply("2026-12-21", "쇼핑몰", 14000, "휴지"); supply("2026-12-22", "쇼핑몰", 14000, "휴지 또"); c = (await state()).cost; assert.equal(of(14000).supply.body, "휴지 또", "더 가까운 날과 맞춘다");
  // 고르지 않은 쪽은 그대로 둔다
  { await move({ ids: [of(13000).id], kind: "expense", category: "식자재" }); assert.deepEqual(row(13000), { c: "식자재", s: "popup" }); await move({ ids: [of(13000).id], kind: "expense", sector: "store" }); assert.deepEqual([row(13000), of(13000).category, of(13000).sector], [{ c: "식자재", s: "store" }, "식자재", "store"]);
    assert.equal((await move({ ids: [of(13000).id], kind: "expense" })).status, 409); await move({ ids: [of(13000).id], kind: "personal" }); assert.equal((await move({ ids: [of(13000).id], kind: "expense", sector: "store" })).status, 409); await move({ ids: [of(13000).id], kind: "expense", category: "소모품", sector: "popup" });
    // 공통으로 잘못 옮겨진 매장 원부자재만 다시 추천하고, 옮기면 사라진다
    category("원부자재", "cogs"); await move({ ids: [of(14000).id], kind: "expense", category: "원부자재", sector: "common" }); assert.deepEqual(of(14000).suggest, { category: "원부자재", sector: "store" }); assert.equal(of(13000).suggest, null);
    await move({ ids: [of(14000).id], kind: "expense", sector: "store" }); assert.deepEqual([of(14000).suggest, row(14000)], [null, { c: "원부자재", s: "store" }]); db.prepare("DELETE FROM fixed_cost_items WHERE name='원부자재'").run(); }
  // 추천 분류: 합쳐 결제한 발주와 일부 취소까지 맞추고, 품목으로 고른다
  { const { suggestUse } = await import("../../server/supply-match"), cats = [{ name: "원부자재" }, { name: "식자재(매장)" }, { name: "소모품·비품" }], use = (body: string, category = "소모품·비품", sector = "popup", destination = "") => { const u = suggestUse({ date: "", vendor: "", body, destination }, { category, sector }, cats); return u && `${u.category}/${u.sector}`; };
    assert.equal(use("바질 20g\n리코타 치즈 \n딜 10g"), "식자재(매장)/store"); assert.equal(use("탄산수 190ml\n크린콜 1L\n키친타올"), "소모품·비품/store"); assert.equal(use("얼그레이 티백 (팝업 준비용)"), "소모품·비품/popup");
    assert.equal(use("빨대 1500ea", "원부자재", "store"), "원부자재/store"); assert.equal(use("바닐라시럽 1L", "수선비", "atelier"), "식자재(매장)/store"); assert.equal(use("알 수 없는 것"), null); assert.equal(use("생크림", "소모품·비품", "popup", "아뜰리에"), null); }
  rule("장터", "소모품"); const whole = card("2026-12-24", 47320, "장터");
  cards = [card("2026-12-26", 15830, "장터"), whole, card("2026-12-24", 13020, "장터", { type: "refund", approvalNo: whole.approvalNo }), card("2026-12-26", 6000, "장터")];
  supply("2026-12-26", "", 6840, "바질 40g"); supply("2026-12-26", "", 8990, "난백액 1L"); supply("2026-12-24", "", 34300, "휴지\n냅킨"); db.prepare("UPDATE expense_rules SET sector='popup' WHERE merchant_key='장터'").run(); c = await check("cost");
  { const shop = () => c.places.find((p: any) => p.name === "장터"), at2 = (n: number) => shop().items.find((i: any) => i.amount === n), back = c.asks.find((a: any) => a.refund && a.amount === 13020);
    assert.equal(at2(15830).supply.body, "바질 40g\n난백액 1L"); assert.deepEqual([at2(15830).suggest, at2(47320).suggest, at2(6000).suggest], [{ category: "식자재", sector: "store" }, { category: "소모품", sector: "store" }, null]);
    c = (await pick(back.id, { category: "소모품", sector: "popup", seen: 13020 }, "card")).body.cost; assert.deepEqual(at2(-13020).suggest, { category: "소모품", sector: "store" }, "일부 취소는 원래 결제를 따라간다");
    const all = [15830, 47320, -13020].map((n) => ({ id: at2(n).id, ...at2(n).suggest })), sumBefore = db.prepare("SELECT SUM(amount) n FROM expenses").get().n;
    assert.equal((await call("POST", "/cost/places/follow", { items: [...all, { id: 999999, category: "소모품", sector: "store" }] })).status, 409); c = (await state()).cost; assert.equal(at2(15830).category, "소모품", "하나라도 어긋나면 모두 그대로다");
    const f = await call("POST", "/cost/places/follow", { items: all }); assert.equal(f.status, 200, f.body.message); c = f.body.cost;
    assert.deepEqual([15830, 47320, -13020].map((n) => [at2(n).category, at2(n).sector, at2(n).auto, at2(n).suggest]), [["식자재", "store", false, null], ["소모품", "store", false, null], ["소모품", "store", false, null]]); assert.equal(db.prepare("SELECT SUM(amount) n FROM expenses").get().n, sumBefore); }
  // 매번 묻기
  assert.equal((await call("POST", "/cost/places/ask", { id: of(11000).id, on: true })).status, 200); cards = [card("2026-12-26", 15000, "쇼핑몰")]; c = await check("cost"); assert.equal(mall().ask, true);
  assert.match(c.asks.find((a: any) => a.name === "쇼핑몰").reason, /매번/); assert.equal(row(15000), undefined);
  await call("POST", "/cost/places/ask", { id: of(11000).id, on: false }); c = await check("cost"); assert.deepEqual(row(15000), { c: "소모품", s: "common" });
  // 달러 결제를 카드사가 원화라고 알려 줘도 그대로 믿지 않는다
  rule("openai *chatgpt subscr san francisco usa", "소모품"); cards = [card("2026-12-21", 204, "OPENAI *CHATGPT SUBSCR SAN FRANCISCO USA"), card("2026-12-21", 78100, "Adobe Adobe")]; c = await check("cost");
  const gpt = c.asks.find((a: any) => a.name.startsWith("OPENAI")); assert.equal(gpt.foreign, "외화"); assert.equal(c.asks.find((a: any) => a.name === "Adobe Adobe").foreign, "");
  assert.equal((await pick(gpt.id, { seen: 204 }, "card")).status, 409); assert.equal((await pick(gpt.id, { seen: 204, amount: 290000 }, "card")).status, 200); assert.equal(ledger().at(-1)!.a, 290000);
}
// 한쪽을 못 읽어도 다른 쪽은 넣고, 실패는 알린다
cardError = "카드 끊김"; bank("2026-12-26", 52000, "우유상회"); c = await check("cost"); assert.equal(c.lastStatus, "fail"); assert.match(c.lastMessage, /카드 끊김/); assert(ledger().some((e) => e.a === 52000)); cardError = "";
cardCount = 0; c = await check("cost"); assert.match(c.lastMessage, /등록된 카드가 없습니다/); cardCount = 1;

// 토탈 대시보드에 한 번만 나온다
// ── 비용 읽기 열쇠: 대표만 만들고, 읽기만 되고, 끊기면 막힌다
{ const root = `http://127.0.0.1:${(server.address() as any).port}`, admin = async (method: string) => { const r = await fetch(root + "/api/admin/cost-reader", { method }); return { status: r.status, body: await r.json() as any }; };
  const read = async (key: string, q = "", method = "GET") => { const r = await fetch(root + "/api/read/costs" + q, { method, headers: { Authorization: "Bearer " + key } }); return { status: r.status, text: await r.text() }; };
  session.adminRole = "manager"; for (const m of ["GET", "POST", "DELETE"]) assert.equal((await admin(m)).status, 403); session.adminRole = "owner";
  assert.equal((await read("knitread_" + "0".repeat(64))).status, 401);
  const made = await admin("POST"), key = made.body.key; assert.match(key, /^knitread_[0-9a-f]{64}$/); assert(!("key" in (await admin("GET")).body));
  assert(!JSON.stringify(db.prepare("SELECT hex(hash) h FROM cost_reader").all()).toLowerCase().includes(key.slice(9)));
  db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES('2026-12-05','급여',777001,'홍길동','common',0),('2026-12-05','소모품',777002,'손으로 적음','store',0)").run();
  const before = db.prepare("SELECT (SELECT COUNT(*) FROM expenses) e,(SELECT COUNT(*) FROM cost_actions) a,(SELECT group_concat(state) FROM card_lines) c").get();
  const ok = await read(key, "?from=2026-12-01&to=2026-12-31"); assert.equal(ok.status, 200); const out = JSON.parse(ok.text);
  assert(out.card.length > 0 && out.expenses.length > 0); assert(!ok.text.includes("홍길동")); assert(ok.text.includes("손으로 적음")); assert(out.expenses.every((e: any) => e.source !== "bank" || e.memo === ""));
  for (const c of out.card) assert.deepEqual(Object.keys(c).sort(), ["amount", "at", "by", "category", "currency", "name", "sector", "state", "supply", "type"]);
  assert(!ok.text.includes("직원이름")); assert(out.supplies.some((x: any) => x.matched) && out.supplies.some((x: any) => !x.matched)); for (const x of out.supplies) assert.deepEqual(Object.keys(x).sort(), ["amount", "body", "date", "destination", "matched", "status", "vendor"]);
  assert(out.asks.every((a: any) => !("tail" in a)));
  assert.deepEqual(db.prepare("SELECT (SELECT COUNT(*) FROM expenses) e,(SELECT COUNT(*) FROM cost_actions) a,(SELECT group_concat(state) FROM card_lines) c").get(), before);
  assert.equal((await read(key, "?from=2026-01-01&to=2026-12-31")).status, 400); assert.equal((await read(key, "?from=x")).status, 400); for (const m of ["POST", "PUT", "DELETE"]) assert.equal((await read(key, "", m)).status, 404);
  // 도매 읽기: 상호만 보내고, 취소와 매장 주문을 가리고, 미수금은 거래처 원장과 같다
  { const wholesale = async (k: string, q: string, method = "GET") => { const r = await fetch(root + "/api/read/wholesale" + q, { method, headers: { Authorization: "Bearer " + k } }); return { status: r.status, text: await r.text() }; };
    const shop = (name: string, store = 0) => Number(db.prepare("INSERT INTO customers(email,password,role,business_name,manager_name,phone,biz_reg_no,tax_email,default_address,is_store,created_at) VALUES(?,'pw비밀','customer',?,'담당홍길동','010-9999-8888','123-45-67890','tax@x.kr','서울 비밀주소',?,1)").run(name + "@x.kr", name, store).lastInsertRowid);
    const a = shop("가나다카페"), own = shop("니트매장", 1), items = JSON.stringify([{ productId: null, name: "코튼 1kg", category: "blend", unitPrice: 20000, qty: 5, amount: 100000 }]);
    const order = (no: string, c: number, date: string, status = "done", store = -1) => db.prepare("INSERT INTO orders(order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,note,admin_memo,status,ecount_date,is_store_order,created_at) VALUES(?,?,'{\"phone\":\"010-9999-8888\"}',?,100000,10000,110000,'문 앞 비밀번호','비밀메모',?,?,?,1)").run(no, c, items, status, date, store);
    order("R1", a, "2026-11-30"); order("R2", a, "2026-12-10"); order("R3", a, "2026-12-11", "cancelled"); order("R4", own, "2026-12-12"); db.prepare("INSERT INTO payments(customer_id,amount,paid_at,memo,created_at) VALUES(?,50000,'2026-12-20','입금메모비밀',1)").run(a);
    const sup = Number(db.prepare("INSERT INTO suppliers(name,contact,phone,created_at) VALUES('원두공장','공장담당비밀','010-9999-8888',1)").run().lastInsertRowid);
    db.prepare("INSERT INTO purchases(supplier_id,purchase_no,purchase_date,items,total_amount,memo,segment,customer_id,created_at) VALUES(?,'P1','2026-12-10',?,60000,'발주메모비밀','wholesale',?,1)").run(sup, items, a);
    for (const [d, n] of [["2026-11-30", 7000], ["2026-12-21", 9000]]) db.prepare("INSERT INTO supplier_payments(supplier_id,amount,paid_at,memo,created_at) VALUES(?,?,?,'지급메모비밀',1)").run(sup, n, d);
    const r = await wholesale(key, "?from=2026-12-01&to=2026-12-31"); assert.equal(r.status, 200); const w = JSON.parse(r.text);
    for (const hidden of ["비밀", "홍길동", "010-9999", "123-45", "@x.kr"]) assert(!r.text.includes(hidden), hidden);
    assert.deepEqual(w.orders.map((o: any) => [o.date, o.status, o.store, o.supply, o.items[0].qty]), [["2026-12-10", "done", false, 100000, 5], ["2026-12-11", "cancelled", false, 100000, 5], ["2026-12-12", "done", true, 100000, 5]]);
    const mine = w.customers.find((c: any) => c.id === a), book = (await storage.getCustomerBalances()).find((c: any) => c.customerId === a)!;
    assert.deepEqual([mine.name, mine.balance, mine.firstOrder, mine.lastOrder, mine.orders], ["가나다카페", 170000, "2026-11-30", "2026-12-10", 2]); assert.equal(mine.balance, book.balance); assert.equal(w.customers.find((c: any) => c.id === own).balance, 0);
    assert.deepEqual([w.purchases.length, w.purchases[0].amount, w.purchases[0].supplier, w.purchases[0].customerId], [1, 60000, "원두공장", a]);
    assert.deepEqual(w.payments, [{ date: "2026-12-20", customerId: a, amount: 50000, method: "transfer" }]); assert.deepEqual(w.supplierPayments, [{ date: "2026-12-21", supplierId: sup, amount: 9000, method: "transfer" }]);
    const maker = w.suppliers.find((x: any) => x.id === sup); assert.deepEqual([maker.name, maker.ordered, maker.paid], ["원두공장", 66000, 16000]); assert.equal(maker.ordered - maker.paid, (await storage.getSupplierBalances()).find((x: any) => x.supplierId === sup)!.balance);
    assert.equal((await wholesale("knitread_" + "0".repeat(64), "")).status, 401); assert.equal((await wholesale(key, "?from=2024-01-01&to=2026-12-31")).status, 400); for (const m of ["POST", "PUT", "DELETE"]) assert.equal((await wholesale(key, "", m)).status, 404);
    db.prepare("DELETE FROM orders WHERE order_no IN ('R1','R2','R3','R4')").run(); db.prepare("DELETE FROM payments WHERE customer_id=?").run(a); db.prepare("DELETE FROM purchases WHERE purchase_no='P1'").run(); db.prepare("DELETE FROM supplier_payments WHERE supplier_id=?").run(sup); db.prepare("DELETE FROM suppliers WHERE id=?").run(sup); db.prepare("DELETE FROM customers WHERE id IN (?,?)").run(a, own); }
  session.adminRole = "none"; assert.equal((await fetch(root + "/api/admin/auto-ledger", { headers: { Authorization: "Bearer " + key } })).status, 403); session.adminRole = "owner";
  const next = (await admin("POST")).body.key; assert.equal((await read(key)).status, 401); assert.equal((await read(next)).status, 200); assert((await admin("GET")).body.lastReadAt);
  db.prepare("UPDATE cost_reader SET expires_at=1").run(); assert.equal((await read(next)).status, 401); assert.equal((await admin("GET")).body.expiresAt, null);
  const last = (await admin("POST")).body.key; await admin("DELETE"); assert.equal((await read(last)).status, 401); }
const { registerOwnerOverview } = await import("../../server/owner-overview"), { registerWorkspaceFeatures } = await import("../../server/workspace-features");
await import("../../server/staff-storage"); (await import("../../server/supply-workflow")).initSupplyWorkflow(db); (await import("../../server/schedule-approval")).initScheduleApproval(db);
registerWorkspaceFeatures(express(), db, { admin: owner, owner, staff: owner }, storage); registerOwnerOverview(express(), db, owner, storage);
const o = await readOwnerOverview(db, storage, clock), keys = o.tasks!.map((t: any) => t.key);
for (const k of ["cost-failed", "cost-ask"]) { assert(keys.includes(k), k); assert.equal(overviewParts.filter((p) => p.tasks.includes(k)).length, 1); }
assert(o.autoChannels.includes("store")); assert(!JSON.stringify(logs).includes("undefined"));

assert.equal((await call("POST", "/manage/card", {})).body.url, "https://www.barobill.co.kr/card"); assert.equal((await call("POST", "/manage/other", {}).catch(() => ({ status: 404 }))).status, 404);
{ const x = await call("POST", "/manage/bank", {}); assert.equal(x.status, 409); assert(!x.body.message.includes("secret")); }
await call("PUT", "/cost", { enabled: false, from: "2026-12-15", sources: ["bank"] }); bank("2026-12-26", 53000, "우유상회"); await check("cost"); assert(!ledger().some((e) => e.a === 53000), "끄면 넣지 않는다");
session.adminRole = "manager"; for (const [m, p] of [["GET", ""], ["POST", "/cost/check"], ["PUT", "/cost"], ["POST", "/manage/card"], ["POST", "/cost/places/move"], ["POST", "/cost/places/ask"], ["POST", "/cost/places/follow"], ["POST", `/cost/bank/${kim}`]]) assert.equal((await call(m, p, m === "GET" ? undefined : {})).status, 403);
server.close();
console.log("PASS auto ledger: toss totals, card parsing, store days, cost rules, duplicates, refunds, undo, failures, permissions");
process.exit(0);
