import { PartnerFind, PartnerLinks, goToPartnerItem } from "@/components/PartnerFind";
import { pendingBeans } from "@/lib/pendingBeans";
import { mixShortages } from "@shared/mix-minimum";
import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OrderConfirmation, type OrderQuote } from "@/components/OrderConfirmation";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "@/lib/cart";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg, won, CATEGORY_LABEL } from "@/lib/format";
import type { Order } from "@shared/schema";
import { Plus, Minus, Trash2, ShoppingBag, Loader2, ArrowLeft } from "lucide-react";

export default function Cart() {
  const { items, setQty, remove, clear, supplyAmount, reorderNotice, setReorderNotice, submitUnknown, setSubmitUnknown } = useCart();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [reviewError, setReviewError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const [quickRequest, setQuickRequest] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => { setQuote(null); }, [items, note, quickRequest]);
  useEffect(() => { if (quote) heading.current?.focus({ preventScroll: true }); }, [quote]);


  const vat = Math.round(supplyAmount * 0.1);
  const total = supplyAmount + vat;

  // 카테고리(원두 여부)·상품(최소수량)은 서버 기준을 그대로 따른다.
  const { data: categoryRows } = useQuery<any[]>({ queryKey: ["/api/product-categories"] });
  const { data: productRows } = useQuery<any[]>({ queryKey: ["/api/products"] });
  const beanKeys = new Set(
    (categoryRows && categoryRows.length > 0
      ? categoryRows.filter((c) => c.isBean).map((c) => c.key)
      : ["blend", "decaf", "single", "single_espresso", "single_filter"]),
  );
  const minMap = new Map<number, number>((productRows ?? []).map((p) => [p.id, p.minOrderQty ?? 0]));

  // 오늘(KST) 접수 중인 내 주문 — 서버가 같은 날 주문을 합치므로, 5kg 판정도 합산 기준으로 미리 보여준다.
  // (서버 조건과 동일: pending · 오늘 생성 · 샘플 아님 · 음수 라인 없음)
  const { data: myOrders } = useQuery<Order[]>({ queryKey: ["/api/orders/mine"], staleTime: 0 });
  const { todayPending, existingItems, existingBeanQty } = pendingBeans(myOrders, beanKeys);

  // A-4: 원두 수량 합 최소 5kg(5개) 검증 (원두 = 카테고리 관리의 isBean)
  const beanQty = items
    .filter((i) => beanKeys.has(i.category))
    .reduce((s, i) => s + i.qty, 0);
  const belowMin = beanQty > 0 && beanQty + existingBeanQty < 5;

  const mixShort = mixShortages(categoryRows, items, existingItems);

  // 상품별 최소 주문 수량 위반 목록
  const minViolations = items
    .map((i) => ({ productId: i.productId, name: i.name, qty: i.qty, min: minMap.get((i as any).productId) ?? 0 }))
    .filter((v) => v.min > 0 && v.qty > 0 && v.qty < v.min);

  function payload(reviewItems = items) {
    return { items: reviewItems.map(i => ({ ...i, amount: i.unitPrice * i.qty })), note, quickRequest };
  }

  async function reviewOrder(recheck = false) {
    if (busy.current || !items.length || submitUnknown) return;
    busy.current = true; setLoading(true); setReviewError("");
    try {
      const res = await apiRequest("POST", "/api/orders/preview", payload(recheck && quote ? quote.items : items));
      setQuote(await res.json());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setQuote(null); setReviewError(errMsg(err));
    } finally { busy.current = false; setLoading(false); }
  }

  async function submitOrder() {
    if (busy.current || !quote || quote.missingAddress || quote.priceChanges.length || submitUnknown) return;
    busy.current = true;
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/orders", {
        ...payload(quote.items), confirmationRevision: quote.revision,
      });
      const result = await res.json();
      clear();
      // 주문 내역·잔액·상품 캐시는 staleTime Infinity 라서 직접 무효화하지 않으면 새 주문이 목록에 안 보인다.
      queryClient.invalidateQueries({ queryKey: ["/api/orders/mine"] });
      queryClient.invalidateQueries({ queryKey: ["/api/account/ledger"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      if (result.merged) {
        toast({
          title: "주문에 추가되었습니다",
          description: `오늘 접수 중인 주문 ${result.orderNo ?? `#${result.orderId}`}에 합쳐졌습니다. 요청사항과 퀵 요청도 그 주문에 반영됩니다.`,
        });
      }
      navigate(`/invoice/${result.id ?? result.orderId}`);
    } catch (err: any) {
      setQuote(null);
      const rejected = /^4\d{2}:/.test(String(err?.message ?? ""));
      if (!rejected) {
        setSubmitUnknown(true);
        queryClient.invalidateQueries({ queryKey: ["/api/orders/mine"] });
        setReviewError("");
        return;
      }
      setReviewError(errMsg(err));
      toast({ title: "주문을 다시 확인해 주세요", description: errMsg(err), variant: "destructive" });
    } finally {
      busy.current = false; setLoading(false);
    }
  }

  return (
    <div className="partner-editorial partner-cart min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-10 sm:py-10">
        <div className="partner-steps">
          <button
            onClick={() => navigate("/catalog")}
            className="mb-5 flex min-h-11 items-center gap-1.5 font-ui text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
            data-testid="link-back-catalog"
          >
            <ArrowLeft className="h-4 w-4" /> 상품 선택
          </button>
          <span aria-current={!quote ? "step" : undefined}>장바구니</span>
          <span aria-hidden="true">›</span>
          <span aria-current={quote ? "step" : undefined}>최종 확인</span>
        </div>
        <div className="partner-pagehead">
          <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-medium tracking-tight text-foreground">{quote ? "주문 최종 확인" : "장바구니"}</h1>
          <p>{quote ? "배송지와 부가세가 포함된 최종 금액을 확인하세요." : "담은 품목의 수량과 단가를 확인하세요."}</p>
        </div>
        {!!items.length && !submitUnknown && (
          <button type="button" className="partner-jump" onClick={() => goToPartnerItem("cart-overview")}>
            <span>{quote ? (quote.mergeOrderNo ? "합산 최종 금액" : "최종 금액") : `${items.length}품목 · 예상 합계`}</span>
            <strong>{won(quote ? quote.totalAmount : total)} ↓</strong>
          </button>
        )}
        {(reviewError || submitUnknown) && <div role="alert" className="partner-review-error mb-6 border-t border-border pt-4 text-sm text-destructive break-keep">
          <p>{submitUnknown ? "주문 접수 결과를 확인하지 못했습니다. 중복 주문을 막기 위해 주문 내역을 먼저 확인해 주세요." : reviewError}</p>
          {submitUnknown && <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate("/orders")}>주문 내역 먼저 확인</Button>
            <Button variant="outline" onClick={() => { setSubmitUnknown(false); setReviewError(""); }}>접수 내역이 없는 것을 확인했어요</Button>
          </div>}
        </div>}
        {reorderNotice && <section className="mb-5 border-y border-border py-4 text-sm text-foreground" aria-labelledby="reorder-notice-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="reorder-notice-heading" className="font-semibold">{reorderNotice.orderNo}에서 {reorderNotice.added}개 품목을 다시 담았어요</h2>
            <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setReorderNotice(null)}>안내 닫기</button>
          </div>
          <p>기존 장바구니에 있던 같은 상품은 수량을 더했어요. 주문 전 수량과 최신 단가를 확인해 주세요.</p>
          {reorderNotice.skipped.length > 0 && <div className="mt-3"><strong>담기지 않은 품목</strong><ul className="list-disc pl-5">{reorderNotice.skipped.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
          {reorderNotice.changed.length > 0 && <div className="mt-3"><strong>지난 주문과 다른 단가</strong><ul className="list-disc pl-5">{reorderNotice.changed.map((item, i) => <li key={i}>{item.name}: {won(item.before)} → {won(item.after)}</li>)}</ul></div>}
        </section>}

        {items.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-16 text-center">
            <ShoppingBag className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">장바구니가 비어 있습니다.</p>
            <Button onClick={() => navigate("/catalog")} data-testid="button-go-catalog">
              상품 보러가기
            </Button>
          </Card>
        ) : quote ? (
          <OrderConfirmation quote={quote} loading={loading} onBack={() => setQuote(null)} onConfirm={submitOrder}
            onRecheck={() => reviewOrder(true)} onAccount={() => navigate("/account")} />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
            {/* 품목 리스트 */}
            <div className="space-y-3">
              {items.length > 1 && <PartnerLinks label="장바구니 바로가기" links={[
                ["cart-line-"+items[0].productId,"담은 품목"],["note","요청사항"],["cart-overview","주문 요약"]
              ]}/>}
              {items.length >= 4 && <PartnerFind label="담은 품목 찾기" placeholder="품목명·분류로 찾기"
                rows={items.map(i=>({id:"cart-line-"+i.productId,fields:[i.name,CATEGORY_LABEL[i.category]]}))}
                hint="품목의 위치만 찾습니다. 수량과 합계는 그대로 유지됩니다."/>}
              {items.map((i) => (
                <Card
                  key={i.productId}
                  id={`cart-line-${i.productId}`} tabIndex={-1}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                  data-testid={`row-cart-${i.productId}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{i.name}</span>
                      <span className="shrink-0 py-0.5 font-ui text-xs tracking-wide text-muted-foreground">
                        {CATEGORY_LABEL[i.category]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      단가 {won(i.unitPrice)}
                      {minViolations.some(v => v.productId === i.productId) && (
                        <p className="partner-warning">최소 {minMap.get(i.productId)} EA · {(minMap.get(i.productId) ?? 0) - i.qty} EA 더 필요</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="partner-stepper flex items-center border-b border-border">
                      <button
                        onClick={() => setQty(i.productId, i.qty - 1)}
                        disabled={i.qty <= 1}
                        className="grid h-11 w-11 place-items-center text-muted-foreground hover-elevate disabled:opacity-40"
                        aria-label={i.name + " 수량 감소"}
                        data-testid={`button-cart-minus-${i.productId}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="knit-qty min-w-8 text-center text-sm font-semibold tabular">{i.qty}</span>
                      <button
                        onClick={() => setQty(i.productId, i.qty + 1)}
                        className="grid h-11 w-11 place-items-center text-muted-foreground hover-elevate disabled:opacity-40"
                        aria-label={i.name + " 수량 증가"}
                        data-testid={`button-cart-plus-${i.productId}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="min-w-0 text-right text-sm font-semibold tabular text-foreground">
                      {won(i.unitPrice * i.qty)}
                    </div>

                    <button
                      onClick={() => remove(i.productId)}
                      className="grid h-11 w-11 shrink-0 place-items-center text-muted-foreground hover-elevate disabled:opacity-40"
                      aria-label={i.name + " 삭제"}
                      data-testid={`button-cart-remove-${i.productId}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              ))}

              <Card className="space-y-4 p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="note" className="text-xs">요청사항</Label>
                  <Textarea
                    id="note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="배송이나 주문 관련 요청사항을 적어 주세요."
                    rows={3}
                    data-testid="input-note"
                  />
                </div>

                {/* 퀵 요청 체크박스 */}
                <div className="space-y-1.5">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={quickRequest}
                      onChange={(e) => setQuickRequest(e.target.checked)}
                      className="h-4 w-4 accent-foreground"
                      data-testid="checkbox-quick-request"
                    />
                    퀵 요청
                  </label>
                  <p className="pl-6 text-[11px] leading-relaxed text-muted-foreground">
                    퀵 비용은 착불로 보내지며, 급하신 경우 확인이 늦어질 수 있으니{" "}
                    <a
                      href="http://pf.kakao.com/_xiLQFG/chat"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      카카오톡 채널
                    </a>
                    로 문의주세요.
                  </p>
                </div>
              </Card>
            </div>

            {/* 요약 */}
            <div>
              <Card id="cart-overview" tabIndex={-1} className="lg:sticky lg:top-24 space-y-4 p-5">
                <h2 className="font-display text-lg font-semibold text-foreground">주문 요약</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>공급가액</span>
                    <span className="tabular text-foreground">{won(supplyAmount)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>부가세 (10%)</span>
                    <span className="tabular text-foreground">{won(vat)}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                    <span className="text-foreground">예상 합계 (부가세 포함)</span>
                    <span className="font-ui tabular text-foreground" data-testid="text-cart-total">{won(total)}</span>
                  </div>
                </div>
                {quickRequest && (
                  <div className="knit-attention border-l-2 border-current px-3 py-2 text-xs">
                    퀵 요청이 선택되었습니다.
                  </div>
                )}
                {todayPending && (
                  <div className="partner-cart-merge border-t border-border pt-3 text-sm" data-testid="text-merge-notice">
                    <strong>오늘 접수한 주문 {todayPending.orderNo}</strong>
                    <p>{existingBeanQty > 0 && `기존 원두 ${existingBeanQty}kg을 포함해 `}주문이 합쳐질 수 있습니다. 최종 확인에서 합산 여부를 확인해 주세요.</p>
                  </div>
                )}
                {belowMin && (
                  <div className="py-2 text-sm text-destructive" data-testid="text-min-order-warning">
                    원두 {beanQty + existingBeanQty}kg{existingBeanQty > 0 ? " (오늘 접수분 포함)" : ""} · 최소 5kg까지 {5 - beanQty - existingBeanQty}kg 더 필요
                    <button type="button" className="block min-h-11 underline underline-offset-4"
                      onClick={() => {
                        const bean = items.find(item => beanKeys.has(item.category));
                        if (bean) document.getElementById(`cart-line-${bean.productId}`)?.focus();
                      }}>원두 수량 수정 ↑</button>
                  </div>
                )}
                {mixShort.map((s) => (
                  <div key={s.key} className="py-2 text-sm text-destructive break-keep" data-testid="text-mix-warning">
                    {s.name} {s.have}개 · 섞어서 {s.min}개까지 {s.need}개 더 필요
                    <button type="button" className="block min-h-11 underline underline-offset-4"
                      onClick={() => document.getElementById(`cart-line-${items.find(i => i.category === s.key)?.productId}`)?.focus()}>수량 수정 ↑</button>
                  </div>
                ))}
                {minViolations.map((v) => (
                  <div key={v.productId} className="py-2 text-sm text-destructive" data-testid="text-min-item-warning">
                    {v.name} · 최소 {v.min} EA
                    <button type="button" className="ml-2 underline underline-offset-4" onClick={() => document.getElementById(`cart-line-${v.productId}`)?.focus()}>수량 수정 ↑</button>
                  </div>
                ))}
                <Button
                  className="w-full"
                  size="lg"
                  onClick={() => reviewOrder()}
                  disabled={loading || submitUnknown}
                  data-testid="button-submit-order"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  주문 최종 확인
                </Button>
                <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                  주문 즉시 거래명세서(인보이스)가 생성되며<br />입금 계좌가 안내됩니다.
                </p>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
