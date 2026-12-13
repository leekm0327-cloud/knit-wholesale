import { BalanceSplit, paidDate, recentFirst } from "./AccountReview";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDate, won } from "@/lib/format";
import type { CustomerBalance } from "@shared/schema";
import { PaymentDialog } from "@/components/PaymentDialog";
import "./admin-receivables.css";

interface BalanceResponse {
  totalOutstanding: number;
  totalOrdered: number;
  totalPaid: number;
  balances: CustomerBalance[];
  topOverdue: CustomerBalance[];
}

const filters = ["전체", "미수", "선입금", "정산 완료"] as const;
const statusOf = (amount: number) => amount > 0 ? "미수" : amount < 0 ? "선입금" : "정산 완료";

export default function AdminBalances() {
  const [, navigate] = useLocation();
  const [paymentTarget, setPaymentTarget] = useState<CustomerBalance | null>(null);
  const [filter, setFilter] = useState<typeof filters[number]>("전체");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const { data, isLoading, isError, refetch } = useQuery<BalanceResponse>({
    queryKey: ["/api/admin/balances"],
    refetchInterval: 30000,
  });

  const matches = (data?.balances ?? []).filter(b =>
    matchesSearch(search, [b.businessName, b.managerName, b.phone, won(b.balance), b.balance>0 ? "미수금" : statusOf(b.balance), b.lastPaidAt, b.lastOrderAt ? fmtDate(b.lastOrderAt) : ""]));
  const reset = () => { setFilter("전체"); setSearch(""); setSort("default"); };
  const rows = matches.filter(b => filter === "전체" || statusOf(b.balance) === filter);
  if (sort === "amount") rows.sort((a, b) => b.balance - a.balance);
  if (sort === "low") rows.sort((a, b) => a.balance - b.balance);
  if (sort === "name") rows.sort((a, b) => a.businessName.localeCompare(b.businessName, "ko"));

  if (sort === "last") rows.sort((a,b) => recentFirst(a.lastOrderAt,b.lastOrderAt));
  if (sort === "paid") rows.sort((a,b) => (b.lastPaidAt || "").localeCompare(a.lastPaidAt || ""));
  return (
    <AdminLayout>
      <div className="erp-page ar-page work-list">
        <div className="eyebrow">Receivables</div>
        <h1>채권 관리</h1>
        <AdminFold id="AdminBalances.tsx-intro-0"><p>전체 거래처 기준 금액입니다. 검색과 상태 필터는 아래 목록에만 적용됩니다.</p></AdminFold>

        {isError ? (
          <p className="ar-message" role="alert">잔액을 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : isLoading || !data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <dl className="ar-summary" aria-label="전체 거래처 합계">
              <div><dt>전체 미수금</dt><dd data-due={data.totalOutstanding > 0}>{won(data.totalOutstanding)}</dd></div>
              <div><dt>누적 청구</dt><dd>{won(data.totalOrdered)}</dd></div>
              <div><dt>누적 입금</dt><dd>{won(data.totalPaid)}</dd></div>
            </dl>

            <div className="ar-heading">
              <h2>거래처별 잔액</h2>
              <div className="ar-search">
                <Input type="search" aria-label="상호·담당자·연락처·잔액·날짜" placeholder="상호·담당자·연락처·잔액·날짜"
                  value={search} onChange={e => setSearch(e.target.value)} />
                <select aria-label="거래처 정렬" value={sort} onChange={e => setSort(e.target.value)}>
                  <option value="default">기본순</option>
                  <option value="amount">잔액 높은순</option>
                  <option value="low">잔액 낮은순</option>
                  <option value="name">상호명순</option>
                  <option value="last">최근 주문순</option>
                  <option value="paid">최근 입금순</option>
                </select>
              </div>
            </div>
            <div className="ar-tabs" role="group" aria-label="정산 상태">
              {filters.map(label => (
                <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>
                  {label} <span>{label === "전체" ? matches.length : matches.filter(b => statusOf(b.balance) === label).length}</span>
                </button>
              ))}
            </div>
            {(!!search || filter !== "전체" || sort !== "default") &&
              <div className="work-result"><span role="status">전체 거래처 {data.balances.length}곳 중 {rows.length}곳</span>
                <ResetFilters active reset={reset} />
              </div>}
            {!!rows.length && <BalanceSplit rows={rows}/>}
            {rows.length === 0 ? (
              <p className="ar-message" role="status">
                {!data.balances.length ? "등록된 거래처가 없습니다." : "조건에 맞는 거래처가 없습니다."}
              </p>
            ) : (
              <ul aria-label="거래처별 잔액">
                {rows.map(b => (
                  <li key={b.customerId} className="ar-account" data-testid={`row-balance-${b.customerId}`}>
                    <div className="ar-shop">
                      <button onClick={() => navigate(`/admin/customers/${b.customerId}/ledger`)}
                        aria-label={`${b.businessName} 거래 원장 보기`}>{b.businessName} <span aria-hidden="true">›</span></button>
                      <p>{[b.managerName, b.phone].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="ar-turnover">
                      <p><span>청구 {won(b.totalOrdered)}</span><span>입금 {won(b.totalPaid)}</span></p>
                      <p><span>최근 주문 {b.lastOrderAt ? fmtDate(b.lastOrderAt) : "없음"}</span>
                        <span>최근 입금 {paidDate(b.lastPaidAt)}</span></p>
                    </div>
                    <div className="ar-balance" data-due={b.balance > 0} data-credit={b.balance < 0}>
                      <span>{statusOf(b.balance)}</span><strong>{won(Math.abs(b.balance))}</strong>
                    </div>
                    <Button size="sm" onClick={() => setPaymentTarget(b)} data-testid={`button-add-payment-${b.customerId}`}
                      aria-label={`${b.businessName} 입금 등록`}>입금 등록</Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <PaymentDialog
        open={paymentTarget != null}
        customerId={paymentTarget?.customerId ?? null}
        businessName={paymentTarget?.businessName ?? ""}
        defaultAmount={Math.max(0, paymentTarget?.balance ?? 0)}
        onClose={() => setPaymentTarget(null)}
      />
    </AdminLayout>
  );
}
