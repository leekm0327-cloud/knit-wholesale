import { AdminFold } from "@/components/AdminFold";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatementDoc, StatementPrintStyle, printStatement, type TransactionResult } from "@/components/StatementDoc";
import type { PublicCustomer } from "@shared/schema";
import { Printer } from "lucide-react";
import "./admin-receivables.css";

// 날짜 헬퍼
function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getPresets() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  // 이번달
  const thisMonthStart = new Date(y, m, 1);
  const thisMonthEnd = new Date(y, m + 1, 0);

  // 지난달
  const lastMonthStart = new Date(y, m - 1, 1);
  const lastMonthEnd = new Date(y, m, 0);

  // 올해
  const yearStart = new Date(y, 0, 1);
  const yearEnd = new Date(y, 11, 31);

  return {
    thisMonth: { start: toDateStr(thisMonthStart), end: toDateStr(thisMonthEnd), label: "이번 달" },
    lastMonth: { start: toDateStr(lastMonthStart), end: toDateStr(lastMonthEnd), label: "지난달" },
    thisYear: { start: toDateStr(yearStart), end: toDateStr(yearEnd), label: "올해" },
  };
}

export default function AdminTransactions() {
  const presets = useMemo(() => getPresets(), []);

  const [customerId, setCustomerId] = useState(() => {
    const selected = window.history.state?.statementCustomerId;
    return Number.isSafeInteger(selected) && selected > 0 ? String(selected) : "";
  });
  const [startDate, setStartDate] = useState(presets.thisMonth.start);
  const [endDate, setEndDate] = useState(presets.thisMonth.end);
  const [queryKey, setQueryKey] = useState<string | null>(null);

  const { data: customers, isLoading: customersLoading, isError: customerError, refetch: reloadCustomers } = useQuery<PublicCustomer[]>({
    queryKey: ["/api/admin/customers"],
  });

  const invalidRange = !!startDate && !!endDate && startDate > endDate;
  const ready = !!startDate && !!endDate && !invalidRange && customers?.some(c => String(c.id) === customerId);
  const selection = `${customerId}_${startDate}_${endDate}`;
  const current = ready && queryKey === selection ? queryKey : null;

  const { data: result, isFetching, isError, refetch } = useQuery<TransactionResult>({
    queryKey: ["/api/admin/transactions", current],
    queryFn: async () => {
      const res = await fetch(`/api/admin/transactions?customerId=${customerId}&startDate=${startDate}&endDate=${endDate}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any)?.message ?? "조회 실패");
      }
      return res.json();
    },
    enabled: current != null,
    retry: false,
  });

  function applyPreset(preset: { start: string; end: string }) {
    setStartDate(preset.start);
    setEndDate(preset.end);
  }

  function search() {
    if (!ready || isFetching) return;
    if (current) void refetch();
    else setQueryKey(selection);
  }

  return (
    <AdminLayout>
      <div className="erp-page ar-page">
        <div className="print:hidden">
          <div className="eyebrow">Transactions</div>
          <h1>거래내역서</h1>
          <AdminFold id="AdminTransactions.tsx-intro-0"><p>거래처와 기간을 선택해 내역을 조회하고 PDF로 저장할 수 있습니다.</p></AdminFold>
          <form className="ar-statement" onSubmit={e => { e.preventDefault(); search(); }}>
            <div className="ar-select">
              <Label htmlFor="statement-customer">거래처</Label>
              {customersLoading ? <Skeleton className="h-9 w-full" /> : customerError ? (
                <p role="alert">목록을 불러오지 못했습니다. <button type="button" onClick={() => reloadCustomers()}>다시 시도</button></p>
              ) : (
                <select id="statement-customer" data-testid="select-customer" value={customerId} required
                  onChange={e => setCustomerId(e.target.value)}>
                  <option value="">거래처 선택</option>
                  {(customers ?? []).map(c => <option key={c.id} value={c.id}>{c.businessName}</option>)}
                </select>
              )}
            </div>
            <div>
              <Label htmlFor="statement-start">시작일</Label>
              <Input id="statement-start" type="date" value={startDate} required data-testid="input-start-date"
                onChange={e => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="statement-end">종료일</Label>
              <Input id="statement-end" type="date" value={endDate} required data-testid="input-end-date"
                aria-invalid={invalidRange} aria-describedby={invalidRange ? "statement-range-error" : undefined}
                onChange={e => setEndDate(e.target.value)} />
            </div>
            <div className="ar-tabs" role="group" aria-label="조회 기간">
              {Object.values(presets).map(p => (
                <button type="button" key={p.label} onClick={() => applyPreset(p)}
                  aria-pressed={startDate === p.start && endDate === p.end}>{p.label}</button>
              ))}
            </div>
            <Button type="submit" disabled={!ready || isFetching} data-testid="button-search-transactions">
              {isFetching ? "조회 중…" : "조회"}
            </Button>
            {invalidRange && <p role="alert" id="statement-range-error" data-due="true">종료일을 시작일과 같거나 늦게 설정해 주세요.</p>}
          </form>
        </div>
        {current && (isFetching ? (
          <Skeleton className="h-32 w-full" />
        ) : isError || !result ? (
          <p className="ar-message" role="alert">거래 내역을 불러오지 못했습니다. <button onClick={search}>다시 시도</button></p>
        ) : (
          <>
            <div className="print:hidden">
              <div className="ar-heading ar-report">
                <div><h2>{result.customer.businessName}</h2><p>{result.startDate} ~ {result.endDate}</p></div>
                <Button variant="outline" onClick={() => printStatement(result)}><Printer />인쇄 / PDF</Button>
              </div>
            </div>
            <StatementDoc result={result} />
          </>
        ))}
      </div>
      <StatementPrintStyle />
    </AdminLayout>
  );
}
