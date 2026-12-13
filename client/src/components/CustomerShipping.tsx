import { useState } from "react";
import {
  carrierNames,
  carrierTrackingLink,
  isCustomerDispatch,
  shipmentMethodLabel,
  shipmentTrackingNumbers,
  type CustomerShipping as Shipping,
} from '@shared/shipping';
import { fmtDateTime } from '@/lib/format';

import "./document-views.css";

export function visibleTracking(shipping?: Shipping | null) {
  if (!shipping) return [];
  if (isCustomerDispatch(shipping)) return shipping.consignments.flatMap(shipmentTrackingNumbers);
  if (shipping.state === "registered" || shipping.state === "dispatch_confirmed") return [shipping.tracking];
  return [];
}

export function customerOrderState(status: string, shipping?: Shipping | null, sample = false) {
  if (status === "cancelled") return { key: "cancelled", label: "취소됨" };
  switch (shipping?.state) {
    case "partial_dispatch": return { key: "partial", label: "부분 출고" };
    case "fully_dispatched": return { key: "dispatched", label: "출고 등록 완료" };
    case "dispatch_confirmed": return { key: "dispatched", label: "발송 확인" };
    case "registered": return { key: "tracking", label: "송장 등록" };
    case "review_required":
    case "dispatch_review_required": return { key: "review", label: "배송 정보 확인 중" };
  }
  if (status === "done") return { key: "preparing", label: sample ? "샘플 준비 중" : "출고 준비 중" };
  return { key: "pending", label: sample ? "샘플 접수됨" : "접수됨" };
}

export function CustomerOrderState({ status, shipping, sample }: { status: string; shipping?: Shipping | null; sample?: boolean }) {
  const state = customerOrderState(status, shipping, sample);
  return <span className="customer-order-state" data-state={state.key}>{state.label}</span>;
}

function TrackingLink({ carrier, tracking }: { carrier: string; tracking: string }) {
  const link = carrierTrackingLink(carrier, tracking);
  if (!link) return null;
  return (
    <a aria-label={tracking + " 배송 조회 (새 탭)"} className="inline-flex min-h-11 items-center underline" href={link.url}
      target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {link.direct ? '배송 조회' : '택배사 조회'}
    </a>
  );
}

function CopyTracking({ tracking }: { tracking: string }) {
  const [status, setStatus] = useState("");
  return <div className="doc-copy">
    <button type="button" className="min-h-11 px-1 text-sm underline underline-offset-4"
      aria-label={tracking + " 송장번호 복사"}
      onClick={async () => {
        try { await navigator.clipboard.writeText(tracking); setStatus("복사됨"); }
        catch { setStatus("자동 복사가 안 됐어요. 번호를 길게 눌러 복사해 주세요."); }
      }}>{status === "복사됨" ? "복사 완료" : "번호 복사"}</button>
    <span role="status" className={status === "복사됨" ? "sr-only" : "text-xs text-muted-foreground"}>{status}</span>
  </div>;
}

export function CustomerShipping({ shipping, compact = false }: { shipping?: Shipping | null; compact?: boolean }) {
  if (!shipping) return null;
  if (isCustomerDispatch(shipping)) {
    const { consignments } = shipping;
    const status = shipping.state === 'partial_dispatch' ? '부분 출고로 등록됨' : '출고 등록 완료';
    const boxes = consignments.reduce((total, leg) => total + shipmentTrackingNumbers(leg).length, 0);
    if (compact) {
      return (
        <p className="doc-dispatch">
          {consignments.length === 1 ? shipmentMethodLabel(consignments[0]) : `${consignments.length}회 출고`}{boxes > 1 && ` · 택배 ${boxes}상자`}{boxes > 0 && <span>{visibleTracking(shipping).join(" · ")}</span>}
          {boxes === 1 && consignments.map(leg => shipmentTrackingNumbers(leg).map(tracking => (
            <TrackingLink key={leg.id + "-" + tracking} carrier={leg.carrier} tracking={tracking}/>
          )))}
        </p>
      );
    }
    return (
      <section className="customer-shipping-panel mb-6 space-y-3 text-sm" aria-label="출고 내역">
        <h2 className="font-semibold">{status}</h2>
        <p className="text-sm text-muted-foreground">{shipping.state === 'partial_dispatch' ? '일부만 출고로 등록됐습니다. 다음 출고가 등록되면 이곳에 표시됩니다.' : boxes ? '집하와 배송 현황은 운송장별로 확인해 주세요.' : '출고 방식과 등록 시각을 확인해 주세요.'}</p>
        <ol className="divide-y border-y">
          {consignments.map((delivery, index) => {
            const numbers = shipmentTrackingNumbers(delivery);
            return (
              <li key={delivery.id} className="py-3">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <strong>{index + 1}차 출고 · {shipmentMethodLabel(delivery)}</strong>
                  <time className="text-xs text-muted-foreground" dateTime={new Date(delivery.createdAt).toISOString()}>
                    {fmtDateTime(delivery.createdAt)}
                  </time>
                </p>
                {numbers.map((tracking, box) => (
                  <div key={tracking} className="doc-tracking">
                    <span className="break-all">{numbers.length > 1 ? `상자 ${box + 1}` : '송장번호'} <strong className="tabular-nums">{tracking}</strong></span>
                    <TrackingLink carrier={delivery.carrier} tracking={tracking} />
                    <CopyTracking key={tracking} tracking={tracking} />
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      </section>
    );
  }
  if (shipping.state === 'review_required' || shipping.state === 'dispatch_review_required') {
    if (compact) return null;
    return <p className="customer-shipping-panel mb-6 text-sm" role="status">{shipping.state === 'review_required' ? '송장 정보 확인 중' : '출고 정보 확인 중'}</p>;
  }
  if (compact) return <p className="doc-dispatch">{carrierNames[shipping.carrier] || "택배"}<span>{shipping.tracking}</span><TrackingLink carrier={shipping.carrier} tracking={shipping.tracking} /></p>;
  return (
    <section className="customer-shipping-panel mb-6 space-y-2 text-sm" aria-label="송장 정보">
      <h2 className="font-semibold">{shipping.state === 'dispatch_confirmed' ? '발송 확인' : '송장 등록 · 집하 미확인'}</h2>
      <p className="text-sm text-muted-foreground">{shipping.state === 'dispatch_confirmed' ? '현재 배송 위치는 택배사 조회에서 확인해 주세요.' : '택배사 집하 전에는 배송 현황이 보이지 않을 수 있습니다.'}</p>
      <div className="doc-tracking">
        <span>{carrierNames[shipping.carrier] || '택배사 확인 필요'} <strong className="break-all tabular-nums">{shipping.tracking}</strong></span>
        <TrackingLink carrier={shipping.carrier} tracking={shipping.tracking} />
        <CopyTracking key={shipping.tracking} tracking={shipping.tracking} />
      </div>
    </section>
  );
}
