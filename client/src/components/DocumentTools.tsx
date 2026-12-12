import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { StatementDoc, StatementPrintStyle, printStatement, type TransactionResult } from "./StatementDoc";
import { LoadError } from "./LoadError";
import { won } from "@/lib/format";
import "./document-views.css";

type Period = { start: string; end: string };
function monthOf(date: string, offset: number): Period {
  const [y, m] = date.split("-").map(Number);
  const iso = (d: number) => new Date(Date.UTC(y, m - 1 + offset, d)).toISOString().slice(0, 10);
  return { start: iso(1), end: new Date(Date.UTC(y, m + offset, 0)).toISOString().slice(0, 10) };
}

function getPresets() {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const year = today.slice(0, 4);
  return {
    "지난달": monthOf(today, -1),
    "이번 달": monthOf(today, 0),
    "올해": { start: year + "-01-01", end: year + "-12-31" },
  };
}

type Props = { customerId?: never; children?: never } | { customerId: string; children: ReactNode };

export function StatementTools({ customerId, children }: Props) {
  const admin = customerId !== undefined;
  const [presets] = useState(getPresets);
  const [period, setPeriod] = useState(admin ? presets["이번 달"] : presets["지난달"]);
  const { start, end } = period;
  const valid = /^\d{4}-\d\d-\d\d$/.test(start) && /^\d{4}-\d\d-\d\d$/.test(end)
    && start <= end && start >= "0100-01-01";
  const ready = valid && (!admin || !!customerId);
  const params = new URLSearchParams();
  if (customerId) params.set("customerId", customerId);
  params.set("startDate", start);
  params.set("endDate", end);
  const key = params.toString();
  const [applied, setApplied] = useState(admin ? "" : key);
  const current = ready && applied === key;
  const endpoint = admin ? "/api/admin/transactions" : "/api/account/transactions";
  const { data, isFetching, isError, refetch } = useQuery<TransactionResult>({
    queryKey: [endpoint, key],
    enabled: current,
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const res = await fetch(`${endpoint}?${key}`, { credentials: "include", signal });
      if (!res.ok) throw new Error(String(res.status));
      const result: TransactionResult = await res.json();
      if (!result?.customer || result.startDate !== start || result.endDate !== end ||
          (admin && String(result.customer.id) !== customerId) || !Array.isArray(result.orders) ||
          !result.orders.every(order => Array.isArray(order.parsedItems)) ||
          ![result.paidAmount, result.totalAmount].every(Number.isFinite) ||
          (Number.isFinite(result.openingBalance) && !Number.isFinite(result.unpaidAmount))) {
        throw new Error("조회 조건과 거래 내역을 확인해 주세요.");
      }
      return result;
    },
  });

  function search() {
    if (!ready || isFetching) return;
    if (current) void refetch();
    else setApplied(key);
  }

  const result = current && !isFetching && !isError ? data : undefined;
  const base = valid ? start : presets["이번 달"].start;
  const hasOpening = Number.isFinite(result?.openingBalance);
  return (
    <div className="doc-statement">
      <form className="doc-filters no-print" onSubmit={e => { e.preventDefault(); search(); }}>
        {children}
        <div className="doc-presets" role="group" aria-label="조회 기간">
          <button type="button" aria-label="이전 달" disabled={base.startsWith("0100-01")}
            onClick={() => setPeriod(monthOf(base, -1))}><ChevronLeft size={17} /></button>
          {Object.entries(presets).map(([label, value]) => (
            <button type="button" key={label} onClick={() => setPeriod(value)}
              aria-pressed={start === value.start && end === value.end}>{label}</button>
          ))}
          <button type="button" aria-label="다음 달" disabled={base.startsWith("9999-12")}
            onClick={() => setPeriod(monthOf(base, 1))}><ChevronRight size={17} /></button>
        </div>
        <div className="doc-dates">
          <label>시작일
            <input id="statement-start" type="date" value={start} required data-testid="input-start-date"
              onChange={e => setPeriod({ start: e.target.value, end })} />
          </label>
          <label>종료일
            <input id="statement-end" type="date" value={end} required data-testid="input-end-date"
              aria-invalid={!valid} aria-describedby={valid ? undefined : "statement-range-error"}
              onChange={e => setPeriod({ start, end: e.target.value })} />
          </label>
          <button className="doc-button" type="submit" disabled={!ready || isFetching}
            data-testid={admin ? "button-search-transactions" : "button-search-statement"}>
            {isFetching ? "조회 중…" : "조회"}
          </button>
        </div>
        {!valid ? <p id="statement-range-error" className="doc-warning" role="alert">
          {!start || !end ? "시작일과 종료일을 선택해 주세요." : "시작일과 종료일의 순서를 확인해 주세요."}
        </p> : ready && !current && <p role="status">조회 버튼을 눌러 선택한 기간의 내역을 확인하세요.</p>}
      </form>
      {current && (isFetching ? <p className="py-8" role="status">거래 내역을 확인하고 있습니다.</p> :
        !result ? <LoadError compact title="거래 내역을 불러오지 못했습니다." onRetry={search} /> :
        <>
          <div className="doc-result no-print">
            <div className="doc-bar">
              <div>
                <h2>{result.customer.businessName}</h2>
                <p>{start} ~ {end} · 주문 {result.orders.length}건 · 입금 {result.payments?.length ?? 0}건</p>
              </div>
              <button className="doc-button" onClick={() => printStatement(result)} data-testid="button-print-statement">
                <Printer size={16} /> 인쇄 / PDF 저장
              </button>
            </div>
            <dl className="doc-sums">
              <div><dt>기간 초 이월</dt><dd>{hasOpening ? won(result.openingBalance!) : "확인 불가"}</dd></div>
              <div><dt>기간 중 거래</dt><dd>{won(result.totalAmount)}</dd></div>
              <div><dt>기간 중 입금</dt><dd>{won(result.paidAmount)}</dd></div>
              <div><dt>{hasOpening ? result.unpaidAmount < 0 ? "기간 말 과입금" : "기간 말 잔액" : "조회 기간 순액"}</dt>
                <dd>{won(hasOpening ? Math.abs(result.unpaidAmount) : result.totalAmount - result.paidAmount)}</dd></div>
            </dl>
          </div>
          <StatementDoc result={result} />
        </>
      )}
      <StatementPrintStyle />
    </div>
  );
}
