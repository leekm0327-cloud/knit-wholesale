import { BalanceSplit, paidDate, recentFirst } from "./AccountReview";
import "@/components/admin-records.css";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useState } from "react";
import { AdminFold } from "@/components/AdminFold";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { won, fmtDate } from "@/lib/format";
import type { SupplierBalance } from "@shared/schema";
import { AlertCircle, PackagePlus, ArrowDownToLine, Factory } from "lucide-react";

interface BalanceResponse {
  totalOutstanding: number;
  totalPurchased: number;
  totalPaid: number;
  monthPurchased: number;
  monthPaid: number;
  balances: SupplierBalance[];
}

export default function AdminSupplierBalances() {
  const [, navigate] = useLocation();
  const [status, setStatus] = useState("전체");
  const [sort, setSort] = useState("default");
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, refetch } = useQuery<BalanceResponse>({
    queryKey: ["/api/admin/supplier-balances"],
    refetchInterval: 30000,
  });

  const rows = (data?.balances ?? []).filter(b => matchesSearch(search, [b.name,b.contact,b.phone,won(b.balance),b.lastPaidAt,b.lastPurchaseAt ? fmtDate(b.lastPurchaseAt) : "",b.balance>0 ? "미지급" : b.balance<0 ? "선지급" : "정산"]));
  const groups = [
    { label: "전체", rows },
    { label: "미지급", rows: rows.filter(b => b.balance > 0) },
    { label: "선지급", rows: rows.filter(b => b.balance < 0) },
    { label: "정산", rows: rows.filter(b => b.balance === 0) },
  ];
  const shown = [...(groups.find(g => g.label === status)?.rows ?? rows)];
  if (sort === "high") shown.sort((a,b) => b.balance - a.balance);
  if (sort === "low") shown.sort((a,b) => a.balance - b.balance);
  if (sort === "name") shown.sort((a,b) => a.name.localeCompare(b.name, "ko"));
  if (sort === "last") shown.sort((a,b) => recentFirst(a.lastPurchaseAt,b.lastPurchaseAt));
  if (sort === "paid") shown.sort((a,b) => (b.lastPaidAt || "").localeCompare(a.lastPaidAt || ""));
  return (
    <AdminLayout>
      <div className="flow-page erp-page desk-page desk-supplierbalances">
        <div className="eyebrow">Factory Debt</div>
        <h1 className="desk-title">공장 채무 현황</h1>
        <AdminFold id="AdminSupplierBalances.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">OEM 공급처별 채무(미지급) 현황 · 채무·발주 금액은 <span className="font-medium text-foreground">부가세 포함</span> 기준입니다.</p></AdminFold>

        {isError ? <p role="alert" className="desk-empty">채무를 불러오지 못했습니다. <button onClick={() => void refetch()}>다시 조회</button></p> : <>
        <div className="desk-kpis mb-6">
          <Kpi icon={AlertCircle} label="총 채무" value={isLoading ? "" : won(data?.totalOutstanding ?? 0)} accent loading={isLoading} />
          <Kpi icon={PackagePlus} label="이번 달 발주" value={isLoading ? "" : won(data?.monthPurchased ?? 0)} loading={isLoading} />
          <Kpi icon={ArrowDownToLine} label="이번 달 지급" value={isLoading ? "" : won(data?.monthPaid ?? 0)} loading={isLoading} />
        </div>

        {/* 공급처별 채무 */}
        <Card className="overflow-hidden">
          <div className="desk-directory"><h2>공급처별 채무</h2>
            <input type="search" aria-label="공급처별 채무 검색" placeholder="공급처·담당자·연락처·잔액·날짜"
              value={search} onChange={e => setSearch(e.target.value)} />
            <select className="record-sort" aria-label="공급처 정렬" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="default">기본순</option>
              <option value="high">잔액 높은순</option>
              <option value="low">잔액 낮은순</option>
              <option value="name">공급처명순</option>
              <option value="last">최근 발주순</option>
              <option value="paid">최근 지급순</option>
            </select>
            <ResetFilters active={!!search || status !== "전체" || sort !== "default"} reset={()=>{setSearch(""); setStatus("전체"); setSort("default");}} />
          </div>
          {!isLoading && <div className="desk-tabs">{groups.map(g => (
            <button key={g.label} aria-pressed={status === g.label} onClick={() => setStatus(g.label)}>
              {g.label} {g.rows.length}
            </button>
          ))}</div>}
          {!isLoading && !!shown.length && <BalanceSplit rows={shown} supplier/>}
          {isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : !shown.length ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Factory className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">조건에 맞는 공급처가 없습니다.</p>
            </div>
          ) : (
            <div className="divide-y">
              {shown.map((b) => (
                <button
                  key={b.supplierId}
                  onClick={() => navigate(`/admin/suppliers/${b.supplierId}/ledger`)}
                  className="flex w-full flex-col gap-3 p-4 text-left hover-elevate sm:flex-row sm:items-center sm:justify-between"
                  data-testid={`row-supplier-balance-${b.supplierId}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {b.balance > 0 ? (
                      <Badge variant="outline" className="desk-alert">미지급</Badge>
                    ) : b.balance < 0 ? (
                      <Badge variant="secondary" className="shrink-0 text-[11px]">선지급</Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0 text-[11px]">정산</Badge>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">{b.name}</div>
                      <div className="truncate text-xs text-muted-foreground">담당 {b.contact || "-"} · {b.phone || "-"}</div>
                      <div className="supplier-dates">
                        <span>발주 {won(b.totalPurchased)}</span><span>지급 {won(b.totalPaid)}</span>
                      </div>
                      <div className="supplier-dates">
                        <span>최근 발주 {b.lastPurchaseAt ? fmtDate(b.lastPurchaseAt) : "없음"}</span>
                        <span>최근 지급 {paidDate(b.lastPaidAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[11px] text-muted-foreground">{b.balance < 0 ? "선지급액" : "채무"}</div>
                    <div
                      className={`font-display tabular text-base font-semibold ${
                        b.balance > 0 ? "text-destructive" : b.balance < 0 ? "text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {won(Math.abs(b.balance))}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card></>}
      </div>
    </AdminLayout>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  accent,
  loading,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: boolean;
  loading?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className={`h-4 w-4 ${accent ? "text-destructive" : ""}`} />
        <span className="text-xs">{label}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <div className={`mt-1.5 font-display text-xl font-semibold tabular ${accent ? "text-destructive" : "text-foreground"}`}>
          {value}
        </div>
      )}
    </Card>
  );
}
