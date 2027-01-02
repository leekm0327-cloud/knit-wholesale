// 가상 주문만 담은 통합 주문 화면. 시험과 미리보기가 함께 쓴다. 판매처에 접속하지 않는다.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-order-hub-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
const { sqlite } = await import("../../server/storage") as any;
const { registerRoasteryShipping } = await import("../../server/roastery-shipping");
const { initOnlineSales } = await import("../../server/online-sales");
const { cafe24Items, smartstoreItems } = await import("../../server/online-inbox");
const { registerOrderHub, coupangChecked } = await import("../../server/order-hub");

export const now = () => Date.parse("2027-01-12T09:20:00+09:00");
const at = (v: string) => Date.parse(v + ":00+09:00"), iso = (v: string) => new Date(at(v)).toISOString();
export const naver = (id: string, name: string, quantity: number, amount: number, o: object = {}) => ({ id, orderId: "O" + id, packageId: "P" + id, orderedAt: iso("2027-01-11T10:00"), paidAt: iso("2027-01-11T10:00"), buyerName: "비밀구매자", name, option: "", quantity, remainingQuantity: quantity,
  amount, remainingAmount: amount, status: "PAYED", placeStatus: "OK", shippingDueDate: iso("2027-01-12T23:59"), claimStatus: "", shippingFee: 0, ...o });
export const mall = (id: string, amount: string, items: [string, number, string][]) => ({ id, orderedAt: iso("2027-01-11T09:00"), paidAt: iso("2027-01-11T09:00"), currency: "KRW", amount, currentAmount: amount, paid: "T", cancelled: "F", buyerName: "비밀구매자", place: "", marketOrderNo: "", otherPaid: 0,
  items: items.map(([name, quantity, status], i) => ({ code: id + i, name, option: "", quantity, status, statusText: "", shippingCode: "S" + i })) });
export const raw: any = {
  smartstore: [naver("2027011101", "코튼 블렌드 200g", 2, 32000, { placeStatus: "NOT_YET", shippingDueDate: iso("2027-01-12T14:00") }), naver("2027011002", "실크 블렌드 드립백 10개입", 1, 17000, { shippingDueDate: iso("2027-01-11T23:59") }),
    naver("2027011003", "테니타 솜 30g", 2, 44000, { orderId: "O2027011002" }), naver("2027010904", "코튼 블렌드 200g", 1, 16000, { claimStatus: "CANCEL_REQUEST" }), naver("2027010805", "테니타 모시 30g", 1, 22000, { status: "PURCHASE_DECIDED", paidAt: iso("2027-01-04T11:00") })],
  cafe24: [mall("20270111-0000012", "22500", [["디카페인 블렌드 200g", 1, "N10"]]), mall("20270110-0000008", "37000", [["코튼 블렌드 500g", 1, "N20"]]), mall("20270105-0000003", "24500", [["테니타 비단 30g", 1, "N40"]])],
};
const coupangItem = (id: string, name: string, qty: number, state: string) => ({ id, state, title: `${name} · ${qty}개`, lines: [{ name, qty }], at: iso("2027-01-12T06:30"), due: iso("2027-01-12T15:00"), href: "https://wing.coupang.com" });
export const inbox: any = { raw, refresh: () => null, view: () => {
  const s = smartstoreItems(raw.smartstore), c = cafe24Items(raw.cafe24), base = { state: "ok", message: "", readAt: now() };
  return { running: false, now: now(), notice: "", sources: [{ ...base, key: "a", channel: "smartstore", kind: "order", items: s.order }, { ...base, key: "b", channel: "smartstore", kind: "claim", items: s.claim },
    { ...base, key: "c", channel: "smartstore", kind: "question", items: [{ id: "q1", state: "상품 문의", title: "드리퍼용으로 분쇄해 주실 수 있나요?", at: iso("2027-01-12T08:20"), due: iso("2027-01-13T08:20"), href: "https://sell.smartstore.naver.com" }] },
    { ...base, key: "d", channel: "cafe24", kind: "order", items: c.order }, { ...base, key: "e", channel: "cafe24", kind: "claim", items: c.claim },
    { ...base, key: "f", channel: "coupang", kind: "order", items: [coupangItem("77001", "코튼 블렌드 드립백 10개입", 3, "발주 확인 전"), coupangItem("77002", "실크 블렌드 드립백 10개입", 1, "발송 대기")] }] };
} };

const auth: any = (role: string) => (req: any, res: any, next: any) => req.session.role !== "admin" || (role === "owner" && req.session.adminRole !== "owner") ? res.status(403).json({ message: "권한이 없습니다." }) : next();
export const app = express(); app.use(express.json());
app.use((req: any, _res, next) => { const u = req.get("x-test-user") ?? process.env.PREVIEW_USER ?? "1"; req.session = { userId: Number(u), role: u === "9" ? "customer" : "admin", adminRole: u === "1" ? "owner" : "manager" }; next(); });
registerRoasteryShipping(app, sqlite, auth("admin"), auth("owner")); initOnlineSales(sqlite);
sqlite.prepare("INSERT OR REPLACE INTO customers(id,email,password,role,admin_role,business_name,manager_name,phone,created_at) VALUES(2,'m@example.test','x','admin','manager','니트커피 · 예시 매니저','예시 매니저','010',0)").run();
const tea = { name: "테니타 솜 200g", category: "tea_200" }, bean = { name: "코튼 블렌드 1kg", category: "blend" };
const add = sqlite.prepare("INSERT INTO orders(id,order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,discount_amount,status,desired_date,is_store_order,is_sample,created_at) VALUES(?,?,50,?,?,?,?,?,?,?,?,?,?,?)");
const order = (id: number, no: string, items: object[], supply: number, o: { discount?: number; status?: string; desired?: string; store?: number; sample?: number; at: string; who?: string }) =>
  add.run(id, no, JSON.stringify({ businessName: o.who ?? "예시 카페 하나", managerName: "담당자 가", phone: "01000000001", defaultAddress: "(01234) 서울시 예시구 예시로 1" }), JSON.stringify(items), supply, supply / 10, supply * 1.1, o.discount ?? 0, o.status ?? "pending", o.desired ?? "", o.store ?? 0, o.sample ?? 0, at(o.at));
order(1, "W-0112-01", [{ ...bean, qty: 10, unitPrice: 30000, amount: 300000 }], 300000, { at: "2027-01-12T08:31", desired: "2027-01-14" });
order(2, "W-0111-02", [{ ...bean, qty: 5, unitPrice: 30000, amount: 150000 }], 150000, { at: "2027-01-11T15:20", desired: "2027-01-11", who: "예시 베이커리" });
order(3, "W-0108-03", [{ ...tea, qty: 2, unitPrice: 52000, amount: 104000 }, { ...bean, qty: 5, unitPrice: 30000, amount: 150000 }], 228600, { discount: 25400, status: "done", at: "2027-01-08T10:00" });
order(4, "W-0109-04", [{ ...tea, qty: 1, unitPrice: 52000, amount: 52000 }], 52000, { status: "done", at: "2027-01-09T10:00", who: "예시 서점" });
order(5, "W-0105-05", [{ ...bean, qty: 3, unitPrice: 21100, amount: 63300 }], 63300, { status: "done", store: 1, at: "2027-01-05T10:00", who: "매장" });
order(6, "W-0106-06", [{ ...bean, qty: 1, unitPrice: 0, amount: 0 }], 0, { status: "done", sample: 1, at: "2027-01-06T10:00" });
order(7, "W-1220-07", [{ ...bean, qty: 20, unitPrice: 30000, amount: 600000 }, { ...tea, qty: 1, unitPrice: 52000, amount: 52000 }], 652000, { status: "done", at: "2026-12-20T10:00" });
order(8, "W-0110-08", [{ ...bean, qty: 1, unitPrice: 30000, amount: 30000 }], 30000, { status: "cancelled", at: "2027-01-10T10:00" });
sqlite.prepare("INSERT INTO roastery_assignments(order_id,roastery_id) VALUES(3,10)").run();
order(9, "W-0110-09", [{ ...bean, qty: 1, unitPrice: 0, amount: 0 }], 0, { status: "done", at: "2027-01-10T10:00" });
sqlite.prepare("UPDATE orders SET items='null' WHERE id=9").run();
sqlite.prepare("UPDATE orders SET tracking_no='600000000007' WHERE id=7").run();
for (let d = 1; d <= 11; d++) for (const [c, n] of [["cafe24", 31000], ["smartstore", 54000]] as const) if (c === "cafe24" || d !== 7) sqlite.prepare("INSERT INTO online_sales_days VALUES(?,?,?,?,0,?)").run(`2027-01-${String(d).padStart(2, "0")}`, c, n, 2, now());
export const sites: any = {
  partner: async () => ({ open: true, orders: [{ no: "K270111-0001", at: at("2027-01-11T09:12"), stage: "ready", state: "발송 준비", due: null, amount: 114400, client: "예시 호텔", lines: [{ name: "모시 200g", qty: 2 }], tea: [{ name: "모시 200g", net: 96000 }] }] }),
  teknita: async () => "missing", "group-order": async () => { throw new Error("down"); },
};
const receiver = { name: "예시 손님", zipcode: "01234", address: "서울시 예시구 예시로 2, 101호", message: "문 앞" };
export const labels: any = {
  smartstore: { detail: async (id: string) => ({ order: raw.smartstore.find((o: any) => o.id === id), recipient: { ...receiver, phones: ["0500-0000-0001", "02-000-0000"] }, delivery: { trackingNo: "" } }) },
  cafe24: { detail: async (id: string) => ({ order: raw.cafe24.find((o: any) => o.id === id), receivers: [{ ...receiver, shippingCode: "S0", phone: "", cellphone: "01000000002" }], shipments: [] }) },
  coupang: { orders: async () => [["77001", "ACCEPT", "1"], ["77002", "INSTRUCT", "2"], ["77003", "INSTRUCT", "3"]].map(([id, status, orderId]) => ({ shipmentBoxId: id, orderId, status, receiver: { name: "예시 수령인", safeNumber: "0501-0000-0003", addr1: "부산시 예시구", addr2: "3층", postCode: "00003" }, parcelPrintMessage: "=1+1", orderItems: [{ vendorItemName: "실크 블렌드 드립백 10개입", shippingCount: 1 }] })),
    sheets: async (month: string) => month !== "2027-01" ? [] : [
      { shipmentBoxId: 77001, orderId: 1, status: "ACCEPT", paidAt: "2027-01-12T06:30:00", shippingPrice: { units: 3000 }, orderItems: [{ vendorItemId: 1, vendorItemName: "코튼 블렌드 드립백 10개입", shippingCount: 3, cancelCount: 1, orderPrice: { units: 48000 }, instantCouponDiscount: { units: 3000 } }] },
      { shipmentBoxId: 77009, orderId: 9, status: "FINAL_DELIVERY", paidAt: "2027-01-05T06:30:00+09:00", orderItems: [{ vendorItemId: 2, vendorItemName: "테니타 솜 30g", shippingCount: 1, orderPrice: { units: 22000 } }] },
      { shipmentBoxId: 77010, orderId: 10, status: "FINAL_DELIVERY", paidAt: "2027-01-05T06:30:00", orderItems: [{ vendorItemId: 2, vendorItemName: "테니타 솜 30g", shippingCount: 1, cancelCount: 1, orderPrice: { units: 22000 } }] }],
    growth: async (month: string) => month !== "2027-01" ? [] : [{ orderId: 20, paidAt: at("2027-01-06T10:00"), orderItems: [{ vendorItemId: 3, productName: "테니타 모시 30g", salesQuantity: 2, unitSalesPrice: "22000" }] }, { orderId: 21, paidAt: at("2027-01-06T10:00"), orderItems: [{ vendorItemId: 3, productName: "테니타 모시 30g", salesQuantity: 1, unitSalesPrice: "22000" }] }],
    revenue: async (month: string) => month !== "2027-01" ? [] : [{ orderId: 21, saleType: "REFUND", items: [{ vendorItemId: 3, quantity: 1 }] }, { orderId: 20, saleType: "SALE", items: [{ vendorItemId: 3, quantity: 2 }] }],
    returns: async () => [{ receiptId: 9, orderId: 3 }], exchanges: async () => [] },
};
coupangChecked.on = true;
export const logs: string[] = [];
registerOrderHub(app, sqlite, { admin: auth("admin"), owner: auth("owner") }, inbox, labels, (id) => sites[id](), async (_req, action, summary) => { logs.push(action + " " + summary); }, now);
export { sqlite, coupangChecked };
