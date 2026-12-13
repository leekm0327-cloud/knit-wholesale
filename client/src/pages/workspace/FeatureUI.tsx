import { ChevronLeft, ChevronRight } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { StaffLayout } from "@/components/StaffLayout";
import "./features.css";

export function FeatureShell({ staff = false, title, children }: {
  staff?: boolean; title: string; children: React.ReactNode;
}) {
  return staff ? (
    <StaffLayout title={title} subtitle="매장 운영"><div className="feature-page">{children}</div></StaffLayout>
  ) : (
    <AdminLayout><div className="erp-page feature-page admin-desk"><h1 className="mb-6">{title}</h1>{children}</div></AdminLayout>
  );
}

export function LoadState({ query }: { query: {
  isPending: boolean; isError: boolean; isFetching?: boolean; refetch: () => unknown;
} }) {
  return query.isError ? (
    <div className="f-status" role="alert">
      <span>최신 정보를 불러오지 못했습니다.</span>
      <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>
        {query.isFetching ? "불러오는 중…" : "다시 시도"}
      </button>
    </div>
  ) : query.isPending ? <p className="f-status" role="status">불러오는 중…</p> : null;
}

export const koreaToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
export const monthNow = () => koreaToday().slice(0, 7);
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { from: month + "-01", to: month + "-" + new Date(Date.UTC(y, m, 0)).getUTCDate() };
}

export function MonthPicker({ month, onChange, disabled, today = false }: {
  month: string; onChange: (month: string, current?: boolean) => void; disabled?: boolean; today?: boolean;
}) {
  function step(offset: number) {
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + offset);
    onChange(date.toISOString().slice(0, 7));
  }
  return <fieldset className="ops-month" disabled={disabled} aria-label="조회 월 선택">
    <button type="button" aria-label="이전 달" disabled={month <= "0100-01"} onClick={() => step(-1)}><ChevronLeft size={18}/></button>
    <input aria-label="조회 월" type="month" min="0100-01" max="9999-12" value={month}
      onChange={e => { if (e.target.value && e.target.validity.valid) onChange(e.target.value); }}/>
    <button type="button" aria-label="다음 달" disabled={month >= "9999-12"} onClick={() => step(1)}><ChevronRight size={18}/></button>
    <button type="button" onClick={() => onChange(monthNow(), true)}>{today ? "오늘" : "이번 달"}</button>
  </fieldset>;
}
