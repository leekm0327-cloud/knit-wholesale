import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";

const useCount = (key: string, on: boolean) => useQuery<any>({ queryKey: [key], enabled: on, refetchInterval: 30000 });

/** 도매사이트 첫 화면의 상담 숫자. 본사 화면의 입고와 근무 자리에 들어간다. */
export function TalkStats() {
  const chat = useCount("/api/admin/chat/unread-count", true), inquiries = useCount("/api/admin/inquiries", true);
  const text = (q: { isError: boolean; isPending: boolean }, n: number) => q.isError ? "확인 필요" : q.isPending ? "—" : String(n);
  const unread = chat.data?.unread ?? 0;
  const fresh = Array.isArray(inquiries.data) ? inquiries.data.filter((i: any) => i.status === "new").length : 0;
  return <>
    <Link href="/admin/chat" data-attention={unread > 0}><small>안 읽은 채팅</small><strong>{text(chat, unread)}</strong><em>거래처가 보낸 메시지</em></Link>
    <Link href="/admin/inquiries" data-attention={fresh > 0}><small>새 문의</small><strong>{text(inquiries, fresh)}</strong><em>납품 · 컨설팅</em></Link>
  </>;
}

type Row = { customerId: number; businessName: string; daysSince: number; cycleDays: number; overdue: boolean; overdueRatio: number };
/** 평소 주기를 넘긴 거래처. 기준은 미주문 거래처 화면과 같다. */
export function LateCustomers() {
  const q = useQuery<{ rows: Row[] }>({ queryKey: ["/api/admin/customer-activity?days=7&beanOnly=1"] });
  const late = (q.data?.rows ?? []).filter((r) => r.overdue).sort((a, b) => b.overdueRatio - a.overdueRatio);
  if (q.isError) return <div className="erp-error" role="alert">거래처를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>;
  if (q.isPending) return <p className="erp-empty" role="status">거래처를 확인하고 있습니다.</p>;
  if (!late.length) return <p className="erp-empty">평소 주기를 넘긴 거래처가 없습니다.</p>;
  return <>{late.slice(0, 6).map((r) => <div className="erp-worker" key={r.customerId}>
    <div><strong><Link href={`/admin/customers/${r.customerId}/overview`}>{r.businessName}</Link></strong><p>평소 {r.cycleDays}일마다 주문</p></div>
    <span>{r.daysSince}일 전</span>
  </div>)}{late.length > 6 && <Link className="erp-text-link" href="/admin/customer-activity">외 {late.length - 6}곳 더 보기 →</Link>}</>;
}
