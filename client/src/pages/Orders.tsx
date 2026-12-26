import { usePartnerLists, useReturnFocus } from "@/components/PartnerLists";
import { partnerSearch } from "@/components/PartnerFind";
import { readLines } from "@/lib/documentData";
import { CustomerShipping, CustomerOrderState, customerOrderState, visibleTracking } from '@/components/CustomerShipping';
import type {CustomerShipping as Shipping} from '@shared/shipping';
import "./order-history.css";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { won, fmtDate } from "@/lib/format";
import { shipsSeparately } from "@shared/direct-ship";
import type { Order } from "@shared/schema";
import { FileText, ClipboardList } from "lucide-react";

const DAY = 1000 * 60 * 60 * 24;

export default function Orders() {
  const [, navigate] = useLocation();
  const { data: orders, isLoading, isError, refetch } = useQuery<(Order & {shipping?:Shipping|null})[]>({ refetchInterval: 15000, refetchOnWindowFocus: true, staleTime: 0, queryKey: ["/api/orders/mine"] });

  const lists = usePartnerLists();
  const [saved] = useState(() => lists.orders);
  const [withTracking, setWithTracking] = useState(saved?.withTracking ?? false);
  const [query, setQuery] = useState(saved?.query ?? "");
  const [statusFilter, setStatusFilter] = useState(saved?.statusFilter ?? "all");
  const [dateRange, setDateRange] = useState(saved?.dateRange ?? "all");
  const [fromDate, setFromDate] = useState(saved?.fromDate ?? "");
  const [toDate, setToDate] = useState(saved?.toDate ?? "");

  useReturnFocus(saved && (saved.invoice ? "invoice-" : "order-") + saved.order, !isLoading && !isError);
  function openOrder(order: number, invoice: boolean) {
    lists.orders = { query, withTracking, statusFilter, dateRange, fromDate, toDate, order, invoice };
    navigate((invoice ? "/invoice/" : "/orders/") + order);
  }
  const filtered = useMemo(() => {
    if (!orders) return [];
    const matches = partnerSearch(query);
    const now = Date.now();
    return orders.filter((o) => {
      const numbers = visibleTracking(o.shipping).filter(Boolean);
      if (withTracking && !numbers.length) return false;
      if (query.trim() && !matches([
        o.orderNo, fmtDate(o.createdAt), won(o.totalAmount),
        ...readLines(o.items).map(it => it.name), ...numbers,
      ])) return false;
      // 상태
      if (statusFilter !== "all" && customerOrderState(o.status, o.shipping, o.isSample === 1).key !== statusFilter) return false;
      // 기간
      if (dateRange === "1w" && o.createdAt < now - 7 * DAY) return false;
      if (dateRange === "1m" && o.createdAt < now - 30 * DAY) return false;
      if (dateRange === "3m" && o.createdAt < now - 90 * DAY) return false;
      if (dateRange === "custom") {
        if (fromDate) {
          const fromTs = new Date(fromDate + "T00:00:00+09:00").getTime();
          if (!Number.isNaN(fromTs) && o.createdAt < fromTs) return false;
        }
        if (toDate) {
          const toTs = new Date(toDate + "T23:59:59.999+09:00").getTime();
          if (!Number.isNaN(toTs) && o.createdAt > toTs) return false;
        }
      }
      return true;
    });
  }, [orders, query, statusFilter, dateRange, fromDate, toDate, withTracking]);

  const hasFilters = withTracking || !!query.trim() || statusFilter !== "all" || dateRange !== "all";
  const invalidDates = dateRange === "custom" && fromDate && toDate && fromDate > toDate;
  function resetFilters() {
    setQuery("");
    setWithTracking(false);
    setStatusFilter("all");
    setDateRange("all");
    setFromDate("");
    setToDate("");
  }
  const hasOrders = !!orders && orders.length > 0;

  return (
    <div className="partner-editorial order-history min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="partner-pagehead">
          <p className="partner-kicker">KNIT COFFEE / ORDERS</p>
          <h1 className="font-display mt-1 text-xl font-semibold text-foreground">주문 내역</h1>
          <p>발주한 상품과 출고 상태를 한곳에서 확인하세요.</p>
        </div>

        {hasOrders && (
          <div className="partner-order-filters mb-4 flex flex-wrap items-center gap-2">
            <Input
              aria-label="주문번호, 상품명, 송장번호, 주문일 또는 합계 검색"
              type="search"
              placeholder="주문번호·상품·송장·날짜·합계 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="max-w-xs"
              data-testid="input-order-search"
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36" aria-label="주문 상태 필터" data-testid="select-order-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체 상태</SelectItem>
                <SelectItem value="pending">접수됨</SelectItem>
                <SelectItem value="preparing">출고 준비 중</SelectItem>
                <SelectItem value="tracking">송장 등록</SelectItem>
                <SelectItem value="partial">부분 출고</SelectItem>
                <SelectItem value="dispatched">출고 등록·발송 확인</SelectItem>
                <SelectItem value="review">배송 정보 확인 중</SelectItem>
                <SelectItem value="cancelled">취소됨</SelectItem>
              </SelectContent>
            </Select>
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="w-36" aria-label="주문 기간 필터" data-testid="select-order-range">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체 기간</SelectItem>
                <SelectItem value="1w">최근 1주</SelectItem>
                <SelectItem value="1m">최근 1개월</SelectItem>
                <SelectItem value="3m">최근 3개월</SelectItem>
                <SelectItem value="custom">직접 설정</SelectItem>
              </SelectContent>
            </Select>
            {dateRange === "custom" && (
              <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:max-w-sm">
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="min-w-0" aria-label="조회 시작일 (한국 시간)"
                  data-testid="input-order-from"
                />
                <span aria-hidden="true" className="text-xs text-muted-foreground">~</span>
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="min-w-0" aria-label="조회 종료일 (한국 시간)"
                  data-testid="input-order-to"
                />
              </div>
            )}
          </div>
        )}

        {hasOrders && !isError && (
          <div className="partner-results">
            <label className="partner-check"><input type="checkbox" checked={withTracking}
              onChange={e=>setWithTracking(e.target.checked)}/>송장 있는 주문만</label>
            <span role="status">{invalidDates ? "기간 확인 필요" : hasFilters ? `검색 결과 ${filtered.length}건 / 전체 ${orders.length}건` : `전체 ${orders.length}건`}</span>
            {hasFilters && <button type="button" onClick={resetFilters}>조건 초기화</button>}
            <button type="button" onClick={() => navigate("/statement")}>거래내역서 →</button>
          </div>
        )}
        {invalidDates && <p role="alert" className="mb-4 text-sm text-destructive">조회 시작일은 종료일보다 늦을 수 없습니다.</p>}

        {isLoading ? (
          <p role="status" className="py-8 text-sm text-muted-foreground">주문 내역을 불러오고 있습니다.</p>
        ) : isError ? (
          <LoadError compact onRetry={() => refetch()} title="주문 내역을 불러오지 못했습니다." />
        ) : !hasOrders ? (
          <section className="flex flex-col items-center gap-3 py-16 text-center">
            <ClipboardList className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">아직 주문 내역이 없습니다.</p>
            <Button onClick={() => navigate("/catalog")}>상품 보러가기</Button>
          </section>
        ) : invalidDates ? null : filtered.length === 0 ? (
          <section className="flex flex-col items-center gap-3 py-16 text-center">
            <ClipboardList className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">조건에 맞는 주문이 없습니다.</p>
            <Button variant="outline" onClick={resetFilters}>전체 주문 보기</Button>
          </section>
        ) : (
          <div className="partner-order-list">
            <div className="partner-order-legend" aria-hidden="true"><span>주문일 · 상태</span><span>주문 품목</span><span>합계</span><span></span></div>
            {filtered.map((o) => {
              const items = readLines(o.items);
              return (
                <section
                  key={o.id}
                  className="order-entry flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                  data-testid={`row-order-${o.id}`}
                >
                  <div className="min-w-0 order-entry-content"><div className="order-date">{fmtDate(o.createdAt)}</div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-semibold tabular text-foreground">
                        {o.orderNo}
                      </span>
                      <CustomerOrderState status={o.status} shipping={o.shipping} sample={o.isSample === 1} />
                    </div>
                    <CustomerShipping shipping={o.shipping} compact /><div className="order-lines">{!items.length && <p>품목 정보 확인 필요</p>}{items.map((it,i)=><div key={i}><span>{it.name}</span><strong>{it.qty} EA</strong></div>)}{o.status !== "cancelled" && shipsSeparately(items) && <p className="text-xs text-muted-foreground" data-testid={`text-separate-${o.id}`}>차는 따로 보내 드립니다.</p>}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      합계 <span className="font-medium text-foreground">{won(o.totalAmount)}</span>
                    </div>
                  </div>
                  <div className="doc-order-actions">
                    <Button variant="outline" id={"order-" + o.id} onClick={() => openOrder(o.id, false)}
                      data-testid={`button-view-order-${o.id}`}>주문 상세</Button>
                    <Button variant="outline" id={"invoice-" + o.id} onClick={() => openOrder(o.id, true)}
                      data-testid={`button-invoice-${o.id}`}>
                      <FileText size={15} /> 거래명세서
                    </Button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
