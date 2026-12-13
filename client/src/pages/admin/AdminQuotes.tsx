import { monthOptions } from "./AccountReview";
import { ReviewSelect } from "./FinanceReview";
import { matchesSearch, ListRetry, ResetFilters } from "@/components/AdminListTools";
import "./admin-sales.css";
import { AdminFold } from "@/components/AdminFold";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { QuoteDocument } from "@/components/QuoteDocument";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { QuoteView, QuoteBean, QuoteAppendix, QuoteConsulting, Product } from "@shared/schema";
import { productToAppendix, stripWeight, beanRank, appendixMatchesProduct } from "@/lib/quoteAppendix";
import { Plus, Trash2, X, ExternalLink, Copy, Pencil, FileText } from "lucide-react";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// 기본 원두 + 현재 정가(직접 수정 가능) — 표기 순서: 코튼 > 울 > 실크 > 디카페인
const DEFAULT_BEANS: { name: string; listPrice: string }[] = [
  { name: "코튼 블렌드", listPrice: "32,000" },
  { name: "울 블렌드", listPrice: "30,000" },
  { name: "실크 블렌드", listPrice: "37,000" },
  { name: "디카페인", listPrice: "34,000" },
];
function defaultBeans(): QuoteBean[] {
  return DEFAULT_BEANS.map((b) => ({ name: b.name, listPrice: b.listPrice, prices: ["", "", ""] }));
}
// 메뉴 컨설팅 항목 (계약서 3조 기준) — 항목별 금액 입력, 체크 시 합산
const CONSULTING_TEMPLATE: { label: string; desc: string }[] = [
  { label: "음료 메뉴 구성 및 개발", desc: "매장 맞춤 메뉴 구성·레시피(원가율 포함), 기본 20종 내 + 시그니처 2종, 시음 2회" },
  { label: "커피 및 음료 교육", desc: "추출·품질·장비·제조·동선·발주 교육 (영업 전 3일)" },
  { label: "커피 바 장비 제안", desc: "커피 바 장비 선정·배치 제안·납품, 초도 물량 제안 (장비 구매 비용 별도)" },
  { label: "현장 관리 감독", desc: "영업 시작 당일 현장 관리 감독 (1일)" },
];
function defaultConsulting(): QuoteConsulting[] {
  return CONSULTING_TEMPLATE.map((t) => ({ label: t.label, desc: t.desc, price: 0, checked: false }));
}
function parseWon(v: string): number {
  return Number((v || "").replace(/[^0-9]/g, "")) || 0;
}
// "월 5kg" ↔ 숫자 5
function usageNum(h: string): string {
  return (h || "").replace(/[^0-9.]/g, "");
}
function usageHeaderOf(n: string): string {
  return n ? `월 ${n}kg` : "";
}

export default function AdminQuotes() {
  const { toast } = useToast();
  const editor = useRef<HTMLDetailsElement>(null);
  const [term, setTerm] = useState("");
  const { data: quotes, isLoading, isError, refetch } = useQuery<QuoteView[]>({ queryKey: ["/api/admin/quotes"] });
  const { data: products, isError: productError, refetch: retryProducts } = useQuery<Product[]>({ queryKey: ["/api/products"] });
  function retryList() {
    void refetch();
    if (productError) void retryProducts();
  }
  const [order,setOrder] = useState("");
  const [month,setMonth] = useState("");
  const visible = (quotes ?? []).filter(q => (!month || q.issueDate?.startsWith(month)) && matchesSearch(term,
    [q.quoteNo, q.customerName, q.customerManager, q.customerPhone, q.issueDate, ...(q.beans ?? []).map(b => b.name)]));
  if (order==="new") visible.sort((a,b)=>(b.issueDate || "").localeCompare(a.issueDate || ""));
  if (order==="old") visible.sort((a,b)=>(a.issueDate || "").localeCompare(b.issueDate || ""));
  if (order==="name") visible.sort((a,b)=>(a.customerName || "").localeCompare(b.customerName || "","ko"));
  const beanProducts = (products ?? [])
    .filter((p) => ["blend", "decaf", "single", "single_espresso", "single_filter"].includes(p.category) && p.available === 1)
    .slice()
    .sort((a, b) => beanRank(stripWeight(a.name)) - beanRank(stripWeight(b.name)));

  const [editingId, setEditingId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerBizNo, setCustomerBizNo] = useState("");
  const [customerManager, setCustomerManager] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [issueDate, setIssueDate] = useState(todayStr());
  const [validDays, setValidDays] = useState("30");
  const [usageHeaders, setUsageHeaders] = useState<string[]>(["", "", ""]);
  const [beans, setBeans] = useState<QuoteBean[]>(defaultBeans());
  const [consulting, setConsulting] = useState<QuoteConsulting[]>(defaultConsulting());
  const [appendix, setAppendix] = useState<QuoteAppendix[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<QuoteView | null>(null);

  const cols = usageHeaders.length;

  function addCol() {
    setUsageHeaders((h) => [...h, ""]);
    setBeans((bs) => bs.map((b) => ({ ...b, prices: [...b.prices, ""] })));
  }
  function removeCol(i: number) {
    if (cols <= 1) return;
    setUsageHeaders((h) => h.filter((_, idx) => idx !== i));
    setBeans((bs) => bs.map((b) => ({ ...b, prices: b.prices.filter((_, idx) => idx !== i) })));
  }
  function setHeader(i: number, v: string) {
    setUsageHeaders((h) => h.map((x, idx) => (idx === i ? v : x)));
  }
  function addBean() {
    setBeans((bs) => [...bs, { name: "", listPrice: "", prices: Array.from({ length: cols }, () => "") }]);
  }
  function removeBean(i: number) {
    setBeans((bs) => bs.filter((_, idx) => idx !== i));
  }
  function setBeanName(i: number, v: string) {
    setBeans((bs) => bs.map((b, idx) => (idx === i ? { ...b, name: v } : b)));
  }
  function setBeanList(i: number, v: string) {
    setBeans((bs) => bs.map((b, idx) => (idx === i ? { ...b, listPrice: v } : b)));
  }
  function setBeanPrice(bi: number, ci: number, v: string) {
    setBeans((bs) => bs.map((b, idx) => (idx === bi ? { ...b, prices: b.prices.map((p, pi) => (pi === ci ? v : p)) } : b)));
  }
  function toggleConsulting(i: number) {
    setConsulting((c) => c.map((x, idx) => (idx === i ? { ...x, checked: !x.checked } : x)));
  }
  function setConsultingLabel(i: number, v: string) {
    setConsulting((c) => c.map((x, idx) => (idx === i ? { ...x, label: v } : x)));
  }
  function setConsultingDesc(i: number, v: string) {
    setConsulting((c) => c.map((x, idx) => (idx === i ? { ...x, desc: v } : x)));
  }
  function setConsultingPrice(i: number, v: string) {
    setConsulting((c) => c.map((x, idx) => (idx === i ? { ...x, price: parseWon(v) } : x)));
  }
  function addConsulting() {
    setConsulting((c) => [...c, { label: "", desc: "", price: 0, checked: true }]);
  }
  function removeConsulting(i: number) {
    setConsulting((c) => c.filter((_, idx) => idx !== i));
  }
  const consultingTotal = consulting.filter((c) => c.checked).reduce((s, c) => s + (Number(c.price) || 0), 0);
  // 별첨(원두 정보) — 상품 상세페이지에서 가져옴. 상품 선택 시 스냅샷 추가/제거.
  function toggleAppendixProduct(p: Product) {
    setAppendix((a) => (a.some((x) => appendixMatchesProduct(x, p)) ? a.filter((x) => !appendixMatchesProduct(x, p)) : [...a, productToAppendix(p)]));
  }
  function removeAppendix(i: number) {
    setAppendix((a) => a.filter((_, idx) => idx !== i));
  }

  function resetForm() {
    setEditingId(null); setCustomerName(""); setCustomerBizNo(""); setCustomerManager(""); setCustomerPhone(""); setManagerName(""); setManagerPhone("");
    setIssueDate(todayStr()); setValidDays("30"); setUsageHeaders(["", "", ""]);
    setBeans(defaultBeans());
    setConsulting(defaultConsulting()); setAppendix([]); setSaved(null);
  }

  function startEdit(q: QuoteView) {
    setEditingId(q.id); setCustomerName(q.customerName); setCustomerBizNo(q.customerBizNo ?? "");
    setCustomerManager(q.customerManager ?? ""); setCustomerPhone(q.customerPhone ?? "");
    setManagerName(q.managerName); setManagerPhone(q.managerPhone); setIssueDate(q.issueDate); setValidDays(String(q.validDays));
    setUsageHeaders(q.usageHeaders.length ? q.usageHeaders : ["", "", ""]);
    setBeans(q.beans.length ? q.beans.map((b) => ({ name: b.name, listPrice: (b as any).listPrice ?? "", prices: b.prices })) : defaultBeans());
    setConsulting(q.consulting?.length ? q.consulting : defaultConsulting()); setAppendix(q.appendix ?? []); setSaved(null);
    if (editor.current) {
      editor.current.open = true;
      editor.current.scrollIntoView({block:"start"});
      editor.current.querySelector("summary")?.focus({preventScroll:true});
    }
  }

  async function save() {
    if (!customerName.trim()) { toast({ variant: "destructive", title: "예비 거래처명을 입력해 주세요." }); return; }
    const payload = {
      customerName: customerName.trim(), customerBizNo: customerBizNo.trim(),
      customerManager: customerManager.trim(), customerPhone: customerPhone.trim(),
      managerName: managerName.trim(), managerPhone: managerPhone.trim(),
      issueDate, validDays: Math.max(1, Number(validDays) || 30),
      usageHeaders, beans: beans.filter((b) => b.name.trim()),
      consulting: consulting.filter((c) => c.label.trim()),
      appendix: appendix.filter((a) => a.name.trim()),
    };
    setBusy(true);
    try {
      const res = editingId
        ? await apiRequest("PATCH", `/api/admin/quotes/${editingId}`, payload)
        : await apiRequest("POST", "/api/admin/quotes", payload);
      const q: QuoteView = await res.json();
      setSaved(q);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/quotes"] });
      toast({ title: editingId ? "견적서가 수정되었습니다." : "견적서가 저장되었습니다." });
      setEditingId(q.id);
    } catch (e: any) {
      toast({ variant: "destructive", title: "저장 실패", description: e?.message ?? "" });
    } finally { setBusy(false); }
  }

  async function remove(q: QuoteView) {
    if (!confirm(`견적서 '${q.quoteNo}'을(를) 삭제할까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/quotes/${q.id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/quotes"] });
      if (editingId === q.id) resetForm();
      toast({ title: "삭제되었습니다." });
    } catch (e: any) { toast({ variant: "destructive", title: "삭제 실패", description: e?.message ?? "" }); }
  }

  function shareUrl(token: string) { return `${window.location.origin}/#/quote/${token}`; }
  function copyLink(token: string) {
    navigator.clipboard?.writeText(shareUrl(token));
    toast({ title: "공유 링크가 복사되었습니다." });
  }

  // 미리보기용 견적서 객체
  const preview: QuoteView = {
    id: 0, quoteNo: saved?.quoteNo ?? "미리보기", token: saved?.token ?? "",
    customerName, customerBizNo, customerManager, customerPhone, managerName, managerPhone, issueDate, validDays: Number(validDays) || 30,
    usageHeaders, beans: beans.filter((b) => b.name.trim()),
    consulting: consulting.filter((c) => c.label.trim()), consultingFee: "",
    appendix: appendix.filter((a) => a.name.trim()), createdAt: 0,
  };

  return (
    <AdminLayout>
      <div className="erp-page sales-page sales-quotes work-list">
        <div className="eyebrow">Quotation</div>
        <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">견적서</h1>
        <AdminFold id="AdminQuotes.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">예비 거래처에게 보낼 원두 도매 견적서를 만들고, PDF·공유 링크로 발송합니다.</p></AdminFold>

        {productError && !isError && <ListRetry subject="상품 목록" retry={retryProducts} />}
        <details className="sales-fold sales-editor" ref={editor}>
        <summary>
          <strong>{editingId ? "견적서 수정" : "새 견적서 작성"}</strong>
          <span className="sales-preview">{customerName || "원두 단가 · 컨설팅 · 미리보기"}</span>
        </summary>
        <Card className="mb-6 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">{editingId ? "견적서 수정" : "새 견적서"}</h2>
            {editingId && <Button variant="ghost" size="sm" onClick={resetForm}>새로 만들기</Button>}
          </div>

          {/* 기본 정보 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="knit-issue-date" className="text-xs">발행일</Label>
              <Input id="knit-issue-date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="knit-valid-days" className="text-xs">유효기간(일)</Label>
              <Input id="knit-valid-days" type="number" min="1" value={validDays} onChange={(e) => setValidDays(e.target.value)} className="w-28" /></div>
          </div>

          {/* 견적자(니트커피) */}
          <div className="mt-5 mb-2 text-xs font-semibold text-muted-foreground">견적자 (니트커피)</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="entry-quote-manager" className="text-xs">담당자</Label>
              <Input id="entry-quote-manager" value={managerName} onChange={(e) => setManagerName(e.target.value)} placeholder="담당자명" /></div>
            <div className="space-y-1.5"><Label htmlFor="entry-quote-manager-phone" className="text-xs">연락처</Label>
              <Input id="entry-quote-manager-phone" value={managerPhone} onChange={(e) => setManagerPhone(e.target.value)} placeholder="010-…" /></div>
          </div>

          {/* 견적 받는 분 */}
          <div className="mt-5 mb-2 text-xs font-semibold text-muted-foreground">견적 받는 분 (사업자등록번호·담당자·연락처는 선택)</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="entry-quote-company" className="text-xs">회사명(거래처명) *</Label>
              <Input id="entry-quote-company" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="○○ 카페" data-testid="input-quote-customer" /></div>
            <div className="space-y-1.5"><Label htmlFor="entry-quote-biz" className="text-xs">사업자등록번호</Label>
              <Input id="entry-quote-biz" value={customerBizNo} onChange={(e) => setCustomerBizNo(e.target.value)} placeholder="000-00-00000" /></div>
            <div className="space-y-1.5"><Label htmlFor="entry-quote-buyer" className="text-xs">담당자</Label>
              <Input id="entry-quote-buyer" value={customerManager} onChange={(e) => setCustomerManager(e.target.value)} placeholder="담당자명" /></div>
            <div className="space-y-1.5"><Label htmlFor="entry-quote-buyer-phone" className="text-xs">연락처</Label>
              <Input id="entry-quote-buyer-phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="010-…" /></div>
          </div>

          {/* 원두 × 사용량 매트릭스 */}
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs">원두 단가 · 월 사용량 기준</Label>
              <Button variant="outline" size="sm" onClick={addCol} data-testid="button-add-col"><Plus className="mr-1 h-3.5 w-3.5" />사용량 칸</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="sales-prices w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="border border-border bg-muted/40 p-1 text-left text-xs font-medium">원두</th>
                    <th className="border border-border bg-muted/40 p-1 text-xs font-medium">정가</th>
                    {usageHeaders.map((h, i) => (
                      <th key={i} className="border border-border bg-muted/40 p-1">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-muted-foreground">월</span>
                          <Input aria-label={`월 사용량 ${i+1} (kg)`} type="number" min="0" step="1" value={usageNum(h)} onChange={(e) => setHeader(i, usageHeaderOf(e.target.value))} placeholder="00" className="h-8 w-14 text-right text-xs" data-testid={`input-col-${i}`} />
                          <span className="text-[11px] text-muted-foreground">kg</span>
                          <button type="button" aria-label={String(i+1)+"번째 월 사용량 칸 삭제"} onClick={() => removeCol(i)} className="ml-0.5 text-muted-foreground hover:text-destructive" title="칸 삭제"><X className="h-3.5 w-3.5" /></button>
                        </div>
                      </th>
                    ))}
                  </tr>
                  <tr>
                    <th className="border border-border p-0" />
                    <th className="border border-border bg-muted/20 p-1 text-center text-[10px] font-normal text-muted-foreground">기준가</th>
                    {usageHeaders.map((_, i) => (
                      <th key={i} className="border border-border bg-muted/20 p-1 text-center text-[10px] font-normal text-muted-foreground">제안가</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {beans.map((b, bi) => (
                    <tr key={bi}>
                      <td data-label="원두" className="border border-border p-1">
                        <div className="flex items-center gap-1">
                          <Input aria-label={`원두 ${bi+1}`} value={b.name} onChange={(e) => setBeanName(bi, e.target.value)} placeholder="원두명" className="h-8 min-w-[110px] text-xs" />
                          <button onClick={() => removeBean(bi)} className="text-muted-foreground hover:text-destructive" title="원두 삭제"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                      <td data-label="정가" className="border border-border p-1">
                        <Input aria-label={`정가 ${bi+1}`} value={b.listPrice ?? ""} onChange={(e) => setBeanList(bi, e.target.value)} placeholder="정가" className="h-8 min-w-[76px] text-right text-xs" data-testid={`input-list-${bi}`} />
                      </td>
                      {Array.from({ length: cols }).map((_, ci) => (
                        <td key={ci} data-label={usageHeaders[ci] || `제안가 ${ci+1}`} className="border border-border p-1">
                          <Input aria-label={`${b.name || bi+1} 제안가 ${ci+1}`} value={b.prices[ci] ?? ""} onChange={(e) => setBeanPrice(bi, ci, e.target.value)} placeholder="₩" className="h-8 min-w-[76px] text-right text-xs" data-testid={`input-price-${bi}-${ci}`} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button variant="ghost" size="sm" onClick={addBean} className="mt-2"><Plus className="mr-1 h-3.5 w-3.5" />원두 추가</Button>
            <p className="mt-1 text-[11px] text-muted-foreground">싱글 오리진은 문서에 "생두 시세에 따라 변동" 안내로 자동 표기됩니다.</p>
          </div>

          {/* 메뉴 컨설팅 — 항목별 금액, 체크 시 합산 */}
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs">메뉴 컨설팅 (체크한 항목만 노출 · 금액 합산)</Label>
              <Button variant="outline" size="sm" onClick={addConsulting}><Plus className="mr-1 h-3.5 w-3.5" />항목</Button>
            </div>
            <div className="space-y-1.5">
              {consulting.map((c, i) => (
                <div key={i} className="sales-consult flex items-start gap-2 border-t py-3" data-testid={`consulting-${i}`}>
                  <label className="quote-choice">
                    <input type="checkbox" checked={c.checked} onChange={() => toggleConsulting(i)} className="h-4 w-4 accent-[#6b6a45]" />
                    <span className="sr-only">{i+1}번째 컨설팅 {c.label} 견적에 포함</span>
                  </label>
                  <div className="min-w-0 flex-1">
                    <Input aria-label={String(i+1)+"번째 컨설팅 항목명"} value={c.label} onChange={(e) => setConsultingLabel(i, e.target.value)} placeholder="항목명" className="h-8 text-xs font-medium" />
                    <Textarea aria-label={String(i+1)+"번째 컨설팅 설명"} value={c.desc} onChange={(e) => setConsultingDesc(i, e.target.value)} placeholder="항목 설명 (수정 가능)" rows={2} className="mt-1 min-h-[34px] resize-none text-[11px] leading-snug" data-testid={`consulting-desc-${i}`} />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">₩</span>
                    <Input aria-label={String(i+1)+"번째 컨설팅 금액(원)"} value={c.price ? c.price.toLocaleString() : ""} onChange={(e) => setConsultingPrice(i, e.target.value)} placeholder="0" className="h-8 w-28 text-right text-xs" data-testid={`consulting-price-${i}`} />
                    <button type="button" aria-label={String(i+1)+"번째 컨설팅 항목 삭제"} onClick={() => removeConsulting(i)} className="text-muted-foreground hover:text-destructive" title="삭제"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 text-right text-xs text-muted-foreground">
              선택 합계 <span className="font-semibold text-foreground">₩{consultingTotal.toLocaleString()}</span> <span className="text-[11px]">(VAT 별도)</span>
            </div>
          </div>

          {/* 별첨 · 원두 정보 — 상품 상세페이지에서 자동 */}
          <div className="mt-6">
            <Label className="text-xs">별첨 · 원두 정보 (상품을 선택하면 상세페이지 정보를 가져옵니다)</Label>
            <p className="mb-2 mt-0.5 text-[11px] text-muted-foreground">원두 설명 · 블렌드 구성 · 향미 노트 · 로스팅 레벨을 상품 관리의 상세페이지에서 가져옵니다. 권장 레시피는 견적서에 표시하지 않습니다. 내용을 바꾸려면 상품 관리에서 수정하세요.</p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {beanProducts.map((p) => {
                const name = stripWeight(p.name);
                const checked = appendix.some((a) => appendixMatchesProduct(a, p));
                return (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 text-sm" data-testid={`appendix-prod-${p.id}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleAppendixProduct(p)} className="h-4 w-4 accent-[#6b6a45]" />
                    <span className={checked ? "text-foreground" : "text-muted-foreground"}>{name}</span>
                  </label>
                );
              })}
            </div>
            {appendix.length > 0 && (
              <div className="mt-3 space-y-2">
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  setAppendix((items) => items.map((a) => {
                    const product = beanProducts.find((p) => appendixMatchesProduct(a, p));
                    return product ? productToAppendix(product) : a;
                  }));
                }}>선택한 원두 정보 새로 불러오기</Button>
                {appendix.map((a, i) => (
                  <div key={i} className="rounded-md border border-border p-3 text-xs" data-testid={`appendix-${i}`}>
                    <div className="mb-1 flex items-center gap-2">
                      <span className="font-medium text-foreground">{a.name}</span>
                      <button onClick={() => removeAppendix(i)} className="ml-auto text-muted-foreground hover:text-destructive" title="제외"><X className="h-4 w-4" /></button>
                    </div>
                    <div className="space-y-0.5 text-muted-foreground">
                      {a.composition && <div><span className="text-foreground">블렌드 구성</span> · {a.composition}</div>}
                      {a.flavor && <div><span className="text-foreground">향미 노트</span> · {a.flavor}</div>}
                      {a.roast && <div><span className="text-foreground">로스팅 레벨</span> · {a.roast}</div>}
                      {a.description && <div>{a.description}</div>}
                      {a.origin && <div className="whitespace-pre-line">{a.origin}</div>}
                      {!a.composition && !a.flavor && !a.roast && !a.description && !a.origin && <div className="italic">상세페이지 정보가 없습니다. 상품 관리에서 입력하세요.</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center gap-2">
            <Button onClick={save} disabled={busy} data-testid="button-save-quote">{editingId ? "수정 저장" : "견적서 저장"}</Button>
            {saved && (
              <>
                <Button variant="outline" onClick={() => window.open(shareUrl(saved.token), "_blank")}><ExternalLink className="mr-1 h-4 w-4" />열기 · 인쇄</Button>
                <Button variant="ghost" onClick={() => copyLink(saved.token)}><Copy className="mr-1 h-4 w-4" />링크 복사</Button>
              </>
            )}
          </div>
          {saved && (
            <div className="mt-2 break-all text-sm text-muted-foreground">
              공유 링크: <span className="text-foreground">{shareUrl(saved.token)}</span>
            </div>
          )}
        </Card>

        {/* 미리보기 */}
        <div className="mb-6">
          <div className="mb-2 text-xs font-medium text-muted-foreground">미리보기</div>
          <QuoteDocument quote={preview} />
        </div>

        </details>

        {/* 저장된 견적서 목록 */}
        <Card className="overflow-hidden">
          <div className="border-b p-4"><h2 className="text-sm font-semibold text-foreground">저장된 견적서</h2>
            <div className="sales-tools">
              <input type="search" aria-label="상호·견적번호·원두·발행일" placeholder="상호·견적번호·원두·발행일" value={term} onChange={e => setTerm(e.target.value)} />
              <ReviewSelect label="견적 발행 월" value={month} change={setMonth}
                options={monthOptions([...(quotes ?? []).map(q=>q.issueDate),month])}/>
              <ReviewSelect label="견적 목록 정렬" value={order} change={setOrder}
                options={[["","기본 순서"],["new","최근 발행순"],["old","먼저 발행순"],["name","상호명순"]]}/>
              <ResetFilters active={!!term || !!order || !!month} reset={()=>{setTerm("");setOrder("");setMonth("")}}/>
              {quotes && <small aria-live="polite">{visible.length}건 표시</small>}
            </div>
          </div>
          {isLoading ? <p role="status">견적서를 불러오는 중입니다.</p> : isError ? <ListRetry subject="견적서" retry={retryList} /> : !visible.length ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <FileText className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{quotes?.length ? "조건에 맞는 견적서가 없습니다." : "아직 저장된 견적서가 없습니다."}</p>
            </div>
          ) : (
            <div className="divide-y">
              {visible.map((q) => (
                <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid={`row-quote-${q.id}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-xs font-semibold tabular text-foreground">{q.quoteNo}</span>
                      <span className="truncate text-sm text-foreground">{q.customerName || "—"}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">{q.issueDate} · 유효 {q.validDays}일</div>
                    {!!q.beans?.length && <p className="quote-products">{q.beans.map(b=>b.name).filter(Boolean).join(" · ")}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" aria-label={q.quoteNo + " 공유 화면 보기"} title="공유 화면 보기" onClick={() => window.open(shareUrl(q.token), "_blank")}><ExternalLink className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" aria-label={q.quoteNo + " 링크 복사"} title="링크 복사" onClick={() => copyLink(q.token)}><Copy className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" aria-label={q.quoteNo + " 수정"} title="수정" onClick={() => startEdit(q)}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" aria-label={q.quoteNo + " 삭제"} title="삭제" onClick={() => remove(q)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
}
