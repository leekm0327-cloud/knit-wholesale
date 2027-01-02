import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";
import { coupangConfig, coupangKeyNotice, createCoupangClient } from "../../server/coupang-client";
import { cafe24Items, createOnlineInbox, registerOnlineInbox, smartstoreItems } from "../../server/online-inbox";
import { createSmartstoreClient } from "../../server/smartstore-client";

const clock = Date.parse("2027-01-02T05:00:00Z"), now = () => clock;
const config = { accessKey: "fake-access", secretKey: "fake-secret", vendorId: "A00000001", issued: "2026-07-20" };

// 설정과 만료 알림
assert.equal(coupangConfig({}), null);
assert.throws(() => coupangConfig({ COUPANG_ACCESS_KEY: "only" } as any));
assert.equal(coupangKeyNotice({ ...config, issued: "2026-12-30" }, "2027-01-02"), "");
assert.match(coupangKeyNotice(config, "2027-01-02"), /14일 뒤/);
assert.match(coupangKeyNotice({ ...config, issued: "2026-07-01" }, "2027-01-02"), /만료됐습니다/);
assert.match(coupangKeyNotice({ ...config, issued: "" }, "2027-01-02"), /발급일/);

// 가짜 쿠팡. 서명은 보낸 주소 그대로 맞아야 한다.
let broken = "";
const paths: string[] = [];
const coupang: typeof fetch = async (input, init) => {
  const url = String(input), [, rest] = url.split("https://api-gateway.coupang.com"), [path, query = ""] = rest.split("?");
  const auth = new Headers(init?.headers).get("Authorization")!, date = auth.match(/signed-date=([^,]+)/)![1];
  assert.equal(init?.method ?? "GET", "GET", "쿠팡에 쓰지 않는다");
  assert.match(date, /^\d{6}T\d{6}Z$/);
  assert.equal(auth.match(/signature=(\w+)/)![1], createHmac("sha256", config.secretKey).update(date + "GET" + path + query).digest("hex"));
  paths.push(path); const q = new URLSearchParams(query);
  if (broken && path.includes(broken)) return Response.json({ message: "secret-customer" }, { status: 403 });
  if (path.endsWith("/ordersheets")) {
    assert.equal(q.get("createdAtFrom"), "2026-12-04+09:00");
    if (q.get("status") === "INSTRUCT") return Response.json({ data: [] });
    return Response.json(q.get("nextToken") ? { data: [{ shipmentBoxId: 2, orderedAt: "2027-01-02T10:00:00", status: "ACCEPT", orderItems: [] }], nextToken: "" }
      : { data: [{ shipmentBoxId: 1, paidAt: "2027-01-01T10:00:00", status: "ACCEPT", receiver: { name: "가상수령인" }, orderItems: [{ vendorItemName: "테스트 원두", shippingCount: 2, estimatedShippingDate: "2027-01-01" }] }], nextToken: "next" });
  }
  if (path.endsWith("/returnRequests")) return Response.json({ data: q.get("status") === "RU" ? [{ receiptId: 5, requesterName: "가상구매자", createdAt: "2027-01-01T09:00:00", cancelReasonCategory2: "단순 변심", returnItems: [{ vendorItemName: "테스트 원두", cancelCount: 1 }] }] : [] });
  if (path.endsWith("/exchangeRequests")) return Response.json({ data: [] });
  if (/Inquiries$/.test(path)) {
    assert.ok((Date.parse(q.get("inquiryEndAt")!) - Date.parse(q.get("inquiryStartAt")!)) / 86400000 <= 6, "한 번에 7일까지");
    const hit = path.endsWith("/onlineInquiries") && q.get("inquiryEndAt") === "2027-01-02";
    return Response.json({ data: { content: hit ? [{ inquiryId: 7, content: "언제 로스팅했나요?", buyerEmail: "x@example.invalid", inquiryAt: "2027-01-02 09:00:00" }] : [], pagination: { totalPages: hit ? 1 : 0 } } });
  }
  if (path.endsWith("/rg/inventory/summaries")) return Response.json({ data: [[11, 0, 9], [12, 100, 30], [13, 5, 30]].map(([id, left, sold]) => ({ vendorItemId: id, inventoryDetails: { totalOrderableQuantity: left }, salesCountMap: { SALES_COUNT_LAST_THIRTY_DAYS: sold } })) });
  if (path.endsWith("/seller-products")) return Response.json({ data: [{ sellerProductId: 90, sellerProductName: "테스트 블렌드" }] });
  if (path.endsWith("/seller-products/90")) return Response.json({ data: { items: [{ itemName: "200g", rocketGrowthItemData: { vendorItemId: 11 } }] } });
  throw new Error("예상하지 않은 주소 " + path);
};

const naverOrder = (o: object) => ({ id: "1", orderId: "1", orderedAt: "", paidAt: "2027-01-01T01:00:00Z", buyerName: "가상구매자", name: "원두", option: "", quantity: 2, remainingQuantity: 2, amount: 1, remainingAmount: 1, status: "PAYED", placeStatus: "NOT_YET", shippingDueDate: "", claimStatus: "", packageId: "", shippingFee: 0, ...o });
const s = smartstoreItems([naverOrder({}), naverOrder({ id: "2", placeStatus: "OK" }), naverOrder({ id: "3", claimStatus: "CANCEL_REQUEST" }), naverOrder({ id: "4", claimStatus: "CANCEL_REJECT" }),
  naverOrder({ id: "5", claimStatus: "CANCEL_DONE", remainingQuantity: 1 }), naverOrder({ id: "6", status: "CANCELED", claimStatus: "CANCEL_DONE", remainingQuantity: 0 }), naverOrder({ id: "7", status: "DELIVERING" }), naverOrder({ id: "8", status: "DELIVERED", claimStatus: "RETURN_REQUEST" })]);
assert.deepEqual(s.order.map((o) => [o.id, o.state]), [["1", "발주 확인 전"], ["2", "발송 대기"], ["4", "발주 확인 전"], ["5", "발주 확인 전"]], "철회와 일부 취소 주문도 남은 것은 보낸다");
assert.deepEqual(s.claim.map((o) => o.id), ["3", "8"]);
const mall = (id: string, place: string, ...status: string[]) => ({ id, place, orderedAt: "2027-01-01T00:00:00+09:00", buyerName: "가상구매자", items: status.map((status) => ({ code: "", name: "드립백", option: "", quantity: 1, status, statusText: "", shippingCode: "" })) }) as any;
const c = cafe24Items([mall("a", "", "N10", "C00"), mall("b", "", "N00"), mall("c", "", "C40", "R40"), mall("d", "shopn", "N10"), mall("e", "", "N30", "E00")]);
assert.deepEqual([c.order.map((o) => o.id), c.claim.map((o) => o.id)], [["a"], ["a", "e"]]);

// 네이버 문의: 두 곳을 모두 읽고 손님 정보를 옮기지 않는다
const naverCalls: URL[] = []; let naverBad = false;
const naver = createSmartstoreClient({ clientId: "aaaabbbbcccc", clientSecret: "$2a$10$abcdefghijklmnopqrstuv" }, async (input) => {
  const url = new URL(String(input)); naverCalls.push(url);
  if (url.pathname.endsWith("/token")) return Response.json({ access_token: "t", expires_in: 10000 });
  if (naverBad) return Response.json({ contents: null });
  if (url.pathname.endsWith("/qnas")) return Response.json({ contents: [{ questionId: 1, question: "분쇄되나요?", productName: "원두", maskedWriterId: "ab***", createDate: "2026-12-30T10:00:00+09:00", answered: false }], totalPages: 1 });
  return Response.json({ content: [{ inquiryNo: 2, category: "배송", title: "배송", inquiryContent: "언제 오나요", customerName: "가상구매자", customerId: "cid", inquiryRegistrationDateTime: "2027-01-02T10:00:00+09:00", answered: false }], totalPages: 1 });
}, now, 0);
const questions = await naver.openQuestions();
assert.deepEqual(questions.map((q) => [q.id, q.type]), [["q1", "상품 문의"], ["i2", "배송 문의"]]);
assert.ok(!/가상구매자|cid|ab\*/.test(JSON.stringify(questions)));
const inquiry = naverCalls.find((u) => u.pathname.endsWith("/pay-user/inquiries"))!;
assert.deepEqual(["startSearchDate", "endSearchDate", "answered"].map((k) => inquiry.searchParams.get(k)), ["2026-10-05", "2027-01-02", "false"]);
naverBad = true; await assert.rejects(() => naver.openQuestions(), /문의 목록/, "목록이 없으면 0건이 아니라 실패"); naverBad = false;

// 처리함 전체
const clients: any = {
  smartstore: { status: () => ({ state: "ready" }), list: async ({ date }: any) => ({ orders: date === "2027-01-01" ? [naverOrder({})] : [], hasMore: false }), openQuestions: () => naver.openQuestions() },
  cafe24: { status: () => ({ state: "not_connected", message: "연결 필요" }), list: async () => { throw new Error("부르면 안 됨"); } },
};
const inbox = createOnlineInbox(clients, { config, error: "", client: createCoupangClient(config, coupang, now, 0) }, now);
const get = (key: string) => inbox.view().sources.find((x) => x.key === key)!;
assert.equal(get("coupang-orders").state, "wait");
await inbox.refresh();
assert.equal(get("cafe24-order").state, "off");
assert.deepEqual(get("coupang-orders").items.map((o) => [o.id, o.at, o.due]), [["1", "2027-01-01T10:00:00+09:00", "2027-01-01T23:59:59+09:00"], ["2", "2027-01-02T10:00:00+09:00", undefined]], "다음 쪽까지 읽는다");
assert.deepEqual(get("coupang-claims").items.map((o) => o.state), ["출고 중지 요청"]);
assert.equal(get("coupang-questions").items[0].at, "2027-01-02T09:00:00+09:00");
assert.deepEqual(get("coupang-stock").items.map((o) => [o.title, o.state]), [["테스트 블렌드 · 200g", "품절"], ["옵션 13", "5일분 남음"]]);
assert.equal(get("smartstore-question").items.length, 2); assert.equal(get("smartstore-order").items.length, 1);
assert.ok(!/가상|example|cid/.test(JSON.stringify(inbox.view())), "손님 정보가 화면으로 가지 않는다");
const calls = paths.length; await inbox.refresh(); assert.equal(paths.length, calls, "5분 안에는 다시 읽지 않는다");
broken = "ordersheets"; await inbox.refresh(true);
assert.equal(get("coupang-orders").state, "error"); assert.equal(get("coupang-orders").items.length, 2, "실패해도 마지막 내용은 남는다");
assert.match(get("coupang-orders").message, /IP/); assert.ok(!JSON.stringify(inbox.view()).includes("secret"));
assert.equal(get("coupang-stock").state, "ok", "나머지는 그대로 읽는다");
assert.match(createOnlineInbox(clients, { config: null, error: "", client: null }, now).view().sources.find((x) => x.channel === "coupang")!.message, /API 키/);

// 관리자만
const app = express(); registerOnlineInbox(app, (q, r, n) => q.get("x-test-role") === "admin" ? n() : void r.sendStatus(403), { ...clients, smartstore: { ...clients.smartstore, status: () => ({ state: "not_configured", message: "" }) } });
const server = app.listen(0, "127.0.0.1"); await new Promise<void>((r) => server.once("listening", r));
const url = `http://127.0.0.1:${(server.address() as any).port}/api/admin/online-inbox`;
try {
  assert.equal((await fetch(url)).status, 403);
  const ok = await fetch(url, { headers: { "x-test-role": "admin" } });
  assert.equal(ok.status, 200); assert.match(ok.headers.get("cache-control")!, /no-store/);
  assert.equal((await fetch(url, { method: "POST", headers: { "x-test-role": "admin" } })).status, 404);
} finally { server.close(); }
console.log("Online inbox passed.");
