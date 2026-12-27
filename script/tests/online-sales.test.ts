import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-online-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
const { createCafe24Client } = await import("../../server/cafe24-client");
const { normalizeSmartstoreOrder } = await import("../../server/smartstore-client");
const { sumCafe24, sumSmartstore } = await import("../../shared/sales-channels");
const { sqlite: db, storage } = await import("../../server/storage") as any;
const { registerAutomationRoutes, runJob } = await import("../../server/automation");
const { registerOnlineSales, onlineSalesSummary, onlineSettings, ONLINE_JOB } = await import("../../server/online-sales");

// 네이버: 취소를 뺀 남은 금액 + 묶음마다 한 번의 배송비. 착불과 모두 취소된 묶음의 배송비는 빼고, 무료배송은 0
let no = 10000000;
const naver = (orderId: string, pkg: string, amount: number, remain: number, fee: number, extra: object = {}) => normalizeSmartstoreOrder({ order: { orderId }, productOrder: {
  productOrderId: String(++no), packageNumber: pkg, initialPaymentAmount: amount, remainPaymentAmount: remain, deliveryFeeAmount: fee, productOrderStatus: "PAYED", ...extra } });
assert.deepEqual(sumSmartstore([naver("1", "p1", 10000, 10000, 3000), naver("1", "p1", 5000, 5000, 3000), naver("1", "p2", 7000, 7000, 4000, { deliveryDiscountAmount: 2000, sectionDeliveryFee: 500 })]), { count: 1, amount: 27500 });
assert.deepEqual(sumSmartstore([naver("2", "p3", 20000, 12000, 3000), naver("3", "p4", 9000, 0, 3000, { productOrderStatus: "CANCELED" }), naver("4", "p5", 8000, 8000, 3000, { shippingFeeType: "착불" })]), { count: 2, amount: 23000 });
assert.equal(sumSmartstore([naver("5", "p6", 9000, 0, 3000, { productOrderStatus: "RETURNED" })]).amount, 0);

// 카페24: 결제일로 조회하고, 부분 취소는 현재 금액, 스마트스토어 주문은 빼고, 구매자 정보는 요청하지 않는다
const c24 = (id: string, paidAt: string, first: number, current: number, extra: object = {}) => ({ order_id: id, order_date: paidAt, payment_date: paidAt, currency: "KRW", paid: "T", canceled: "F", payment_amount: `${first}.00`,
  actual_order_amount: { payment_amount: `${current}.00`, credits_spent_amount: "0.00" }, order_place_id: "cafe24", items: [{ order_item_code: id + "-1", order_status: "N40" }], ...extra });
let clock = Date.parse("2026-12-26T21:10:00Z"); // 한국 시간 12월 27일 06:10
let shop: any[] = [], store: Record<string, any[]> = {}, broken = "", asked: URL[] = [];
const cafe24 = createCafe24Client(db, { mallId: "testmall", clientId: "client", clientSecret: "secret", redirectUri: "https://example.test/cb", encryptionKey: Buffer.alloc(32, 7), shopNo: 1, version: "2026-12-01" } as any, (async (input: any) => {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/token")) return Response.json({ access_token: "a", refresh_token: "r", expires_at: "2027-12-01T00:00:00Z", refresh_token_expires_at: "2027-12-01T00:00:00Z", mall_id: "testmall", client_id: "client", scopes: ["mall.read_order"], user_id: "u", issued_at: "2026-12-01T00:00:00Z", shop_no: "1" });
  asked.push(url);
  if (broken === "cafe24") return Response.json({}, { status: 500 });
  const at = Number(url.searchParams.get("offset")), size = Number(url.searchParams.get("limit"));
  return Response.json({ orders: shop.slice(at, at + size) });
}) as any, () => clock);
await cafe24.exchange("code");
shop = Array.from({ length: 130 }, (_, i) => c24("n" + i, "2026-12-25T12:00:00+09:00", 1000, 1000));
assert.equal(sumCafe24(await cafe24.paidOrders("2026-12-25", "2026-12-25")).amount, 130000, "여러 장을 모두 읽는다");
assert.equal(asked[0].searchParams.get("date_type"), "pay_date"); assert.equal(asked[0].searchParams.get("embed"), "items");
shop = [c24("a", "2026-12-25T23:59:00+09:00", 30000, 18000, { canceled: "M" }), c24("b", "2026-12-26T00:01:00+09:00", 20000, 20000), c24("c", "2026-12-26T10:00:00+09:00", 9000, 9000, { order_place_id: "shopn" }),
  c24("d", "2026-12-26T10:00:00+09:00", 9000, 0, { canceled: "T" }), c24("e", "2026-12-26T10:00:00+09:00", 9000, 9000, { paid: "F" }), c24("f", "2026-12-26T10:00:00+09:00", 7000, 7000, { market_order_no: "dup" }),
  c24("g", "2026-12-26T10:00:00+09:00", 6000, 2500, { items: [{ order_item_code: "g-1", order_status: "R40" }] })];

store = { "2026-12-25": [naver("n1", "q1", 10000, 10000, 3000)], "2026-12-26": [naver("dup", "q2", 7000, 7000, 0)] };
const smartstore = { status: () => ({ state: "connected", message: "" }) as any, list: async ({ date, page }: any) => {
  if (broken === "smartstore") throw new Error("네이버 조회 실패");
  return { orders: (store[date] ?? []).slice(page - 1, page), hasMore: (store[date] ?? []).length > page };
} };
const app = express(); app.use(express.json());
const session = { userId: 1, role: "admin", adminRole: "owner" }; app.use((req: any, _res, next) => { req.session = session; next(); });
const logs: string[] = [];
registerAutomationRoutes(app);
const owner: any = (req: any, res: any, next: any) => req.session.adminRole === "owner" ? next() : res.status(403).json({});
registerOnlineSales(app, db, owner, { cafe24, smartstore }, () => runJob(ONLINE_JOB, "manual"), async (_r, _a, _i, summary) => { logs.push(summary); }, () => clock);
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const call = async (method: string, path: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/admin/online-sales${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const check = async () => { await call("POST", "/check"); for (let i = 0; i < 400; i++) { const s = (await call("GET", "")).body; if (!s.running) return s; await new Promise((r) => setTimeout(r, 10)); } throw Error("끝나지 않음"); };
const ledger = () => db.prepare("SELECT sale_date AS date,amount FROM store_sales WHERE sector='online' ORDER BY sale_date,id").all();
const dayOf = (s: any, date: string) => s.days.find((d: any) => d.date === date);

// 꺼져 있으면 비교만 하고 장부는 그대로다. 오늘 매출은 읽지 않는다
let s = await check();
assert.equal(s.checkError, ""); assert.deepEqual(ledger(), []); assert.equal(s.days.length, 90); assert.equal(s.days[0].date, "2026-12-26");
assert.deepEqual(dayOf(s, "2026-12-25").amounts, { cafe24: 18000, smartstore: 13000 });
assert.deepEqual(dayOf(s, "2026-12-26").amounts, { cafe24: 20000, smartstore: 7000 }, "겹친 주문은 한 번만");
assert(!JSON.stringify(db.prepare("SELECT * FROM online_sales_days").all()).includes("dup"), "주문번호를 남기지 않는다");
assert.equal(onlineSalesSummary(db, "2026-12-27"), null);

// 켜면 직접 적은 날은 그대로, 나머지만 넣는다. 두 번 돌려도 늘지 않는다
await storage.upsertStoreSale({ saleDate: "2026-12-26", amount: 50000, memo: "쿠팡 포함", sector: "online" });
await storage.upsertStoreSale({ saleDate: "2026-12-25", amount: 777, memo: "", sector: "store" });
for (const bad of [{ enabled: true, from: "", channels: ["cafe24"] }, { enabled: true, from: "2026-02-30", channels: ["cafe24"] }, { enabled: true, from: "2026-12-20", channels: [] }, { enabled: true, from: "2026-01-01", channels: ["cafe24"] }])
  assert.equal((await call("PUT", "/settings", bad)).status, 400);
const on = { enabled: true, from: "2026-12-20", channels: ["cafe24", "smartstore"] };
assert.equal((await call("PUT", "/settings", on)).status, 200); assert.equal(ledger().length, 1, "켜는 것만으로는 넣지 않는다");
s = await check(); assert.equal(s.lastStatus, "ok", s.lastMessage);
assert.deepEqual(ledger(), [{ date: "2026-12-25", amount: 31000 }, { date: "2026-12-26", amount: 50000 }]);
assert.equal(dayOf(s, "2026-12-25").state, "auto"); assert.equal(dayOf(s, "2026-12-26").state, "hand"); assert.equal(dayOf(s, "2026-12-24").state, "none"); assert.equal(dayOf(s, "2026-12-19").state, "before");
await check(); assert.equal(ledger().length, 2);
assert.deepEqual(onlineSalesSummary(db, "2026-12-27"), { channels: ["cafe24", "smartstore"], failed: false, differs: 1, until: "2026-12-26" });
assert.equal((await storage.getFinancialStatement("2026-12-25", "2026-12-25")).lines.find((l: any) => l.sector === "online").revenue, Math.round(31000 / 1.1), "재무제표에 부가세를 뺀 매출로 들어간다");

// 나중에 생긴 환불은 판 날에서 빠진다. 판매처를 하나라도 못 읽으면 장부를 건드리지 않는다
store["2026-12-25"] = [naver("n1", "q1", 10000, 0, 3000, { productOrderStatus: "RETURNED" })];
for (broken of ["cafe24", "smartstore"]) { s = await check(); assert.equal(s.lastStatus, "fail"); assert.equal(ledger()[0].amount, 31000); assert.equal(onlineSalesSummary(db, "2026-12-27")!.failed, true); }
broken = ""; s = await check(); assert.equal(ledger()[0].amount, 18000);

// 통장 정산에 연결된 매출은 바꾸지 않고 알린다
const id = db.prepare("SELECT id FROM store_sales WHERE sale_date='2026-12-25' AND sector='online'").get().id;
db.exec("CREATE TABLE IF NOT EXISTS bank_online_settlements(bank_id INTEGER PRIMARY KEY,channel TEXT NOT NULL,fees INTEGER NOT NULL,sales TEXT NOT NULL,actor INTEGER NOT NULL,updated_at INTEGER NOT NULL)");
db.prepare("INSERT INTO bank_online_settlements VALUES(1,'x',0,?,1,1)").run(JSON.stringify([id]));
store["2026-12-25"] = []; shop[0] = c24("a", "2026-12-25T23:59:00+09:00", 30000, 10000, { canceled: "M" });
s = await check(); assert.equal(dayOf(s, "2026-12-25").state, "linked"); assert.equal(dayOf(s, "2026-12-25").differs, true); assert.equal(ledger()[0].amount, 18000);
assert.equal((await call("POST", "/2026-12-25/apply", { total: 10000, ledger: 18000 })).status, 409);
db.exec("DELETE FROM bank_online_settlements"); await check(); assert.equal(ledger()[0].amount, 10000);

// 직접 고치거나 지운 날은 되살리지 않는다. 대표가 누를 때만 바꾼다
await storage.upsertStoreSale({ saleDate: "2026-12-25", amount: 10000, memo: "확인함", sector: "online" });
s = await check(); assert.equal(dayOf(s, "2026-12-25").state, "hand"); assert.equal(dayOf(s, "2026-12-25").differs, false);
await storage.deleteStoreSale(id); s = await check(); assert.equal(dayOf(s, "2026-12-25").state, "removed"); assert.equal(ledger().length, 1);
assert.equal((await call("POST", "/2026-12-26/apply", { total: 27000, ledger: 1 })).status, 409, "본 금액과 다르면 멈춘다");
assert.equal((await call("POST", "/2026-12-26/keep", { total: 1, ledger: 50000 })).status, 409);
s = (await call("POST", "/2026-12-26/keep", { total: 27000, ledger: 50000 })).body; assert.equal(dayOf(s, "2026-12-26").differs, false); assert.equal(ledger()[0].amount, 50000);
s = (await call("POST", "/2026-12-26/apply", { total: 27000, ledger: 50000 })).body; assert.equal(dayOf(s, "2026-12-26").state, "auto"); assert.equal(ledger()[0].amount, 27000);
assert(logs.some((l) => l.includes("50,000원") && l.includes("쿠팡 포함")), "바꾸기 전 금액을 기록에 남긴다");
assert.equal((await call("POST", "/2026-12-10/apply", { total: 0, ledger: null })).status, 409);

// 여러 날 멈췄다가 다시 돌면 빠진 날까지 채운다
clock += 40 * 86400000; shop.push(c24("h", "2026-12-28T10:00:00+09:00", 4000, 4000)); await check(); assert(ledger().some((r: any) => r.date === "2026-12-28" && r.amount === 4000));
// 판매처를 빼도 이미 넣은 매출은 줄지 않고, 다시 더하면 읽어 둔 금액을 버리고 새로 센다
clock = Date.parse("2026-12-26T21:10:00Z"); const was = ledger().find((r: any) => r.date === "2026-12-26").amount;
shop.push(c24("k", "2026-12-24T10:00:00+09:00", 9000, 9000, { order_place_id: "shopn" })); store["2026-12-24"] = [naver("n9", "q9", 9000, 9000, 0)];
await call("PUT", "/settings", { ...on, channels: ["cafe24"] }); s = await check();
assert.equal(dayOf(s, "2026-12-26").state, "older"); assert.equal(dayOf(s, "2026-12-26").differs, false); assert.equal(ledger().find((r: any) => r.date === "2026-12-26").amount, was);
assert.equal(ledger().find((r: any) => r.date === "2026-12-24").amount, 9000, "온라인몰만 고르면 함께 모인 주문도 센다");
await call("PUT", "/settings", on); assert.equal(dayOf((await call("GET", "")).body, "2026-12-24").total, null); broken = "cafe24"; s = await check(); assert.equal(dayOf(s, "2026-12-24").total, null, "반쪽 금액을 합계로 보이지 않는다");
broken = ""; s = await check(); assert.equal(dayOf(s, "2026-12-24").total, 9000, "두 판매처에서 한 번만"); assert.equal(dayOf(s, "2026-12-24").differs, false);

// 금액을 알 수 없는 주문은 그날만 비우고, 직접 적으면 알림이 멈춘다
const odd = { ...c24("m", "2026-12-23T10:00:00+09:00", 30000, 1), actual_order_amount: { payment_amount: "-3000.00" }, canceled: "M" }; shop.push(odd, c24("m2", "2026-12-22T10:00:00+09:00", 6000, 6000));
s = await check(); assert.equal(s.lastStatus, "fail"); assert.match(s.lastMessage, /2026-12-23/); assert.equal(dayOf(s, "2026-12-23").ledger, null); assert.equal(dayOf(s, "2026-12-22").ledger, 6000, "다른 날은 반영한다");
await storage.upsertStoreSale({ saleDate: "2026-12-23", amount: 27000, memo: "", sector: "online" }); s = await check(); assert.equal(s.lastStatus, "ok", s.lastMessage); assert.equal(dayOf(s, "2026-12-23").state, "hand"); assert.equal(dayOf(s, "2026-12-23").differs, false);

// 꺼 둔 채 확인만 했던 날도 30일이 지난 뒤 켜면 빠지지 않는다
await call("PUT", "/settings", { ...on, enabled: false }); shop.push(c24("p", "2026-12-21T10:00:00+09:00", 8000, 8000)); await check(); assert(!ledger().some((r: any) => r.date === "2026-12-21"));
clock += 45 * 86400000; await call("PUT", "/settings", on); await check(); assert.equal(ledger().find((r: any) => r.date === "2026-12-21").amount, 8000);

// 끄면 넣은 매출은 남고 더 넣지 않는다. 금액을 모르는 주문은 0원으로 넣지 않는다
await call("PUT", "/settings", { ...on, enabled: false }); shop.push(c24("i", "2027-01-20T10:00:00+09:00", 5000, 5000)); const kept = ledger().length; await check(); assert.equal(ledger().length, kept);
shop.push({ ...c24("j", "2027-01-20T10:00:00+09:00", 1, 1), payment_amount: null, actual_order_amount: null }); s = await check(); assert.equal(dayOf(s, "2027-01-20").total, null);
assert.equal(onlineSettings(db).enabled, false);
session.adminRole = "manager"; for (const [m, p] of [["GET", ""], ["POST", "/check"], ["PUT", "/settings"], ["POST", "/2026-12-26/apply"]]) assert.equal((await call(m, p, m === "GET" ? undefined : {})).status, 403);
server.close();
console.log("PASS: 배송비·취소 계산, 중복 주문, 비교만 하기, 직접 적은 날 보호, 환불, 판매처 실패, 통장 정산 보호, 밀린 날 채우기, 판매처 구성 변경, 금액을 모르는 주문, 대표 권한");
