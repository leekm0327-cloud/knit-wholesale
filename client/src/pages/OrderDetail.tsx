import { CopyOrderNumber, PartnerFind, PartnerLinks } from "@/components/PartnerFind";
import {CustomerShipping, CustomerOrderState} from '@/components/CustomerShipping';
import type {CustomerShipping as Shipping} from '@shared/shipping';
import { shipsSeparately } from "@shared/direct-ship";
import { SeparateShippingNotice } from "@/components/SeparateShippingNotice";
import "./order-history.css";
import { LoadError } from "@/components/LoadError";
import { fmtDate, won } from "@/lib/format";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { Invoice } from "@/components/Invoice";
import { OrderItemsEditor } from "@/components/OrderItemsEditor";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "@/lib/cart";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { reorderItems } from "@/lib/reorder";
import type { Order, Product } from "@shared/schema";
import { ArrowLeft, Pencil, XCircle, FileText, Loader2, RotateCcw } from "lucide-react";

import { readLines, missingDocument } from "@/lib/documentData";

export default function OrderDetail() {
  const [, params] = useRoute("/orders/:id");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const id = params?.id;

  const { data: order, isLoading, isError, error, refetch } = useQuery<Order & {shipping?:Shipping|null}>({
    queryKey: ["/api/orders", id],
    enabled: !!id, refetchInterval: 15000, refetchOnWindowFocus: true, staleTime: 0,
  });

  // #2 이전 주문 다시 담기 — 현재 상품 정보(가격/품절) 기준으로 담기 위해 상품 목록 조회
  const { data: products, isFetching: productsFetching, isError: productsError, refetch: retryProducts } = useQuery<Product[]>({ queryKey: ["/api/products"], staleTime: 0 });
  const { add, setReorderNotice } = useCart();
  const reordering = useRef(false);

  const lines = order ? readLines(order.items) : [];
  const [reorderError, setReorderError] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // #2 이전 주문 품목을 장바구니에 다시 담기 (카탈로그의 '지난 주문 그대로 담기'와 같은 규칙)
  function reorder() {
    if (!order || isError || productsFetching || productsError || !products || reordering.current) return;
    reordering.current = true;
    const r = reorderItems(order, products, add);
    setReorderError("");
    if (!r || r.added === 0) {
      reordering.current = false;
      setReorderError(r?.skipped.join(" / ") || "주문 품목을 읽을 수 없습니다.");
      return;
    }
    setReorderNotice({ ...r, orderNo: order.orderNo });
    navigate("/cart");
  }

  async function doCancel() {
    if (!id) return;
    setCancelling(true);
    try {
      await apiRequest("POST", `/api/orders/${id}/cancel`, {});
      queryClient.invalidateQueries({ queryKey: ["/api/orders", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/orders/mine"] });
      toast({ title: "주문이 취소되었습니다." });
      setConfirmCancel(false);
    } catch (err: any) {
      toast({ title: "취소 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="partner-editorial order-history order-detail min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="partner-detail-actions mb-5 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => navigate("/orders")}
            className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            data-testid="link-back-orders"
          >
            <ArrowLeft className="h-4 w-4" /> 주문 내역
          </button>
          {order && !isError && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={reorder}
                disabled={!lines.length || productsFetching || productsError || !products}
                data-testid="button-reorder"
              >
                <RotateCcw className="mr-1.5 h-4 w-4" /> {productsFetching ? "상품 정보 확인 중" : "이 주문 다시 담기"}
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate(`/invoice/${order.id}`)}
                data-testid="button-view-invoice"
              >
                <FileText className="mr-1.5 h-4 w-4" /> 거래명세서 보기
              </Button>
            </div>
          )}
        </div>

        {isLoading ? (
          <p role="status" className="py-8 text-sm text-muted-foreground">주문 정보를 불러오고 있습니다.</p>
        ) : missingDocument(error) || (!order && !isError) ? (
          <LoadError compact title="주문을 찾을 수 없습니다." description="주문 내역에서 주문번호를 확인해 주세요." />
        ) : isError || !order ? (
          <LoadError compact onRetry={() => refetch()} title="주문을 불러오지 못했습니다." />
        ) : (
          <>
            {reorderError && <p className="reorder-error" role="alert">{reorderError}</p>}
            {productsError && <div className="reorder-error" role="alert">상품 정보를 불러오지 못했습니다. 다시 담기는 잠시 사용할 수 없습니다.<button disabled={productsFetching} data-testid="button-retry-products" onClick={() => retryProducts()}>다시 시도</button></div>}
            <section className="order-summary mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="partner-order-number font-display text-base font-semibold tabular text-foreground">{order.orderNo}</h1>
                  <CustomerOrderState status={order.status} shipping={order.shipping} sample={order.isSample === 1} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {fmtDate(order.createdAt)} · 합계 {won(order.totalAmount)}
                  {order.desiredDate ? ` · 희망 배송일 ${order.desiredDate}` : ""}
                </p>
                {!editing && <CopyOrderNumber key={order.orderNo} value={order.orderNo} />}
              </div>

              {/* pending 상태일 때만 수정/취소 버튼 노출 */}
              {order.status === "pending" && !editing && (
                <div className="flex gap-2">
                  <Button variant="outline" disabled={!lines.length} onClick={() => setEditing(true)} data-testid="button-edit-order">
                    <Pencil className="mr-1.5 h-4 w-4" /> 주문 수정
                  </Button>
                  <Button
                    variant="outline"
                    className="text-destructive"
                    onClick={() => setConfirmCancel(true)}
                    data-testid="button-cancel-order"
                  >
                    <XCircle className="mr-1.5 h-4 w-4" /> 주문 취소
                  </Button>
                </div>
              )}
            </section>

            {!editing && <PartnerLinks label="주문 상세 바로가기" links={[
              ["placed-lines","주문 상품"],["placed-invoice","배송지·요청사항·명세서"]
            ]}/>}
            <CustomerShipping shipping={order.shipping} />
            {!order.shipping && order.status !== "cancelled" && <p className="mb-5 text-sm text-muted-foreground">
              {order.status === "pending" ? "주문을 받았습니다. 준비가 시작되기 전까지 주문 내역을 수정하거나 취소할 수 있습니다." : "배송 정보가 등록되면 이곳에서 확인할 수 있습니다."}
            </p>}
            {order.status !== "cancelled" && shipsSeparately(lines) && <div className="mb-5"><SeparateShippingNotice /></div>}
            {editing ? (
              <OrderItemsEditor
                order={order}
                mode="customer"
                onDone={() => setEditing(false)}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <div>
                <section id="placed-lines" tabIndex={-1} className="order-quick" aria-label="주문 상품">
                  <h2>주문 상품 {lines.length > 0 && `${lines.length}품목`} <span className="text-xs text-muted-foreground">· 공급가 기준</span></h2>
                  {!lines.length && <p role="alert">품목 정보를 확인할 수 없습니다. 주문번호와 함께 문의해 주세요.</p>}
                  {lines.length >= 4 && <PartnerFind label="주문 상품 찾기" placeholder="품목명·금액으로 찾기"
                    rows={lines.map((it,i)=>({id:"placed-line-"+i, fields:[it.name, it.unitPrice, it.amount]}))}/>}
                  {lines.map((it, i) => (
                    <div className="quick-item" id={"placed-line-"+i} tabIndex={-1} key={i}>
                      <span>{it.name}{Number.isFinite(it.unitPrice) && <small>단가 {won(it.unitPrice)}</small>}</span>
                      <strong>{it.qty} EA</strong><span>{won(it.amount)}</span>
                    </div>
                  ))}
                  <div className="quick-total">
                    <span>주문 합계 <span className="text-xs text-muted-foreground">(부가세 포함)</span></span>
                    <strong>{won(order.totalAmount)}</strong>
                  </div>
                  <p>다시 담기는 현재 판매 상품과 적용 단가를 기준으로 합니다.</p>
                </section>
                <details id="placed-invoice" tabIndex={-1} className="invoice-fold">
                  <summary>배송 정보 · 요청사항 · 거래명세서</summary>
                  <Invoice order={order} />
                </details>
              </div>
            )}
          </>
        )}
      </main>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent className="order-cancel-dialog rounded-none shadow-none sm:rounded-none">
          <AlertDialogHeader>
            <AlertDialogTitle>주문을 취소하시겠습니까?</AlertDialogTitle>
            <AlertDialogDescription>
              취소된 주문은 되돌릴 수 없습니다. 계속 진행하시겠습니까?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>닫기</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                doCancel();
              }}
              disabled={cancelling}
              data-testid="button-confirm-cancel"
            >
              {cancelling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              주문 취소
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
