import type { Order } from "@shared/schema";

// Match the cart's same-day (KST) merge preview in the catalog.
// Only the server confirms whether lines can actually be merged.
export function pendingBeans(myOrders: Order[] | undefined, beanKeys: ReadonlySet<string>) {
  const todayPending = (() => {
    const kst = 9 * 3600 * 1000;
    const now = new Date(Date.now() + kst);
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - kst;
    const end = start + 24 * 3600 * 1000;
    return (myOrders ?? []).find((o: any) => {
      if (o.status !== "pending" || o.createdAt < start || o.createdAt >= end || o.isSample === 1) return false;
      try { return !(JSON.parse(o.items) as any[]).some((i) => Number(i?.qty) < 0); } catch { return false; }
    });
  })();
  let existingItems: any[] = [];
  try { existingItems = todayPending ? JSON.parse(todayPending.items) : []; } catch { /* 표시용이라 서버 확인에 맡긴다 */ }
  const existingBeanQty = existingItems
    .filter((i) => beanKeys.has(i?.category))
    .reduce((s, i) => s + (Number(i?.qty) || 0), 0);
  return { todayPending, existingItems, existingBeanQty };
}
