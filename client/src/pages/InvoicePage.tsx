import { CopyOrderNumber } from "@/components/PartnerFind";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { Invoice } from "@/components/Invoice";
import { LoadError } from "@/components/LoadError";
import { missingDocument, printDocument, readInvoice } from "@/lib/documentData";
import type { Order } from "@shared/schema";
import { Printer, ArrowLeft } from "lucide-react";
import "@/components/document-views.css";

export default function InvoicePage() {
  const [, params] = useRoute("/invoice/:id");
  const [, navigate] = useLocation();
  const id = params?.id;
  const { data: order, isFetching, error, refetch } = useQuery<Order>({
    queryKey: ["/api/orders", id],
    enabled: !!id,
    staleTime: 0,
  });
  const missing = missingDocument(error) || (!error && !order);

  return (
    <div className="min-h-screen bg-background partner-editorial partner-invoice doc-invoice">
      <div className="no-print"><AppHeader /></div>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="doc-nav no-print">
          <button onClick={() => navigate("/orders")} data-testid="link-back-orders">
            <ArrowLeft size={16} /> 주문 내역
          </button>
          {order && !error && !isFetching && (
            <button onClick={() => navigate(`/orders/${order.id}`)}>주문 상세</button>
          )}
        </div>
        {isFetching ? (
          <p role="status" className="py-8 text-sm text-muted-foreground">주문을 확인하고 있습니다.</p>
        ) : error || !order ? (
          <LoadError compact title={missing ? "주문을 찾을 수 없습니다." : "거래명세서를 불러오지 못했습니다."}
            description={missing ? "주문 내역에서 주문번호를 확인해 주세요." : "연결 상태를 확인하고 다시 시도해 주세요."}
            onRetry={missing ? undefined : () => void refetch()} />
        ) : !readInvoice(order) ? (
          <LoadError compact title="명세서에 필요한 정보가 부족합니다."
            description="다시 조회한 뒤에도 열리지 않으면 주문번호와 함께 문의해 주세요." onRetry={() => void refetch()} />
        ) : (
          <>
            <div className="doc-bar no-print">
              <div>
                <p>{order.status === "cancelled" ? "취소된 주문 · 보관용" : order.isSample === 1 ? "샘플 주문" : "주문별 거래명세서"}</p>
                <h1>{order.orderNo}</h1>
                <CopyOrderNumber key={order.orderNo} value={order.orderNo} />
              </div>
              <button className="doc-button" onClick={() => printDocument(`거래명세서_${order.orderNo}`)} data-testid="button-print">
                <Printer size={16} /> 인쇄 / PDF 저장
              </button>
            </div>
            <div className="print-area"><Invoice order={order} /></div>
          </>
        )}
      </main>
    </div>
  );
}
