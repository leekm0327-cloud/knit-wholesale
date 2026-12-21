import { BackToSearch, DayIndex } from "@/components/AdminRecords";
import { useTodayTarget } from '@/lib/today-target';
import {OrderTaxLink} from '@/components/OrderTaxLink';
import {BeanOverviewPanel} from '@/components/BeanFlow';
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { adminOrderReviewKey, adminOrderState, effectiveOrderDate, emptyOrderView, filterAdminOrders, kstOrderDate, orderConfirmDescription, orderItems, orderShop, orderViewHref, orderViewParams, readOrderView, type OrderView } from "@/lib/admin-order-view";
import "./admin-order-ux.css";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { ItemPeriodSummary } from "@/components/ItemPeriodSummary";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { won } from "@/lib/format";
import type { Order } from "@shared/schema";
import { CheckCircle2, RotateCcw, Plus, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function AdminOrders() {
  const [, navigate] = useLocation();
  useTodayTarget('orders');
  const { data: orders, isLoading, isError, refetch } = useQuery<Order[]>({
    queryKey: ["/api/admin/orders"],
    refetchInterval: 30000,
  });

  const returnOrder = useRef(new URLSearchParams(window.location.search).get("returnOrder"));
  const [returnNotice, setReturnNotice] = useState("");
  const [view, setView] = useState(() => readOrderView(window.location.search));
  const {query, status: statusFilter, range: dateRange, from: fromDate, to: toDate, quick: quickOnly, sample: sampleOnly} = view;
  const change = (patch: Partial<OrderView>) => {
    returnOrder.current = null;
    setReturnNotice("");
    setView(current => ({ ...current, ...patch }));
  };
  useEffect(() => {
    // Persist filters for refresh/back without adding a history entry per keystroke.
    const url = new URL(window.location.href);
    if (url.hash !== "#/admin/orders") return;
    for (const k of ["orderStatus","orderRange","orderFrom","orderTo","orderSearch","orderQuick","orderSample","fromOrderList","returnOrder"]) url.searchParams.delete(k);
    orderViewParams(view).forEach((value, key) => url.searchParams.set(key, value));
    window.history.replaceState(window.history.state, "", url);
  }, [view]);
  useEffect(() => {
    const restore = () => { if (window.location.hash === "#/admin/orders") setView(readOrderView(window.location.search)); };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<Order | null>(null);
  const toggleLock = useRef(false);
  const dialogReturnFocus = useRef<HTMLButtonElement | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  async function toggleStatus(o: Order) {
    if (toggleLock.current) return;
    toggleLock.current = true;
    const next = o.status === "pending" ? "done" : "pending";
    setTogglingId(o.id);
    try {
      const refreshed = await refetch();
      const latest = refreshed.data?.find(item=>item.id===o.id);
      if (refreshed.isError || !latest || adminOrderReviewKey(latest)!==adminOrderReviewKey(o)) {
        setConfirmation(null);
        toast({variant:"destructive",title:refreshed.isError?"최신 주문을 확인하지 못했습니다.":"주문 검토 내용이 바뀌었습니다.",description:"목록에서 품목·주문 상태를 다시 확인해 주세요."});
        return;
      }
      const response = await apiRequest("PATCH", `/api/admin/orders/${o.id}`, { status: next });
      void queryClient.invalidateQueries({queryKey:["/api/admin/bean-flow"]});
      const updated: Order = await response.json();
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/operations/tasks"] });
      setConfirmation(null);
      toast({
        title: next === "done" ? "주문 접수를 확정했습니다." : "주문을 다시 확인할 상태로 돌렸습니다.",
        description: next === "done" ? (updated.autoPurchaseId ? "공장 발주 기록이 연결되어 있습니다. 실제 출고 여부는 별도로 확인하세요." : "연결된 공장 발주가 없습니다. 주문 상세에서 발주 대상을 확인하세요.") : "이미 등록된 발주·송장과 발송된 알림은 자동 취소되지 않습니다.",
      });
    } catch (e: any) {
      setConfirmation(null);
      void refetch();
      toast({ variant: "destructive", title: "접수 확정 결과를 확인하지 못했습니다.", description: e?.message ?? "목록을 새로 확인한 후 다시 진행하세요." });
    } finally {
      toggleLock.current = false;
      setTogglingId(null);
    }
  }

  // Count within the current period and search, before applying the status.
  const scoped = useMemo(() => filterAdminOrders(orders || [], { ...view, status: "all" }), [orders, view]);
  const filtered = useMemo(() => statusFilter === "all" ? scoped : scoped.filter(o => o.status === statusFilter), [scoped, statusFilter]);
  useEffect(() => {
    const id = returnOrder.current;
    if (id && orders && !isLoading && !isError && !filtered.some(o => String(o.id) === id)) {
      setReturnNotice("확인한 주문이 현재 목록에 없습니다. 조회 조건을 확인해 주세요.");
      returnOrder.current = null;
    }
  }, [orders, filtered, isLoading, isError]);

  // The list may mount after the auth check, even when the order data is cached.
  function restoreOrder(el: HTMLDivElement | null) {
    if (!el || !returnOrder.current) return;
    returnOrder.current = null;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  }
  const pending = scoped.filter(o => o.status === "pending").length;
  const dayOf = (o: Order) => dateRange === "received" ? kstOrderDate(o.createdAt) : effectiveOrderDate(o);
  const counts = new Map<string, number>();
  for (const order of filtered) {
    const day = dayOf(order);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  return (
    <AdminLayout>
      <div className="flow-page mx-auto max-w-5xl admin-order-list">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">Orders</div>
            <h1 id="admin-order-list-title" tabIndex={-1} className="font-display mt-1 text-xl font-semibold text-foreground">주문 관리</h1>
          </div>
          <div className="admin-order-actions"><Button variant="outline" onClick={() => navigate("/admin/roastery-shipping/manage")}>출고할 주문</Button>
          <Button onClick={() => navigate("/admin/orders/new")} data-testid="button-admin-order-new">
            <Plus className="mr-1.5 h-4 w-4" />
            대리 주문 입력
          </Button><OrderTaxLink/></div>
        </div>

        <BeanOverviewPanel/>
        <nav className="flow-links" aria-label="출고와 송장">
          <a href="#/admin/roastery-shipping/partial">부분출고</a>
          <a href="#/admin/roastery-shipping/review">송장 검토</a>
          <a href="#/admin/roastery-shipping/notice">알림톡 확인</a>
          <a href="#/admin/roastery-shipping">로스터리 화면 보기</a>
        </nav>
        <p className="admin-order-hint">접수를 확정한 뒤 송장 등록과 실제 출고를 별도로 확인하세요.</p>

        <div className="admin-order-filters">
          <Input
            type="search"
            id="admin-order-search" aria-label="주문번호, 상품명, 거래처명, 날짜, 금액 검색"
            maxLength={180}
            placeholder="주문번호·상품·거래처·날짜·금액 검색"
            value={query}
            onChange={(e) => change({query:e.target.value})}
            className="admin-order-search"
            data-testid="input-admin-order-search"
          />
          <Select value={statusFilter} onValueChange={(status:OrderView["status"]) => change({status})}>
            <SelectTrigger className="admin-order-select" aria-label="주문 상태" data-testid="select-admin-order-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 상태</SelectItem>
              <SelectItem value="pending">확정 대기</SelectItem>
              <SelectItem value="done">접수 확정</SelectItem>
              <SelectItem value="cancelled" disabled={dateRange === "received"}>취소됨</SelectItem>
            </SelectContent>
          </Select>
          <Select value={dateRange} onValueChange={(range:OrderView["range"]) => change(range === "received" ? {range,from:kstOrderDate(Date.now()),to:"",status:"all"} : {range,from:"",to:""})}>
            <SelectTrigger className="admin-order-select" aria-label="주문 기간" data-testid="select-admin-order-range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 기간</SelectItem>
              <SelectItem value="received">{dateRange === "received" && fromDate !== kstOrderDate(Date.now()) ? `${fromDate || "오늘"} 접수` : "오늘 접수"}</SelectItem>
              <SelectItem value="1w">최근 1주</SelectItem>
              <SelectItem value="1m">최근 1개월</SelectItem>
              <SelectItem value="3m">최근 3개월</SelectItem>
              <SelectItem value="custom">직접 설정</SelectItem>
            </SelectContent>
          </Select>
          {dateRange === "custom" && (
            <div className="admin-order-dates">
              <Input
                type="date"
                aria-label="시작일"
                value={fromDate}
                onChange={(e) => change({from:e.target.value})}
                className="admin-order-date"
                data-testid="input-admin-order-from"
              />
              <span className="text-xs text-muted-foreground">~</span>
              <Input
                type="date"
                aria-label="종료일"
                value={toDate}
                onChange={(e) => change({to:e.target.value})}
                className="admin-order-date"
                data-testid="input-admin-order-to"
              />
            </div>
          )}
          <label className="admin-order-check flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <Checkbox
              checked={quickOnly}
              onCheckedChange={(v) => change({quick:v === true})}
              data-testid="checkbox-quick-only"
            />
            퀵 요청만 보기
          </label>
          <label className="admin-order-check flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <Checkbox
              checked={sampleOnly}
              onCheckedChange={(v) => change({sample:v === true})}
              data-testid="checkbox-sample-only"
            />
            샘플 주문만 보기
          </label>
        </div>

        <div className="admin-order-results">
          {orders && !isError && <button type="button" className="flow-pending" aria-pressed={statusFilter === "pending"}
            onClick={() => change({status: statusFilter === "pending" ? "all" : "pending"})}>확정 대기 {pending}건</button>}
          <span aria-live="polite">{orders && !isError ? `${filtered.length}건 표시${dateRange === "received" ? " · 취소 제외" : ""}` : ""}</span>{orderViewParams(view).size > 0 && <Button variant="ghost" size="sm" onClick={() => change(emptyOrderView)}>필터 초기화</Button>}</div>
        {returnNotice && <p className="record-explain" role="status">{returnNotice}</p>}
        {!isError && <DayIndex prefix="orders-on-" days={Array.from(counts)} label={dateRange === "received" ? "접수일" : "주문일"} />}
        <Card className="overflow-hidden">
          {isError ? <div className="p-5" role="alert">주문을 불러오지 못했습니다. <Button variant="outline" size="sm" onClick={() => refetch()}>다시 시도</Button></div> : isLoading || !orders ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {orders.length === 0 ? "주문 없음" : "조건에 맞는 주문이 없습니다."}
            </div>
          ) : (
            <div className="divide-y">
              {filtered.map((o, index) => {
                const day = dayOf(o);
                const items = orderItems(o);
                const shop = orderShop(o);
                const cancelled = o.status === "cancelled";
                return (
                  <Fragment key={o.id}>
                  {(index === 0 || day !== dayOf(filtered[index - 1])) && (
                    <h2 className="flow-day" id={"orders-on-" + day} tabIndex={-1}>
                      {dateRange === "received" ? "접수일" : "주문일"} <time dateTime={day}>{day.replaceAll("-", ".") || "날짜 미상"}</time>
                      <small>{counts.get(day)}건</small>
                    </h2>
                  )}
                  <div
                    className={`flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between ${cancelled ? "admin-order-cancelled" : ""}`}
                    id={"reviewed-order-" + o.id} tabIndex={-1}
                    ref={returnOrder.current === String(o.id) ? restoreOrder : undefined}
                    data-testid={`row-admin-order-${o.id}`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      {cancelled ? (
                        <Badge className="shrink-0 bg-gray-200 text-[11px] text-gray-500 hover:bg-gray-200">취소됨</Badge>
                      ) : o.status === "done" ? (
                        <Badge variant="secondary" className="shrink-0 text-[11px]">{adminOrderState(o)}</Badge>
                      ) : (
                        <Badge className="admin-order-wait shrink-0 text-[11px]">{adminOrderState(o)}</Badge>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="flow-shop">{shop || "거래처 정보 없음"}</strong>
                          <span className="text-sm tabular text-muted-foreground">{o.orderNo}</span>
                          {o.quickRequest === 1 && (
                            <Badge variant="outline" className="shrink-0 border-foreground text-[10px] text-foreground">퀵</Badge>
                          )}
                          {o.desiredDate && (
                            <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">희망 {o.desiredDate.slice(5).replace("-", "/")}</Badge>
                          )}
                          {o.isSample === 1 && (
                            <Badge className="shrink-0 bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">샘플</Badge>
                          )}
                          {/* 이카운트 판매전표 전송 상태 — 세금계산서 일괄 발행 전에 빠진 건을 찾기 위한 표시.
                              접수 상태에서는 아직 보낼 단계가 아니라 '미전송'을 굳이 띄우지 않는다. */}

                        </div>
                        <div className="flow-items">
                          {items[0]?.name || "품목 확인 필요"}{items[0]?.qty != null && <b> × {items[0].qty}</b>}
                          {items.length > 1 ? ` 외 ${items.length - 1}개 품목` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      <span className="text-sm font-semibold tabular text-foreground">{won(o.totalAmount)}</span>
                      {!cancelled && (
                        <Button
                          variant={o.status === "pending" ? "default" : "ghost"}
                          size="sm"
                          onClick={e => { dialogReturnFocus.current=e.currentTarget; setConfirmation(o); }}
                          disabled={togglingId !== null}
                          data-testid={`button-admin-toggle-${o.id}`}
                          aria-label={o.status === "pending" ? `${o.orderNo} 접수 확정` : `${o.orderNo} 접수 대기로 되돌리기`}
                        >
                          {togglingId === o.id ? <Loader2 className="h-4 w-4 animate-spin" /> : o.status === "pending" ? <CheckCircle2 className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                          {o.status === "pending" ? "접수 확정" : "확정 되돌리기"}
                        </Button>
                      )}
                      <Button asChild variant="outline" size="sm"><a href={orderViewHref(view,o.id)} aria-label={`${o.orderNo} 상세`} data-testid={`button-admin-detail-${o.id}`}>상세</a></Button>
                    </div>
                  </div>
                  </Fragment>
                );
              })}
            </div>
          )}
        </Card>
        <BackToSearch target="admin-order-search" visible={!isError && filtered.length >= 5} />
        <details className="admin-order-rollup"><summary>기간별 품목 집계</summary><ItemPeriodSummary endpoint="/api/admin/orders/item-summary" qtyLabel="주문 수량" amountLabel="주문 금액" /></details>
        <AlertDialog open={!!confirmation} onOpenChange={(open) => { if (!open && !toggleLock.current) setConfirmation(null); }}>
          {confirmation && <AlertDialogContent className="admin-panel admin-order-confirm" onCloseAutoFocus={e=>{
            e.preventDefault();
            if (dialogReturnFocus.current?.isConnected) dialogReturnFocus.current.focus();
            else document.getElementById("admin-order-list-title")?.focus();
          }}>
            <AlertDialogHeader className="panel-head"><AlertDialogTitle>{confirmation.status === "pending" ? "이 주문의 접수를 확정할까요?" : "접수 확정을 되돌릴까요?"}</AlertDialogTitle>
              <AlertDialogDescription>{orderConfirmDescription(confirmation)}</AlertDialogDescription></AlertDialogHeader>
            <div className="admin-order-receipt"><strong>{orderShop(confirmation) || "거래처 정보 없음"}</strong><span>{confirmation.orderNo} · {won(confirmation.totalAmount)}</span>
              <ul>{orderItems(confirmation).map((item,index)=><li key={index}>{item.name} <b>× {item.qty}</b></li>)}</ul>
              {confirmation.note && <p>거래처 요청: {confirmation.note}</p>}{confirmation.quickRequest===1&&<p>퀵 배송 요청</p>}{confirmation.desiredDate&&<p>희망 납품일 {confirmation.desiredDate}</p>}
            </div>
            <AlertDialogFooter className="panel-actions"><AlertDialogCancel disabled={togglingId !== null}>닫기</AlertDialogCancel><Button disabled={togglingId !== null} onClick={() => toggleStatus(confirmation)}>{togglingId !== null ? "확인 중…" : confirmation.status === "pending" ? "주문 접수 확정" : "확정 되돌리기"}</Button></AlertDialogFooter>
          </AlertDialogContent>}
        </AlertDialog>
      </div>
    </AdminLayout>
  );
}
