import { useQuery } from "@tanstack/react-query";
import { won } from "@/lib/format";
import { API_BASE } from "@/lib/queryClient";
import type { Cafe24Connection, Cafe24Order, Cafe24OrderPage } from "@shared/cafe24";
import type { SmartstoreConnection, SmartstoreOrder, SmartstoreRangePage } from "@shared/smartstore";
import { sumCafe24, sumSmartstore, type RecentOrders } from "@shared/sales-channels";

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(API_BASE + url, { credentials: "include", cache: "no-store", signal });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(body?.message || "조회하지 못했습니다.");
  return body as T;
}
// 판매처에서 최근 7일 주문을 읽어 건수와 금액만 남긴다. 저장하지 않고, 매출에도 더하지 않는다.
async function recentOrders(kind: "cafe24" | "smartstore", start: string, end: string, signal?: AbortSignal): Promise<RecentOrders | { off: string }> {
  const range = { start, end };
  if (kind === "cafe24") {
    const c = await getJson<Cafe24Connection>("/api/admin/cafe24/status", signal);
    if (c.state !== "connected") return { off: "연결 필요" };
    const orders: Cafe24Order[] = [];
    for (let page = 1; page <= 40; page++) {
      const part = await getJson<Cafe24OrderPage>(`/api/admin/cafe24/orders?${new URLSearchParams({ ...range, page: String(page) })}`, signal);
      orders.push(...part.orders);
      if (!part.hasMore) return sumCafe24(orders);
    }
  } else {
    const c = await getJson<SmartstoreConnection>("/api/admin/smartstore/status", signal);
    if (c.state === "not_configured") return { off: "연결 필요" };
    const orders: SmartstoreOrder[] = [];
    let next: { date: string; page: number } | null = null;
    for (let turn = 0; turn < 40; turn++) {
      const part: SmartstoreRangePage = await getJson(`/api/admin/smartstore/range?${new URLSearchParams({ ...range, ...(next && { date: next.date, page: String(next.page) }) })}`, signal);
      orders.push(...part.orders);
      next = part.next;
      if (!next) return sumSmartstore(orders);
    }
  }
  throw new Error("주문이 많아 다 읽지 못했습니다.");
}
export function Recent({ kind, today, prefix = "최근 7일 " }: { kind: "cafe24" | "smartstore"; today: string; prefix?: string }) {
  const start = new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10);
  const q = useQuery({ queryKey: ["overview-recent", kind, start, today], queryFn: ({ signal }) => recentOrders(kind, start, today, signal),
    staleTime: 30 * 60000, gcTime: 30 * 60000, refetchOnWindowFocus: false, retry: false });
  if (q.isError) return <span data-loss title={q.error.message}>최근 주문을 읽지 못함 <button type="button" onClick={() => q.refetch()}>다시</button></span>;
  if (!q.data) return <span role="status">최근 주문 읽는 중…</span>;
  if ("off" in q.data) return <span data-loss>판매처 {q.data.off}</span>;
  return <>{prefix}{q.data.count}건, {won(q.data.amount)}</>;
}
