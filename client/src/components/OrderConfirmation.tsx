import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { won } from "@/lib/format";
import { shipsSeparately } from "@shared/direct-ship";
import { SeparateShippingNotice } from "@/components/SeparateShippingNotice";
import type { confirmCustomerOrder } from "../../../server/order-confirmation";

export type OrderQuote = ReturnType<typeof confirmCustomerOrder>["quote"];

export function OrderConfirmation({ quote, loading, onBack, onConfirm, onRecheck, onAccount }: {
  quote: OrderQuote; loading: boolean; onBack: () => void; onConfirm: () => void;
  onRecheck: () => void; onAccount: () => void;
}) {
  const merge = quote.mergeSummary;
  const finalQuick = quote.quickRequest === 1;
  const addressChanged = merge?.previousAddress != null && merge.previousAddress.trim() !== quote.delivery.defaultAddress.trim();
  const quickChanged = !!merge && merge.previousQuick !== finalQuick;
  const noteChanged = !!merge && merge.previousNote !== quote.note;
  return <div className="grid grid-cols-1 gap-6 break-keep lg:grid-cols-[1fr_320px]" data-testid="order-confirmation">
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        {quote.mergeOrderNo && <p className="partner-merge">기존 주문 {quote.mergeOrderNo}에 추가됩니다.</p>}
        <h2 className="mb-2 text-base font-semibold">{merge ? "이번에 추가할 상품" : "주문할 상품"}</h2>
        {quote.items.map(i => <div key={i.productId} className="flex items-center justify-between gap-4 border-b border-border py-5 last:border-b-0">
          <div className="min-w-0">
            <h3 className="text-[18px] font-medium">{i.name}</h3>
            <p className="mt-2 text-xs text-muted-foreground">단가 {won(i.unitPrice)} · 공급가 {won(i.amount)}</p>
          </div>
          <span className="knit-qty shrink-0 font-ui text-[21px] font-medium tabular-nums">{i.qty} EA</span>
        </div>)}
        <div className="flex justify-between pt-4 text-sm"><span>{merge ? "추가 수량" : "이번 주문 수량"}</span><span>{quote.items.reduce((s,i)=>s+i.qty,0)} EA</span></div>
      </Card>
      <Card className="space-y-5 p-5 text-sm sm:p-6">
        <div><h2 className="mb-2 font-medium">배송지</h2><p>{quote.delivery.businessName}</p><p className="mt-1 text-muted-foreground">{quote.delivery.defaultAddress || "등록된 배송지가 없습니다."}</p>
          <button className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4" onClick={onAccount}>배송지 수정 →</button></div>
        {shipsSeparately(quote.finalItems) && <SeparateShippingNotice />}
        <div><h2 className="mb-2 font-medium">연락처</h2><p className="text-muted-foreground">{quote.delivery.managerName} · {quote.delivery.phone || "연락처 미등록"}</p></div>
        <div><h2 className="mb-2 font-medium">요청사항</h2><p className="whitespace-pre-wrap text-muted-foreground">{quote.note || "없음"}</p></div>
        <div><h2 className="mb-2 font-medium">수령 방법</h2><p>{finalQuick ? "퀵 요청 · 비용 착불" : "퀵 요청 없음"}</p></div>
        {merge && (addressChanged || quickChanged || noteChanged || merge.previousAddress == null) && <div className="partner-merge-changes space-y-2 border-t border-border pt-4">
          <h2 className="mb-2 font-semibold">기존 주문에도 반영되는 정보</h2>
          {addressChanged && <p><strong>배송지</strong> {merge.previousAddress || "미등록"} → {quote.delivery.defaultAddress || "미등록"}</p>}
          {merge.previousAddress == null && <p>기존 배송지를 비교할 수 없어요. 위 배송지가 합산된 주문에 적용됩니다.</p>}
          {quickChanged && <p><strong>수령 방법</strong> {merge.previousQuick ? "퀵 요청(착불)" : "퀵 요청 없음"} → {finalQuick ? "퀵 요청(착불)" : "퀵 요청 없음"}</p>}
          {noteChanged && <p>위 요청사항이 합산된 주문에 적용됩니다.</p>}
        </div>}
      </Card>
      <button className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" onClick={onBack} disabled={loading}>장바구니 수정</button>
    </div>
    <div><Card id="cart-overview" tabIndex={-1} className="space-y-5 p-5 lg:sticky lg:top-24">
      <h2 className="font-display text-lg font-semibold">{quote.mergeOrderNo ? "기존 주문과 합산" : "최종 주문 요약"}</h2>
      {quote.mergeOrderNo && <div className="space-y-3 text-sm text-foreground">
        <p><strong>{quote.mergeOrderNo}</strong>에 추가됩니다. 새 주문을 따로 만들지 않습니다.</p>
        {merge && <p className="font-semibold tabular-nums">
          {merge.previousBeanQty > 0 || merge.addedBeanQty > 0
            ? <>원두 {merge.previousBeanQty}kg + {merge.addedBeanQty}kg = {merge.previousBeanQty + merge.addedBeanQty}kg</>
            : <>기존 {merge.previousQty}개 + 추가 {merge.addedQty}개 = 총 {quote.totalQty}개</>}
        </p>}
        <details className="border-t border-border pt-1">
          <summary className="min-h-11 cursor-pointer py-3 underline underline-offset-4">기존 주문 품목 보기</summary>
          {quote.existingItems.map((i, n) => <div className="flex justify-between gap-2 py-1 text-xs" key={n}><span>{i.productName ?? i.name}</span><span className="shrink-0">{i.qty}개 · {won(i.amount)}</span></div>)}
        </details>
      </div>}
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between"><dt>총수량{quote.mergeOrderNo ? " (기존 포함)" : ""}</dt><dd>{quote.totalQty}개</dd></div>
        {quote.discountAmount > 0 && <div className="flex justify-between"><dt>기존 할인</dt><dd>−{won(quote.discountAmount)}</dd></div>}
        <div className="flex justify-between"><dt>공급가액</dt><dd>{won(quote.supplyAmount)}</dd></div>
        <div className="flex justify-between"><dt>부가세 (10%)</dt><dd>{won(quote.vat)}</dd></div>
        {merge && <>
          <div className="flex justify-between border-t border-border pt-3"><dt>기존 주문 금액</dt><dd>{won(merge.previousTotal)}</dd></div>
          <div className="flex justify-between"><dt className="partner-delta">이번 추가 금액</dt><dd className="font-semibold">{won(merge.addedAmount)}</dd></div>
        </>}
        <div className="flex justify-between border-t border-border pt-4 text-base font-semibold"><dt>{merge ? "합산 최종 금액" : "최종 금액"}</dt><dd data-testid="confirmation-total">{won(quote.totalAmount)}</dd></div>
      </dl>
      {quote.autoConfirm && <p className="text-sm font-medium leading-relaxed">원두 주문은 접수 후 30초 안에 자동 확정됩니다. 확정 후 변경이나 취소는 니트커피에 문의해 주세요.</p>}
      {quote.missingAddress && <p role="alert" className="text-sm text-destructive">배송지를 등록한 후 주문할 수 있습니다. 내 정보에서 수정해 주세요.</p>}
      {quote.priceChanges.length > 0 && <div role="alert" className="space-y-3 text-sm">
        <p>{quote.priceChanges.join(", ")}의 가격이 변경되었습니다. 표시된 최신 단가와 최종 금액을 다시 확인해 주세요.</p>
        <Button variant="outline" className="w-full" onClick={onRecheck} disabled={loading}>변경된 주문 다시 확인</Button>
      </div>}
      <div className="flex justify-center"><Button className="flex min-h-12 w-full items-center justify-center rounded-none text-center font-ui" size="lg" onClick={onConfirm}
        disabled={loading || quote.missingAddress || quote.priceChanges.length > 0} aria-busy={loading} data-testid="button-confirm-order">{loading ? "확인 중…" : merge ? "기존 주문에 추가" : "이 내용으로 주문"}</Button></div>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">주문 확정 후 거래명세서와 입금 계좌가 안내됩니다.</p>
    </Card></div>
  </div>;
}
