import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { QuoteDocument } from "@/components/QuoteDocument";
import { LoadError } from "@/components/LoadError";
import { missingDocument, printDocument } from "@/lib/documentData";
import { Printer } from "lucide-react";
import type { QuoteView as QuoteViewType } from "@shared/schema";
import "@/components/document-views.css";

export default function QuoteView() {
  const [, params] = useRoute("/quote/:token");
  const token = params?.token ?? "";
  const root = useRef<HTMLDivElement>(null);
  const { data, isLoading, error, refetch } = useQuery<QuoteViewType>({
    queryKey: ["/api/quote/public", token],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/quote/public/${token}`, { signal });
      if (!res.ok) throw new Error(String(res.status));
      const quote: QuoteViewType = await res.json();
      if (!Array.isArray(quote?.usageHeaders) || !Array.isArray(quote.beans) ||
          !quote.beans.every(b => Array.isArray(b?.prices))) throw new Error("견적 정보 오류");
      return quote;
    },
    enabled: !!token,
    retry: false,
  });

  function jump(selector: string) {
    const target = root.current?.querySelector<HTMLElement>(selector);
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }

  const missing = missingDocument(error) || !token;
  const guide = data?.appendix?.some(a => a.name && (a.composition || a.flavor || a.roast || a.description || a.origin));
  const consulting = data?.consulting?.some(c => c.checked);
  return (
    <div ref={root} className="qv-wrap doc-quote">
      {isLoading ? <p className="py-16 text-center text-sm" role="status">견적서를 확인하고 있습니다.</p>
        : error || !data ? (
          <LoadError compact title={missing ? "견적서를 찾을 수 없습니다." : "견적서를 불러오지 못했습니다."}
            description={missing ? "받으신 링크를 다시 확인해 주세요." : "연결 상태를 확인하고 다시 시도해 주세요."}
            onRetry={missing ? undefined : () => void refetch()} />
        ) : (
          <>
            <div className="doc-bar no-print qv-noprint">
              <div><p>원두 공급 견적서</p><h1>{data.customerName || "니트커피"}</h1></div>
              <button className="doc-button" onClick={() => printDocument(`견적서_${data.customerName || "니트커피"}`)}
                data-testid="button-print-quote"><Printer size={16} /> 인쇄 / PDF 저장</button>
            </div>
            <nav className="doc-sections no-print" aria-label="견적서 바로가기">
              <button onClick={() => jump(".q-unit")}>공급 단가</button>
              {guide && <button onClick={() => jump(".q-guide")}>원두 안내</button>}
              {consulting && <button onClick={() => jump(".q-consulting")}>메뉴 컨설팅</button>}
            </nav>
            <QuoteDocument quote={data} />
          </>
        )}
    </div>
  );
}
