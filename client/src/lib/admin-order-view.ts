import { matchesSearch } from "./record-search";
import type { Order, OrderItem } from "@shared/schema";

const statuses = ["all", "pending", "done", "cancelled"] as const;
const ranges = ["all", "received", "1w", "1m", "3m", "custom"] as const;
export type OrderView = {
  query: string;
  status: typeof statuses[number];
  range: typeof ranges[number];
  from: string;
  to: string;
  quick: boolean;
  sample: boolean;
};
export const emptyOrderView: OrderView = { query: "", status: "all", range: "all", from: "", to: "", quick: false, sample: false };
const asDate = (value: string | null) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value) ? value : "";
export const kstOrderDate = (timestamp: number) => Number.isFinite(timestamp) ? new Date(timestamp + 9 * 3600000).toISOString().slice(0, 10) : "";
export const effectiveOrderDate = (o: Pick<Order, "ecountDate" | "createdAt">) => asDate(o.ecountDate) || kstOrderDate(o.createdAt);

export function readOrderView(search: string): OrderView {
  const p = new URLSearchParams(search);
  const status = p.get("orderStatus") as OrderView["status"];
  const range = p.get("orderRange") as OrderView["range"];
  return {
    query: (p.get("orderSearch") ?? "").slice(0, 180),
    status: p.get("todayTask") === "orders" ? "pending" : statuses.includes(status) ? status : "all",
    range: p.get("todayTask") === "orders" ? "all" : ranges.includes(range) ? range : "all",
    from: asDate(p.get("orderFrom")),
    to: asDate(p.get("orderTo")),
    quick: p.get("orderQuick") === "1",
    sample: p.get("orderSample") === "1",
  };
}

export function orderViewParams(v: OrderView) {
  const p = new URLSearchParams();
  if (v.status !== "all") p.set("orderStatus", v.status);
  if (v.range !== "all") p.set("orderRange", v.range);
  if ((v.range === "custom" || v.range === "received") && v.from) p.set("orderFrom", v.from);
  if (v.range === "custom" && v.to) p.set("orderTo", v.to);
  if (v.query) p.set("orderSearch", v.query);
  if (v.quick) p.set("orderQuick", "1");
  if (v.sample) p.set("orderSample", "1");
  return p;
}

export function orderViewHref(v: OrderView, detailId?: number) {
  const p = orderViewParams(v);
  if (detailId) p.set("fromOrderList", "1");
  const query = p.toString();
  return `${query ? `?${query}` : ""}#/admin/orders${detailId ? `/${detailId}` : ""}`;
}

export function orderItems(o: Pick<Order, "items">): OrderItem[] {
  try { const rows = JSON.parse(o.items); return Array.isArray(rows) ? rows.filter((r) => typeof r?.name === "string") : []; }
  catch { return []; }
}

export function orderShop(o: Pick<Order, "customerSnapshot">): string {
  try { return String(JSON.parse(o.customerSnapshot)?.businessName ?? ""); }
  catch { return ""; }
}

export function filterAdminOrders(orders: Order[], view: OrderView, now = Date.now()) {
  const query = view.query.trim().toLowerCase();
  const days = { "1w": 7, "1m": 30, "3m": 90 };
  const rolledFrom = view.range in days ? kstOrderDate(now - 86400000 * days[view.range as keyof typeof days]) : "";
  return orders.filter(o => {
    if (view.quick && o.quickRequest !== 1 || view.sample && o.isSample !== 1) return false;
    if (view.status !== "all" && o.status !== view.status) return false;
    if (query && !matchesSearch(query, [
      o.orderNo, orderShop(o), ...orderItems(o).map(i => i.name),
      view.range === "received" ? kstOrderDate(o.createdAt) : effectiveOrderDate(o),
      `${o.totalAmount}원`,
    ])) return false;
    if (view.range === "received") return o.status !== "cancelled" && kstOrderDate(o.createdAt) === (view.from || kstOrderDate(now));
    const date = effectiveOrderDate(o);
    if (rolledFrom && date < rolledFrom) return false;
    if (view.range === "custom" && ((view.from && date < view.from) || (view.to && date > view.to))) return false;
    return true;
  }).sort((a,b) => (view.range === "received" ? 0 : effectiveOrderDate(b).localeCompare(effectiveOrderDate(a))) || b.createdAt-a.createdAt);
}

export const adminOrderState = (o: Pick<Order, "status">) => o.status === "done" ? "접수 확정" : o.status === "cancelled" ? "취소됨" : "확정 대기";

export const adminOrderReviewKey = (o:Order) => JSON.stringify([o.status,o.items,o.totalAmount,o.note,o.autoPurchaseId,o.desiredDate,o.quickRequest,o.customerSnapshot]);

export function orderConfirmDescription(o: Pick<Order, "status" | "autoPurchaseId">, autoPurchase = true) {
  if (o.status !== "pending") return "주문을 다시 확인할 상태로만 돌립니다. 이미 등록된 공장 발주·송장이나 발송된 알림은 자동 취소되지 않습니다.";
  const purchase = o.autoPurchaseId ? "이미 연결된 공장 발주는 새로 만들지 않습니다." : autoPurchase ? "조건이 맞으면 공장 발주 기록도 자동으로 등록합니다." : "공장 자동발주 없이 접수만 확정합니다.";
  return `거래처에 주문 접수 확인이 발송될 수 있습니다. ${purchase} 실제 출고나 배송이 확정되는 것은 아닙니다.`;
}
