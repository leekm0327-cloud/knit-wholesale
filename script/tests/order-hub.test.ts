import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { bonusOf, type HubFile, type OrderHub } from "../../shared/order-hub";
import { CJ_COLUMNS } from "../../server/order-labels";
import { readWorkbook } from "../../server/settlement-files";
const { app, coupangChecked, inbox, labels, logs, sqlite } = await import("./order-hub.fixture");

const quiet = console.error; console.error = () => {};
const server = app.listen(0, "127.0.0.1"), base = `http://127.0.0.1:${await new Promise<number>((ok) => server.on("listening", () => ok((server.address() as AddressInfo).port)))}`, api = base + "/api/admin/order-hub";
const call = (user: number, path = "", method = "GET", body?: object, origin = base) => fetch(api + path, { method, headers: { "x-test-user": String(user), origin, "content-type": "application/json" }, body: body && JSON.stringify(body) });
const hub = async (user: number): Promise<OrderHub & { labels: boolean }> => (await call(user)).json();
const book = (f: HubFile) => readWorkbook(Buffer.from(f.data, "base64"), undefined, { rejectFormulas: true });
try {
  assert.equal((await call(9)).status, 403);
  await hub(1); await new Promise((r) => setTimeout(r, 30));
  const before = sqlite.prepare("SELECT total_changes() AS n").get().n, d = await hub(1), m = await hub(2);
  assert.equal(sqlite.prepare("SELECT total_changes() AS n").get().n, before, "보기만 해서는 아무것도 바뀌지 않는다");

  // 단계: 네 곳과 파트너몰이 한 목록에 들어오고, 취소된 주문은 빠진다
  const stage = (no: string) => { const o = d.orders.find((x) => x.no === no); return o && [o.stage, o.state]; };
  assert.deepEqual(stage("W-0112-01"), ["new", "확인 전"]); assert.deepEqual(stage("W-0108-03"), ["ready", "출고 대기"]); assert.deepEqual(stage("W-0109-04"), ["ready", "직접 발송 대기"]);
  assert.deepEqual(stage("W-0105-05"), ["sent", "처리 완료"]); assert.deepEqual(stage("W-1220-07"), ["sent", "처리 완료"]); assert.equal(stage("W-0110-08"), undefined);
  assert.equal(stage("2027011101")![0], "new"); assert.equal(stage("2027011002")![0], "ready"); assert.equal(stage("2027010904")![0], "claim"); assert.equal(stage("2027010805")![0], "sent");
  assert.equal(stage("20270111-0000012")![0], "new"); assert.equal(stage("20270110-0000008")![0], "ready"); assert.equal(stage("77001")![0], "new"); assert.equal(stage("K270111-0001")![0], "ready");
  assert.equal(new Set(d.orders.map((o) => o.id)).size, d.orders.length);
  // 연결 전과 실패를 0건과 구분한다
  assert.match(d.sources.find((s) => s.channel === "wholesale")!.message, /1건/, "깨진 주문 하나가 화면을 막지 않고 알려진다");
  assert.deepEqual(d.sources.filter((s) => s.state !== "ok").map((s) => [s.channel, s.state]), [["wholesale", "error"], ["teknita", "off"], ["group-order", "error"]]);
  assert(!JSON.stringify(d).includes("비밀구매자"), "구매자 이름은 옮기지 않는다");

  // 매출: 매니저도 모든 판매처의 합계를 보지만, 단가를 알 수 있는 도매 주문 금액은 받지 않는다
  const [jan, dec] = d.months; assert.deepEqual([jan.month, dec.month], ["2027-01", "2026-12"]); assert.deepEqual(m.months.map((x) => x.sales), d.months.map((x) => x.sales)); assert(!m.months.flatMap((x) => x.tea).some((t) => ["wholesale", "partner"].includes(t.channel) && /솜|모시/.test(t.name)), "매니저에게 납품 상품별 금액을 보내지 않는다");
  const sale = (c: string) => { const s = jan.sales.find((x) => x.channel === c)!; return [s.total, s.count]; };
  assert.deepEqual(sale("wholesale"), [803660, 4], "매장, 샘플, 취소는 뺀다");
  assert.deepEqual(sale("cafe24"), [341000, 22]); assert.deepEqual(sale("partner"), [114400, 1]); assert.deepEqual(sale("coupang"), [30000 + 3000 + 22000 + 44000, 3], "취소와 로켓그로스 환불을 빼고 판매자 할인만 뺀다"); assert.deepEqual(stage("77009"), ["sent", "배송 완료"]); assert.equal(sale("teknita")[0], null);
  assert.match(jan.sales.find((s) => s.channel === "smartstore")!.note, /11일 중 10일/);
  assert(d.orders.find((o) => o.channel === "wholesale")!.amount); assert(m.orders.filter((o) => ["wholesale", "partner"].includes(o.channel)).every((o) => o.amount === null)); assert(m.orders.find((o) => o.channel === "smartstore")!.amount);

  // 성과금 근거: 판매처가 아니라 상품으로 나누고, 할인과 부가세를 뺀다
  const tea = (c: string) => jan.tea.filter((t) => t.channel === c).map((t) => [t.name, t.count, Math.round(t.net), t.unknown]);
  assert.deepEqual(tea("wholesale"), [["테니타 솜 200g", 2, Math.round(104000 * 0.9 + 52000), 0]]);
  assert.deepEqual(tea("smartstore"), [["테니타 솜 30g", 1, 40000, 0], ["테니타 모시 30g", 1, 20000, 0]]); assert.deepEqual(tea("cafe24"), [["테니타 비단 30g", 1, 0, 1]], "금액을 나눌 수 없으면 0원이 아니라 확인 필요다");
  assert.deepEqual(tea("coupang"), [["테니타 모시 30g", 1, 40000, 0], ["테니타 솜 30g", 1, 20000, 0]]); assert.deepEqual(tea("partner"), [["모시 200g", 1, 96000, 0]]); assert.deepEqual(dec.tea, [], "2027년 전 판매는 세지 않는다"); assert.equal(bonusOf(89099, 3), 2672);

  // 전체 주문 엑셀: 상품마다 한 줄, 금액과 받는 분 정보는 없고 빠진 곳이 적힌다
  assert.equal((await call(2, "/file", "POST", {}, "https://evil.example")).status, 403);
  const all: HubFile = await (await call(2, "/file", "POST", {})).json(), [list, check] = book(all);
  assert.equal(list.rows.length, 1 + d.orders.reduce((n, o) => n + o.lines.length, 0)); assert.equal(list.rows[0].join(), "판매처,구분,주문번호,주문 시각,거래처,상품,수량,단계,상태,발송 기한");
  const row = list.rows.find((r) => r[2] === "2027011101")!; assert.deepEqual([row[0], row[3], row[5], row[6], row[9]], ["스마트스토어", "2027-01-11 10:00", "코튼 블렌드 200g", 2, "2027-01-12 14:00"]);
  assert.match(check.rows.flat().join(), /테니타: /); assert(!/예시로|0100000|32000/.test(JSON.stringify(list.rows)));

  // CJ 접수 파일: 대표와 허락한 사람만, 매장에서 보낼 것만
  assert.equal(m.labels, false); assert.equal((await call(2, "/labels", "POST", {})).status, 403); assert.equal((await call(2, "/people")).status, 403); assert.equal((await call(2, "/people", "PUT", { id: 2, allowed: true })).status, 403);
  assert.equal((await call(1, "/people", "PUT", { id: 50, allowed: true })).status, 404);
  assert.deepEqual(await (await call(1, "/people", "PUT", { id: 2, allowed: true })).json(), [{ id: 2, name: "예시 매니저", allowed: true }]); assert.equal((await hub(2)).labels, true);
  const cj: HubFile = await (await call(2, "/labels", "POST", {})).json(), sheets = book(cj), [head, ...rows] = sheets[0].rows, col = (r: any[], name: string) => r[CJ_COLUMNS.indexOf(name)];
  assert.equal(sheets.length, 1, "CJ가 읽을 시트 하나만 둔다"); assert.deepEqual(head, CJ_COLUMNS); assert.equal(CJ_COLUMNS.length, 21); assert.equal(cj.count, rows.length);
  assert.deepEqual(rows.map((r) => col(r, "고객주문번호")).sort(), ["20270110-0000008", "77002", "O2027011002", "W-0108-03", "W-0109-04"].sort(), "발주 확인 전, 취소 요청, 쿠팡 반품 요청은 뺀다");
  const merged = rows.find((r) => col(r, "고객주문번호") === "O2027011002")!; assert.equal(col(merged, "품목명"), "실크 블렌드 드립백 10개입 1개, 테니타 솜 30g 2개", "같은 주문은 한 상자");
  const coupang = rows.find((r) => col(r, "고객주문번호") === "77002")!; assert.deepEqual([col(coupang, "받는분전화번호"), col(coupang, "받는분우편번호"), col(coupang, "배송메세지1")], ["0501-0000-0003", "00003", "=1+1"], "앞 0과 수식 모양 글자가 그대로 남는다");
  const mixed = rows.find((r) => col(r, "고객주문번호") === "W-0108-03")!; assert.deepEqual([col(mixed, "품목명"), col(mixed, "받는분우편번호"), col(mixed, "보내는분성명")], ["테니타 솜 200g 2개", "01234", "니트 커피"], "도매 원두는 로스터리에서 나간다");
  assert(cj.left.some((t) => t.startsWith("파트너몰 K270111-0001"))); assert(cj.left.some((t) => t.startsWith("테니타")));
  // 목록을 읽은 뒤 취소된 주문은 상세에서 다시 걸러 낸다
  const detail = labels.smartstore.detail; labels.smartstore.detail = async (id: string) => { const d = await detail(id); return { ...d, order: { ...d.order, claimStatus: "CANCEL_REQUEST" } }; };
  const late: HubFile = await (await call(1, "/labels", "POST", {})).json(); assert(!JSON.stringify(book(late)).includes("O2027011002")); assert(late.left.some((t) => t.startsWith("스마트스토어 2027011002")));
  assert.deepEqual(logs.map((l) => l.split(" ")[0]), ["order_file.all", "order_file.people", "order_file.labels", "order_file.labels"]); assert(!/예시 손님|예시로/.test(logs.join()));
  await call(1, "/people", "PUT", { id: 2, allowed: false }); assert.equal((await call(2, "/labels", "POST", {})).status, 403);

  // 비율은 대표만 정하고, 정하기 전에는 비어 있다
  assert.equal((m as any).rate, null); assert.equal((await call(2, "/rate", "PUT", { rate: 3 })).status, 403); assert.equal((await call(1, "/rate", "PUT", { rate: -1 })).status, 400);
  assert.equal((await call(1, "/rate", "PUT", { rate: 3 })).status, 200); assert.equal((await hub(2) as any).rate, 3); logs.pop();
  // 윙과 맞춰 보기 전에는 쿠팡 금액을 확정처럼 더하지 않는다
  coupangChecked.on = false; const un = (await hub(1)).months[0]; coupangChecked.on = true;
  assert.equal(un.sales.find((s) => s.channel === "coupang")!.total, null); assert.equal(un.tea.filter((t) => t.channel === "coupang").reduce((n, t) => n + t.net, 0), 0);
  // 문의만 못 읽었으면 주문까지 못 읽은 것으로 보이지 않는다
  const see = inbox.view; inbox.view = () => { const v = see(); return { ...v, sources: v.sources.map((s: any) => s.kind === "question" ? { ...s, state: "error", message: "권한", readAt: 0 } : s) }; };
  const part = (await hub(1)).sources.find((s) => s.channel === "smartstore")!; assert.equal(part.state, "ok"); assert.match(part.message, /문의를 읽지 못했습니다/); assert(part.readAt); inbox.view = see;
  // 이미 송장이 있는 공식몰 주문은 다시 접수하지 않고, 어제 담은 주문도 다시 담지 않는다
  const mallDetail = labels.cafe24.detail; labels.cafe24.detail = async (id: string) => ({ ...await mallDetail(id), shipments: [{ trackingNo: "1" }] });
  sqlite.prepare("UPDATE order_file_sent SET at=at-86400000 WHERE key LIKE '%W-0109-04'").run();
  const again: HubFile = await (await call(1, "/labels", "POST", {})).json(), nos = JSON.stringify(book(again));
  assert(!nos.includes("20270110-0000008")); assert(!nos.includes("W-0109-04")); assert(nos.includes("W-0108-03")); assert(again.left.some((t) => t.includes("2027-01-11에 이미"))); assert(again.left.some((t) => t.startsWith("오늘 이미 담은")));
  // 쿠팡을 한 번도 못 읽으면 0원이 아니라 이유가 나온다
  const { createCoupangSales } = await import("../../server/coupang-sales"), bad = createCoupangSales({ ...labels.coupang, growth: async () => { throw new Error("x"); } }, Date.now, () => ["2027-01"]);
  await bad.refresh(); assert.equal(bad.view().sales, null); assert(bad.view().error);

  // 쿠팡에 묻는 날짜: 한 달을 빠짐없이, 로켓그로스는 30일 이내로, 매출 내역은 어제까지
  const { createCoupangClient } = await import("../../server/coupang-client"), asked: URL[] = [];
  const client = createCoupangClient({ accessKey: "a", secretKey: "b", vendorId: "V", issued: "" }, async (u, init) => { assert.equal(init?.method ?? "GET", "GET"); asked.push(new URL(String(u))); return Response.json({ data: [], hasNext: false, nextToken: "" }); }, () => Date.parse("2027-01-12T09:20:00+09:00"));
  await client.sheets("2026-12"); await client.growth("2026-12"); await client.growth("2027-01"); await client.revenue("2027-01");
  const ask = (path: string, ...keys: string[]) => asked.filter((u) => u.pathname.includes(path)).map((u) => keys.map((k) => u.searchParams.get(k)).join("~"));
  assert.deepEqual(new Set(ask("ordersheets", "createdAtFrom", "createdAtTo")), new Set(["2026-12-01+09:00~2026-12-31+09:00"])); assert.equal(ask("ordersheets", "status").length, 6);
  assert.deepEqual(ask("rg/orders", "paidDateFrom", "paidDateTo"), ["20261201~20261215", "20261215~20270101", "20270101~20270113"]);
  assert.deepEqual(ask("revenue-history", "recognitionDateFrom", "recognitionDateTo", "token"), ["2027-01-01~2027-01-11~"]);

  const page = readFileSync("client/src/App.tsx", "utf8"); assert.match(page, /path="\/admin\/next\/:view\?"/);
  console.log("PASS 통합 주문 화면: 단계, 권한, 매출, 성과금 근거, 엑셀");
} finally { server.close(); console.error = quiet; }
