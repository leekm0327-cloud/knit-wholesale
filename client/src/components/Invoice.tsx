import { Wordmark } from "./Logo";
import { SELLER } from "./StatementDoc";
import { won, wonNum, fmtDate, CATEGORY_LABEL } from "@/lib/format";
import type { Order } from "@shared/schema";
import { isCustomerDispatch, shipmentMethodLabel, shipmentTrackingNumbers, type CustomerShipping } from "@shared/shipping";

import { readInvoice } from "@/lib/documentData";
import "./document-views.css";

// 화면 + 인쇄 공용 거래명세서 뷰. 부모가 .print-area 로 감싸서 인쇄.
export function Invoice({ order }: { order: Order & { shipping?: CustomerShipping | null } }) {
  const invoice = readInvoice(order);
  if (!invoice) return <p className="doc-warning" role="alert">품목 또는 거래처 정보를 확인할 수 없어 명세서를 표시하지 못했습니다.</p>;
  const { items, snap } = invoice;
  const cancelled = order.status === "cancelled";
  // 정액 할인 — 공급가액에서 이미 빠진 금액. 명세서에는 '품목 합계 → 할인 → 공급가액' 순으로 보여준다.
  const discount = Math.max(0, order.discountAmount ?? 0);
  const discountLabel = String(order.discountLabel ?? "").trim();

  return (
    <div className="print-card doc-sheet mx-auto w-full max-w-3xl rounded-none border bg-white p-7 text-[#222] sm:p-10">
      {/* 헤더 */}
      <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-6">
        <Wordmark size={32} />
        <div className="text-right">
          <div className="font-display text-lg font-semibold uppercase tracking-wide text-[#222]">
            Invoice
          </div>
          <div className="mt-1 text-xs text-[#777]">{cancelled ? "거래명세서 · 주문 취소" : order.isSample === 1 ? "거래명세서 · 샘플" : "거래명세서"}</div>
        </div>
      </div>

      {/* 발행 정보 — 관리자가 지정한 주문 일자(ecountDate)가 있으면 그 날짜, 없으면 생성일 */}
      <div className="mt-6 grid grid-cols-2 gap-x-8 gap-y-3 text-sm">
        <InfoRow label="주문번호" value={order.orderNo} mono />
        <InfoRow
          label="발행일"
          value={order.ecountDate && order.ecountDate.trim() ? order.ecountDate.replace(/-/g, ".") : fmtDate(order.createdAt)}
        />
        {isCustomerDispatch(order.shipping) ? (
          <div>
            <div className="text-[11px] text-[#777]">{order.shipping.state === "partial_dispatch" ? "부분 출고" : "출고 등록 완료"}</div>
            {order.shipping.consignments.map((delivery, index) => (
              <div key={delivery.id} className="mt-0.5 break-words font-medium">
                {index + 1}차 · {fmtDate(delivery.createdAt)} · {shipmentMethodLabel(delivery)}
                {shipmentTrackingNumbers(delivery).map((number, box, numbers) => (
                  <div className="break-all text-xs tabular-nums" key={number}>{numbers.length > 1 && `상자 ${box + 1} · `}{number}</div>
                ))}
              </div>
            ))}
          </div>
        ) : order.shipping ? (
          (order.shipping.state === "registered" || order.shipping.state === "dispatch_confirmed") &&
            <InfoRow label="송장번호" value={order.shipping.tracking} mono />
        ) : order.trackingNo ? <InfoRow label="송장번호" value={order.trackingNo} mono /> : null}
      </div>

      {/* 공급자 / 거래처 */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Party title="공급자">
          <PartyLine label="상호" value={SELLER.name} />
          <PartyLine label="대표" value={SELLER.ceo} />
          <PartyLine label="주소" value={SELLER.address} />
        </Party>
        <Party title="거래처 (공급받는 자)">
          <PartyLine label="상호" value={snap.businessName} />
          <PartyLine label="담당자" value={snap.managerName} />
          <PartyLine label="연락처" value={snap.phone} />
          <PartyLine label="사업자번호" value={snap.bizRegNo || "-"} />
          <PartyLine label="배송지" value={snap.defaultAddress || "-"} />
        </Party>
      </div>

      {/* 품목표 */}
      <div className="mt-6 overflow-hidden rounded-none border border-[#e5e5e5]">
        <table className="doc-products w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#f5f5f5] text-[#777]">
              <th className="px-3 py-2.5 text-left font-semibold">품목</th>
              <th className="px-2 py-2.5 text-right font-semibold">수량</th>
              <th className="px-2 py-2.5 text-right font-semibold">단가</th>
              <th className="px-3 py-2.5 text-right font-semibold">금액</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={idx} className="border-t border-[#ebebeb]" data-testid={`invoice-row-${idx}`}>
                <td className="px-3 py-2.5">
                  <div className="font-medium text-[#222]">{it.name}</div>
                  <div className="text-[11px] text-[#777]">{CATEGORY_LABEL[it.category]}</div>
                </td>
                <td className="px-2 py-2.5 text-right tabular text-[#444]">{it.qty}</td>
                <td className="px-2 py-2.5 text-right tabular text-[#444]">{wonNum(it.unitPrice)}</td>
                <td className="px-3 py-2.5 text-right tabular font-medium text-[#222]">{wonNum(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 합계 */}
      <div className="doc-totals mt-5 flex justify-end">
        <div className="w-full max-w-xs space-y-1.5 text-sm">
          {discount > 0 && (
            <div className="flex justify-between text-[#777]">
              <span>품목 합계</span>
              <span className="tabular">{won(order.supplyAmount + discount)}</span>
            </div>
          )}
          {discount > 0 && (
            <div className="flex justify-between text-[#222]" data-testid="invoice-discount">
              <span>할인{discountLabel ? ` (${discountLabel})` : ""}</span>
              <span className="tabular">− {won(discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-[#777]">
            <span>공급가액</span>
            <span className="tabular">{won(order.supplyAmount)}</span>
          </div>
          <div className="flex justify-between text-[#777]">
            <span>부가세 (10%)</span>
            <span className="tabular">{won(order.vat)}</span>
          </div>
          <div className="flex justify-between border-t border-[#e5e5e5] pt-2 text-base font-semibold text-[#222]">
            <span>합계 금액</span>
            <span className="tabular text-[#000]" data-testid="invoice-total">{won(order.totalAmount)}</span>
          </div>
        </div>
      </div>

      {/* 입금 계좌 */}
      {!cancelled && !(order.isSample === 1 && order.totalAmount === 0) && <div className="doc-bank mt-6 rounded-none border border-[#e5e5e5] bg-[#f5f5f5] p-4">
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#222]">
          입금 계좌
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[#222]">
          <span className="font-semibold">{SELLER.bankName}</span>
          <span className="font-display tabular text-base font-semibold tracking-wide">{SELLER.bankAccount}</span>
          <span className="text-[#777]">예금주 {SELLER.bankHolder}</span>
        </div>
      </div>}

      {/* 희망 배송일 */}
      {order.desiredDate && (
        <div className="mt-4 rounded-none border border-[#e5e5e5] p-4">
          <div className="mb-1 text-xs font-semibold text-[#777]">희망 배송일</div>
          <p className="text-sm text-[#222]">{order.desiredDate}</p>
        </div>
      )}

      {/* 퀵 요청 */}
      {(order as any).quickRequest === 1 && (
        <div className="mt-4 rounded-none border border-amber-300 bg-amber-50 p-4">
          <div className="mb-1 text-xs font-semibold text-amber-700">⚡ 퀵 요청</div>
          <p className="text-sm text-amber-800">퀵 서비스 요청 주문입니다. 퀵 비용은 착불로 보내드립니다.</p>
        </div>
      )}

      {/* 요청사항 */}
      {order.note && (
        <div className="mt-4 rounded-none border border-[#e5e5e5] p-4">
          <div className="mb-1 text-xs font-semibold text-[#777]">요청사항</div>
          <p className="whitespace-pre-wrap text-sm text-[#222]">{order.note}</p>
        </div>
      )}

      {/* 푸터 */}
      <div className="mt-7 border-t border-[#e5e5e5] pt-4 text-center text-[11px] text-[#777]">
        본 거래명세서는 니트커피 도매 주문 시스템에서 자동 발행되었습니다.
      </div>
    </div>
  );
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[11px] text-[#777]">{label}</div>
      <div className={`mt-0.5 font-medium text-[#222] ${mono ? "tabular" : ""}`}>{value}</div>
    </div>
  );
}

function Party({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-none border border-[#e5e5e5] p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#222]">{title}</div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function PartyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-[13px] leading-relaxed">
      <span className="w-16 shrink-0 text-[#777]">{label}</span>
      <span className="min-w-0 flex-1 break-words text-[#222]">{value}</span>
    </div>
  );
}
