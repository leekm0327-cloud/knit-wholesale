import type { CoupangClient, CoupangRow } from "./coupang-client";

/** 쿠팡에서 팔린 것. 손님 이름, 연락처, 주소는 옮기지 않는다. amount는 부가세 포함, 판매자 할인과 취소·반품을 뺀 금액이다. */
export type CoupangSale = { id: string; no: string; at: number; state: string; lines: { name: string; qty: number; amount: number; tea: boolean }[]; amount: number };
const STATES: Record<string, string> = { ACCEPT: "발주 확인 전", INSTRUCT: "발송 대기", DEPARTURE: "배송 지시", DELIVERING: "배송 중", FINAL_DELIVERY: "배송 완료", NONE_TRACKING: "직접 배송" };
const teaName = /테니타|teknita/i;
const list = (v: unknown) => Array.isArray(v) ? v as CoupangRow[] : [];
const str = (v: unknown) => v === null || v === undefined ? "" : String(v);
/** 모르는 금액과 수량을 0으로 보지 않는다. 빈 할인과 배송비만 0이다. */
const num = (v: unknown, empty?: number): number => {
  if ((v === null || v === undefined || v === "") && empty !== undefined) return empty;
  const n = v && typeof v === "object" ? Number((v as CoupangRow).units ?? NaN) : v === null || v === undefined || v === "" ? NaN : Number(v);
  if (!Number.isFinite(n)) throw new Error("coupang_amount");
  return n;
};
const time = (v: unknown) => { const t = typeof v === "number" ? v : Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(str(v)) ? str(v) : str(v) + "+09:00"); if (!Number.isFinite(t)) throw new Error("coupang_time"); return t; };
const key = (order: unknown, item: unknown) => `${str(order)}|${str(item)}`;

export function coupangSales(sheets: CoupangRow[], growth: CoupangRow[], refunds: CoupangRow[]): CoupangSale[] {
  const out = new Map<string, CoupangSale>(), seen = new Set<string>();
  const back = new Map<string, number>();
  for (const r of refunds) if (r.saleType === "REFUND") for (const i of list(r.items)) { const k = key(r.orderId, i.vendorItemId); back.set(k, (back.get(k) ?? 0) + Math.abs(num(i.quantity))); }
  // 읽는 사이 상태가 바뀐 주문은 두 번 온다. 나중 것을 쓴다.
  for (const o of sheets) {
    const lines = list(o.orderItems).map((i) => {
      seen.add(key(o.orderId, i.vendorItemId));
      const all = num(i.shippingCount);
      // 같은 취소가 발주서와 환불 내역에 모두 나올 수 있어 더 큰 쪽만 뺀다.
      const gone = Math.max(num(i.cancelCount, 0) + num(i.holdCountForCancel, 0), back.get(key(o.orderId, i.vendorItemId)) ?? 0), qty = i.canceled === true ? 0 : Math.max(0, all - gone);
      // 쿠팡이 부담하는 할인은 우리 매출에서 빼지 않는다.
      const paid = num(i.orderPrice) - num(i.instantCouponDiscount, 0) - num(i.downloadableCouponDiscount, 0);
      return { name: str(i.vendorItemName) || str(i.sellerProductName), qty, amount: qty ? Math.round(paid * qty / all) : 0, tea: teaName.test(`${str(i.vendorItemName)} ${str(i.sellerProductName)}`) };
    }).filter((l) => l.qty > 0);
    const id = str(o.shipmentBoxId);
    if (!lines.length) { out.delete(id); continue; }
    out.set(id, { id, no: id, at: time(o.paidAt || o.orderedAt), state: STATES[str(o.status)] ?? str(o.status), lines, amount: lines.reduce((n, l) => n + l.amount, 0) + num(o.shippingPrice, 0) + num(o.remotePrice, 0) });
  }
  for (const o of growth) {
    const lines = list(o.orderItems).filter((i) => !seen.has(key(o.orderId, i.vendorItemId))).map((i) => {
      const qty = Math.max(0, num(i.salesQuantity) - (back.get(key(o.orderId, i.vendorItemId)) ?? 0)), name = str(i.productName);
      return { name, qty, amount: Math.round(num(i.unitSalesPrice) * qty), tea: teaName.test(name) };
    }).filter((l) => l.qty > 0);
    const id = "rg" + str(o.orderId);
    if (lines.length) out.set(id, { id, no: str(o.orderId), at: time(o.paidAt), state: "로켓그로스", lines, amount: lines.reduce((n, l) => n + l.amount, 0) });
  }
  return Array.from(out.values());
}

type Reader = Pick<CoupangClient, "sheets" | "growth" | "revenue">;
/** 지난달 1일부터 오늘까지 읽는다. 하나라도 못 읽으면 그 회차를 버린다. 메모리에만 둔다. */
export function createCoupangSales(client: Reader | null, now: () => number, months: () => string[]) {
  let kept: CoupangSale[] | null = null, readAt = 0, error = "";
  return {
    async refresh() {
      if (!client) return;
      try {
        const sheets: CoupangRow[] = [], growth: CoupangRow[] = [], refunds: CoupangRow[] = [];
        for (const m of months()) { sheets.push(...await client.sheets(m)); growth.push(...await client.growth(m)); refunds.push(...await client.revenue(m)); }
        kept = coupangSales(sheets, growth, refunds); readAt = now(); error = "";
      } catch (e) {
        console.error("[coupang-sales]", e instanceof Error ? e.name : "error");
        error = e instanceof Error && e.name === "CoupangError" ? e.message : "쿠팡 매출 응답을 읽지 못했습니다.";
      }
    },
    view: () => ({ sales: kept, readAt, error: client ? error : "쿠팡 연결 정보가 없습니다." }),
  };
}
