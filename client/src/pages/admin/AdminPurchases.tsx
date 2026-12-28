import { BackToSearch } from "@/components/AdminRecords";
import { useTradeList } from "./AccountReview";
import { useRef } from "react";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { ItemPeriodSummary } from "@/components/ItemPeriodSummary";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { useToast } from "@/hooks/use-toast";
import { won, fmtDate, errMsg } from "@/lib/format";
import type { Supplier, Purchase, Product, PurchaseItem, PublicCustomer } from "@shared/schema";
import { PackagePlus, Plus, Trash2, Loader2, Pencil, Send } from "lucide-react";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Line {
  productId: number | null;
  name: string;
  qty: string;
  unitPrice: string;
}

function emptyLine(): Line {
  return { productId: null, name: "", qty: "1", unitPrice: "0" };
}

type SendState =
  | { kind: "unsent"; label: string; sentAtText: "" }
  | { kind: "sent" | "changed" | "duplicate"; label: string; sentAtText: string };

// 발주 한 건의 이카운트 전송 상태
//  unsent    — 아직 안 보냄
//  sent      — 보냈고 그 뒤로 금액 변동 없음
//  changed   — 보낸 뒤 발주 금액이 바뀜 (이카운트 전표는 예전 금액 그대로)
//  duplicate — 두 번 이상 성공 전송됨 (이카운트에 전표가 여러 건)
function sendState(p: Purchase): SendState {
  const at = (p as any).ecountSentAt as number | null | undefined;
  if (!at) return { kind: "unsent", label: "미전송", sentAtText: "" };
  const when = new Date(at);
  const sentAtText = `${when.getFullYear()}.${String(when.getMonth() + 1).padStart(2, "0")}.${String(when.getDate()).padStart(2, "0")}`;
  const count = ((p as any).ecountSentCount as number | undefined) ?? 1;
  if (count > 1) return { kind: "duplicate", label: `중복 ${count}회`, sentAtText };
  const sentAmount = (p as any).ecountSentAmount as number | null | undefined;
  if (sentAmount != null && sentAmount !== p.totalAmount) return { kind: "changed", label: "수정됨", sentAtText };
  return { kind: "sent", label: "전송됨", sentAtText };
}

const SEND_BADGE: Record<SendState["kind"], string> = {
  unsent: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  sent: "bg-teal-100 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
  changed: "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300",
  duplicate: "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
};

function readItems(raw: string): PurchaseItem[] {
  try {
    const items = JSON.parse(raw);
    if (Array.isArray(items)) return items.filter(item => item && typeof item.name === "string");
  } catch { /* Legacy entries may have no readable item lines. */ }
  return [];
}

function grossAmount(purchase: Pick<Purchase, "totalAmount">) {
  return purchase.totalAmount + Math.round(purchase.totalAmount * 0.1);
}

function displayedTotal(purchase: Pick<Purchase, "totalAmount">) {
  return won(grossAmount(purchase));
}

export default function AdminPurchases() {
  const { toast } = useToast();
  const { data: suppliers } = useQuery<Supplier[]>({ queryKey: ["/api/admin/suppliers"] });
  const { data: products } = useQuery<Product[]>({ queryKey: ["/api/products"] });
  const { data: purchases, isLoading, isError, refetch } = useQuery<Purchase[]>({ queryKey: ["/api/admin/purchases"] });
  const { data: customers } = useQuery<PublicCustomer[]>({ queryKey: ["/api/admin/customers"] });

  const [supplierId, setSupplierId] = useState<string>("");
  const [purchaseDate, setPurchaseDate] = useState(todayStr());
  const [customerName, setCustomerName] = useState("");
  const [memo, setMemo] = useState("");
  const [segment, setSegment] = useState<"wholesale" | "store">("wholesale");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const formPanel = useRef<HTMLDetailsElement>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingNo, setEditingNo] = useState<string>("");
  const [sendingId, setSendingId] = useState<number | null>(null);

  function updateLine(idx: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }
  function removeLine(idx: number) {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  // 제품 선택 시 이름/단가 자동채움 (매입단가는 공급처 최근 매입가 우선)
  async function pickProduct(idx: number, value: string) {
    if (value === "manual") {
      updateLine(idx, { productId: null });
      return;
    }
    const pid = Number(value);
    const prod = products?.find((p) => p.id === pid);
    const cost = Number((prod as any)?.costPrice ?? 0);
    // 상품에 매입금이 설정돼 있으면 발주 단가로 우선 적용 (수정 가능)
    updateLine(idx, { productId: pid, name: prod?.name ?? "", ...(cost > 0 ? { unitPrice: String(cost) } : {}) });
    if (cost > 0) return; // 매입금 우선
    // 매입금이 없을 때만 직전 매입가로 폴백
    if (!supplierId) return;
    try {
      const res = await apiRequest(
        "GET",
        `/api/admin/purchases/last-price?supplierId=${supplierId}&productId=${pid}&name=${encodeURIComponent(prod?.name ?? "")}`,
      );
      const data = await res.json();
      if (typeof data.unitPrice === "number" && data.unitPrice > 0) {
        updateLine(idx, { unitPrice: String(data.unitPrice) });
      }
    } catch {
      // 최근 매입가 조회 실패는 무시 (직접 입력)
    }
  }

  const total = lines.reduce((s, l) => s + Math.round((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)), 0);

  async function submit() {
    if (!supplierId) {
      toast({ variant: "destructive", title: "공급처를 선택해 주세요." });
      return;
    }
    const items: PurchaseItem[] = [];
    for (const l of lines) {
      const qty = Number(l.qty);
      const unitPrice = Number(l.unitPrice);
      if (!l.name.trim()) {
        toast({ variant: "destructive", title: "품목명을 입력해 주세요." });
        return;
      }
      if (!(qty > 0)) {
        toast({ variant: "destructive", title: "수량을 입력해 주세요." });
        return;
      }
      items.push({
        productId: l.productId,
        name: l.name.trim(),
        qty,
        unitPrice: Math.max(0, Math.round(unitPrice)),
        amount: Math.round(qty * unitPrice),
      });
    }
    // 거래처명이 회원과 정확히 일치하면 id도 함께 저장(없으면 직접입력 텍스트만)
    const cName = customerName.trim();
    const matchedCustomer = cName ? (customers ?? []).find((c) => c.businessName === cName) : undefined;
    const customerPayload = { customerId: matchedCustomer?.id ?? null, customerName: cName };

    const wasEditing = editingId;
    setBusy(true);
    try {
      if (wasEditing) {
        await apiRequest("PATCH", `/api/admin/purchases/${wasEditing}`, {
          supplierId: Number(supplierId),
          purchaseDate,
          segment,
          items,
          memo,
          ...customerPayload,
        });
        toast({ title: "발주가 수정되었습니다." });
      } else {
        const payload = {supplierId: Number(supplierId), purchaseDate, segment, items, memo, ...customerPayload};
        const send = (extra = {}) => fetch("/api/admin/purchases", {method:"POST", credentials:"include", headers:{"Content-Type":"application/json"}, body:JSON.stringify({...payload,...extra})});
        let response = await send();
        let result = await response.json();
        if (response.status === 409 && result.duplicate) {
          if (!window.confirm(`${result.duplicate.candidates.map((p:any)=>p.purchaseNo).join(", ")}에 같은 수량이 있습니다. 별도로 실제 발주한 건이 맞아 추가할까요?`)) return;
          response = await send({allowDuplicateToken:result.duplicate.token});
          result = await response.json();
        }
        if (!response.ok) throw new Error(result.message || "발주 등록 실패");
        toast({ title: "발주가 등록되었습니다." });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/supplier-balances"] });
      setLines([emptyLine()]);
      setMemo("");
      setCustomerName("");
      setSegment("wholesale");
      if (wasEditing) {
        // 수정 완료 후 폼 초기화
        setEditingId(null);
        setEditingNo("");
        setSupplierId("");
        setPurchaseDate(todayStr());
      }
    } catch (e) {
      toast({ variant: "destructive", title: wasEditing ? "수정 실패" : "등록 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Purchase) {
    if (!confirm(`발주 '${p.purchaseNo}'을(를) 삭제할까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/purchases/${p.id}`);
      toast({ title: "발주가 삭제되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/supplier-balances"] });
    } catch (e) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(e) });
    }
  }

  function startEdit(p: Purchase) {
    let its: PurchaseItem[] = [];
    try {
      its = JSON.parse(p.items) as PurchaseItem[];
    } catch {}
    if (formPanel.current) formPanel.current.open = true;
    setEditingId(p.id);
    setEditingNo(p.purchaseNo);
    setSupplierId(String(p.supplierId));
    setPurchaseDate(p.purchaseDate);
    setSegment(p.segment === "store" ? "store" : "wholesale");
    setCustomerName((p as any).customerName ?? "");
    setMemo(p.memo ?? "");
    setLines(
      its.length
        ? its.map((it) => ({
            productId: it.productId ?? null,
            name: it.name,
            qty: String(it.qty),
            unitPrice: String(it.unitPrice),
          }))
        : [emptyLine()],
    );
    formPanel.current?.scrollIntoView({ block: "start" });
  }

  function cancelEdit() {
    if (formPanel.current) formPanel.current.open = false;
    setEditingId(null);
    setEditingNo("");
    setSupplierId("");
    setPurchaseDate(todayStr());
    setSegment("wholesale");
    setCustomerName("");
    setMemo("");
    setLines([emptyLine()]);
  }



  const supplierName = (sid: number) => suppliers?.find((s) => s.id === sid)?.name ?? `#${sid}`;

  const {controls, results, active} = useTradeList({
    title:"발주", purchases:true, data:isError ? undefined : purchases, supplierName,
    date:row=>row.purchaseDate, amount:row=>grossAmount(row),
    typeOf:row=>row.segment === "store" ? "store" : "wholesale",
    types:[["","전체 부문"],["store","매장"],["wholesale","도매"]],
    fields:row=>[row.purchaseNo,won(row.totalAmount),row.memo,row.customerName,
      ...readItems(row.items).flatMap(item=>[item.name,item.qty,item.unitPrice,item.amount,item.unitPrice>0?"":"매입가 미정"]),
      (row as any).sourceCustomer,(row as any).sourceOrderNo,row.segment === "store" ? "매장" : "도매"],
  });

  return (
    <AdminLayout>
      <div className="flow-page erp-page desk-page desk-purchases">
        <div className="eyebrow">Purchases</div>
        <h1 className="desk-title">발주 관리</h1>
        <AdminFold id="AdminPurchases.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">OEM 공장 발주 등록 · 공장 채무 반영</p></AdminFold>

        <details className="desk-fold"><summary>품목별 발주 집계</summary>
        <ItemPeriodSummary endpoint="/api/admin/purchases/item-summary" qtyLabel="발주 수량" amountLabel="발주 금액" detailEndpoint="/api/admin/purchases/item-detail" />
        </details>

        {/* 매입단가 일괄 변경 — 공장 단가가 오른 뒤 그 시점 이후 발주를 한 번에 맞춘다 */}
        <RepriceCard products={products ?? []} />

        {/* 발주 입력 */}
        <details className="desk-fold" ref={formPanel}>
          <summary>{editingId ? `발주 수정 · ${editingNo}` : "발주 등록"}</summary>
          <Card className="mb-6 p-5">
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="entry-purchase-supplier" className="text-xs">공급처 *</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger id="entry-purchase-supplier" data-testid="select-purchase-supplier">
                  <SelectValue placeholder="공급처 선택" />
                </SelectTrigger>
                <SelectContent>
                  {(suppliers ?? []).map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="knit-purchase-day" className="text-xs">발주일 *</Label>
              <Input id="knit-purchase-day" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} data-testid="input-purchase-date" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="purchase-segment" className="text-xs">매입 부문 *</Label>
              <Select value={segment} onValueChange={(v) => setSegment(v as "wholesale" | "store")}>
                <SelectTrigger id="purchase-segment" data-testid="select-purchase-segment"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="wholesale">도매</SelectItem>
                  <SelectItem value="store">매장</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">자체 매장에서 사용할 매입은 매장을 선택하세요. 선택한 부문의 원가로 반영됩니다.</p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="entry-purchase-customer" className="text-xs">거래처 (선택)</Label>
              <Input id="entry-purchase-customer"
                list="purchase-customer-list"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="회원 검색·선택 또는 직접 입력"
                data-testid="input-purchase-customer"
              />
              <datalist id="purchase-customer-list">
                {(customers ?? []).map((c) => (
                  <option key={c.id} value={c.businessName} />
                ))}
              </datalist>
              <p className="text-[11px] text-muted-foreground">이 발주가 어느 거래처를 위한 것인지 지정하면, 품목별 집계에서 거래처별 내역으로 볼 수 있어요.</p>
            </div>
          </div>

          {/* 품목 라인 */}
          <div className="space-y-3">
            {lines.map((l, idx) => (
              <div key={idx} className="desk-purchase-line grid grid-cols-1 gap-2 border border-border p-3 sm:grid-cols-[1fr_1fr_90px_120px_110px_auto]" data-testid={`row-purchase-line-${idx}`}>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">제품</Label>
                  <Select value={l.productId ? String(l.productId) : "manual"} onValueChange={(v) => pickProduct(idx, v)}>
                    <SelectTrigger aria-label={String(idx + 1)+"번째 매입 상품"} data-testid={`select-line-product-${idx}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">직접 입력</SelectItem>
                      {(products ?? []).map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">품목명</Label>
                  <Input value={l.name} onChange={(e) => updateLine(idx, { name: e.target.value })} aria-label={String(idx + 1)+"번째 매입 품목명"} placeholder="품목명" data-testid={`input-line-name-${idx}`} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={"knit-line-qty-" + idx} className="text-[11px] text-muted-foreground">수량</Label>
                  <Input id={"knit-line-qty-" + idx} type="number" step="0.1" min="0" value={l.qty} onChange={(e) => updateLine(idx, { qty: e.target.value })} data-testid={`input-line-qty-${idx}`} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={"knit-line-price-" + idx} className="text-[11px] text-muted-foreground">매입단가</Label>
                  <Input id={"knit-line-price-" + idx} type="number" step="1" min="0" value={l.unitPrice} onChange={(e) => updateLine(idx, { unitPrice: e.target.value })} data-testid={`input-line-price-${idx}`} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">금액</Label>
                  <div className="flex h-9 items-center justify-end px-1 text-sm font-semibold tabular text-foreground">
                    {won(Math.round((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)))}
                  </div>
                </div>
                <div className="flex items-end justify-end">
                  <Button variant="ghost" size="icon" onClick={() => removeLine(idx)} aria-label="라인 삭제" data-testid={`button-remove-line-${idx}`}>
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <Button variant="outline" size="sm" onClick={addLine} className="mt-3" data-testid="button-add-line">
            <Plus className="mr-1.5 h-4 w-4" /> 품목 추가
          </Button>

          <div className="mt-4 space-y-1.5">
            <Label htmlFor="entry-purchase-memo" className="text-xs">메모</Label>
            <Textarea id="entry-purchase-memo" value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="비고" data-testid="input-purchase-memo" />
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
            <div className="space-y-0.5 text-xs text-muted-foreground">
              <div className="flex justify-between gap-6"><span>공급가액</span><span className="tabular text-foreground">{won(total)}</span></div>
              <div className="flex justify-between gap-6"><span>부가세 (10%)</span><span className="tabular text-foreground">{won(Math.round(total * 0.1))}</span></div>
              <div className="flex justify-between gap-6 pt-0.5">
                <span className="text-sm font-semibold text-foreground">합계 (부가세 포함)</span>
                <span className="font-display text-lg font-semibold tabular text-foreground" data-testid="text-purchase-total">{won(total + Math.round(total * 0.1))}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {editingId && (
                <Button variant="ghost" onClick={cancelEdit} disabled={busy} data-testid="button-cancel-edit">
                  취소
                </Button>
              )}
              <Button onClick={submit} disabled={busy} data-testid="button-submit-purchase">
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingId ? "발주 수정" : "발주 등록"}
              </Button>
            </div>
          </div>
        </Card>
        </details>

        {/* 발주 목록 */}
        <Card className="overflow-hidden">
          <div className="desk-directory">
            <h2>발주 목록 {!isLoading && !isError && <small>{results.length}건</small>}</h2>
          </div>
          {controls}
          {isError ? <p className="desk-empty" role="alert">목록을 불러오지 못했습니다. <button onClick={() => void refetch()}>다시 조회</button></p> : isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : active && !results.length ? <p className="desk-empty">검색 결과가 없습니다.</p> : !purchases || purchases.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <PackagePlus className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">등록된 발주가 없습니다.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="desk-table desk-purchase-rows w-full min-w-[860px] text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="sticky-col px-4 py-2 text-left font-medium">발주번호</th>
                    <th className="px-4 py-2 text-left font-medium">발주일</th>
                    <th className="px-4 py-2 text-left font-medium">공급처</th>
                    <th className="px-4 py-2 text-left font-medium">부문</th>
                    <th className="px-4 py-2 text-left font-medium">거래처(주문)</th>
                    <th className="px-4 py-2 text-left font-medium">품목</th>
                    <th className="px-4 py-2 text-right font-medium">합계 (부가세 포함)</th>

                    <th className="px-4 py-2 text-right font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((p) => {
                    const items = readItems(p.items);
                    return (
                      <tr key={p.id} data-testid={`row-purchase-${p.id}`}>
                        <td data-label="발주번호" className="sticky-col px-4 py-3 font-display tabular text-xs font-semibold text-foreground whitespace-nowrap">{p.purchaseNo}{!!(p as any).locked && <small className="purchase-confirmed">출고·정산 확정</small>}</td>
                        <td data-label="발주일" className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{p.purchaseDate}</td>
                        <td data-label="공급처" className="px-4 py-3 text-foreground">{supplierName(p.supplierId)}</td>
                        <td data-label="부문" className="px-4 py-3 text-xs">{p.segment === "store" ? "매장" : "도매"}</td>
                        <td data-label="거래처" className="px-4 py-3 text-xs">
                          {(p as any).sourceCustomer ? (
                            <div>
                              <div className="text-foreground">{(p as any).sourceCustomer}</div>
                              {(p as any).sourceOrderNo && (
                                <div className="font-mono text-[11px] text-muted-foreground">{(p as any).sourceOrderNo}</div>
                              )}
                            </div>
                          ) : (p as any).customerName ? (
                            <div className="text-foreground">{(p as any).customerName}</div>
                          ) : (
                            <span className="text-muted-foreground">직접 등록</span>
                          )}
                        </td>
                        <td data-label="품목" className="px-4 py-3 text-xs text-muted-foreground">
                          {items.length || p.memo ? <details className="purchase-lines">
                            <summary>{items.length ? items[0].name + (items.length>1 ? ` 외 ${items.length-1}개` : "") : "메모 보기"}</summary>
                            <ul aria-label={p.purchaseNo+" 발주 품목"}>
                              {items.map((item,i)=><li key={i}>
                                <strong>{item.name}</strong>
                                <span>수량 {Number.isFinite(item.qty) ? item.qty : "—"} · {item.unitPrice > 0 ? `단가 ${won(item.unitPrice)}` : "매입가 미정"}</span>
                                {item.unitPrice > 0 && Number.isFinite(item.amount) && <span>공급가 {won(item.amount)}</span>}
                              </li>)}
                            </ul>
                            {p.memo && <p>{p.memo}</p>}
                          </details> : "품목 정보 없음"}
                        </td>
                        <td data-label="부가세 포함" className="px-4 py-3 text-right">
                          <div className="font-display tabular font-semibold text-foreground">{displayedTotal(p)}</div>
                          {items.some(item => !(item.unitPrice > 0)) && <div className="text-xs font-medium text-amber-800">매입가 미정 {items.filter(item => !(item.unitPrice > 0)).length}종 제외</div>}
                          <div className="text-xs text-muted-foreground">공급가 {won(p.totalAmount)} · VAT {won(Math.round(p.totalAmount * 0.1))}</div>
                        </td>

                        <td data-label="" className="px-4 py-3 text-right whitespace-nowrap">

                          <Button disabled={!!(p as any).locked} variant="ghost" size="icon" onClick={() => startEdit(p)} aria-label="수정" title={(p as any).locked ? "출고·정산 확정된 발주" : "수정"} data-testid={`button-edit-purchase-${p.id}`}>
                            <Pencil className="h-4 w-4 text-muted-foreground" />
                          </Button>
                          <Button disabled={!!(p as any).locked} variant="ghost" size="icon" onClick={() => remove(p)} aria-label="삭제" data-testid={`button-delete-purchase-${p.id}`}>
                            <Trash2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <BackToSearch target="purchase-lookup" visible={!isError && results.length >= 6} />
        </Card>
      </div>
    </AdminLayout>
  );
}

// 공장 단가가 바뀌었을 때, 그 시점 이후에 이미 쌓인 발주의 단가를 한 번에 맞춘다.
// 바로 고치지 않고 먼저 무엇이 얼마나 바뀌는지 보여준다 — 공장 채무와 매출원가가 함께 움직이기 때문.
function RepriceCard({ products }: { products: Product[] }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState<string>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [price, setPrice] = useState("");
  const [alsoCostPrice, setAlsoCostPrice] = useState(true);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const numericPrice = Math.max(0, Math.round(Number(price.replace(/[^0-9]/g, "")) || 0));
  const ready = !!productId && /^\d{4}-\d{2}-\d{2}$/.test(from) && numericPrice > 0;

  async function loadPreview() {
    if (!ready) return;
    setBusy(true);
    try {
      const q = `productId=${productId}&from=${from}&to=${to || "2099-12-31"}&unitPrice=${numericPrice}`;
      const res = await apiRequest("GET", `/api/admin/purchases/reprice/preview?${q}`);
      setPreview(await res.json());
    } catch (e: any) {
      toast({ variant: "destructive", title: "미리보기 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!preview || preview.summary.count === 0) return;
    const msg =
      `${preview.productName} 단가를 ${won(numericPrice)}으로 바꿉니다.\n` +
      `발주 ${preview.summary.count}건 · 공장 채무 ${preview.summary.diff >= 0 ? "+" : ""}${won(preview.summary.diff)}\n` +

      `\n계속할까요?`;
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      const res = await apiRequest("POST", "/api/admin/purchases/reprice", {
        productId: Number(productId),
        from,
        to: to || "2099-12-31",
        unitPrice: numericPrice,
        alsoCostPrice,
      });
      const body = await res.json();
      toast({ title: body.message, description: alsoCostPrice ? "상품의 매입원가도 함께 바꿨습니다." : undefined });
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
    } catch (e: any) {
      toast({ variant: "destructive", title: "변경 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6 p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
        data-testid="button-reprice-toggle"
      >
        <span className="text-sm font-semibold text-foreground">매입단가 일괄 변경</span>
        <span className="text-xs text-muted-foreground">{open ? "접기" : "펼치기"}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <p className="break-keep text-xs leading-relaxed text-muted-foreground">
            공장 단가가 오른 경우, 그 시점 이후에 이미 등록된 발주의 단가를 한 번에 맞춥니다.
            발주 금액이 바뀌면 공장 채무와 매출원가도 함께 움직이니, 먼저 미리보기로 확인하세요.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="entry-reprice-product" className="text-xs">상품 *</Label>
              <Select value={productId} onValueChange={(v) => { setProductId(v); setPreview(null); }}>
                <SelectTrigger id="entry-reprice-product" data-testid="select-reprice-product">
                  <SelectValue placeholder="상품 선택" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-reprice-cost" className="text-xs">새 매입단가 *</Label>
              <Input id="entry-reprice-cost"
                inputMode="numeric"
                value={price}
                onChange={(e) => { setPrice(e.target.value.replace(/[^0-9]/g, "")); setPreview(null); }}
                placeholder="예: 21900"
                data-testid="input-reprice-price"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="knit-reprice-start" className="text-xs">적용 시작일 *</Label>
              <Input id="knit-reprice-start" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreview(null); }} data-testid="input-reprice-from" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="knit-reprice-end" className="text-xs">종료일 <span className="font-normal text-muted-foreground">(비우면 오늘까지 전부)</span></Label>
              <Input id="knit-reprice-end" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreview(null); }} data-testid="input-reprice-to" />
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5">
            <Checkbox checked={alsoCostPrice} onCheckedChange={(v) => setAlsoCostPrice(!!v)} data-testid="check-reprice-costprice" />
            <span className="text-sm leading-snug text-foreground break-keep">
              상품의 매입원가도 함께 바꾸기
              <span className="mt-0.5 block text-xs text-muted-foreground">
                앞으로 들어올 자동발주와 매장 내부 계정 주문의 단가에 쓰입니다. 꺼두면 이미 쌓인 발주만 고칩니다.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={loadPreview} disabled={!ready || busy} data-testid="button-reprice-preview">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              미리보기
            </Button>
            {preview && preview.summary.count > 0 && (
              <Button onClick={apply} disabled={busy} data-testid="button-reprice-apply">적용하기</Button>
            )}
          </div>

          {preview && (
            preview.summary.count === 0 ? (
              <p className="text-sm text-muted-foreground">해당 기간에 단가를 바꿀 발주가 없습니다. (이미 새 단가이거나 그 품목이 든 발주가 없습니다)</p>
            ) : (
              <div className="space-y-2">
                <div className="border border-border bg-muted/30 px-4 py-3 text-sm break-keep">
                  <div className="font-semibold text-foreground">
                    발주 {preview.summary.count}건 · 공장 채무 {preview.summary.diff >= 0 ? "+" : ""}{won(preview.summary.diff)}
                  </div>

                </div>
                <div className="table-scroll">
                  <table className="w-full min-w-[560px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="px-2 py-1.5 text-left font-medium">발주번호</th>
                        <th className="px-2 py-1.5 text-left font-medium">발주일</th>
                        <th className="px-2 py-1.5 text-right font-medium">수량</th>
                        <th className="px-2 py-1.5 text-right font-medium">기존 단가</th>
                        <th className="px-2 py-1.5 text-right font-medium">발주 금액</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {preview.rows.map((r: any) => (
                        <tr key={r.id}>
                          <td className="px-2 py-1.5 text-foreground">
                            {r.purchaseNo}

                          </td>
                          <td className="px-2 py-1.5 tabular text-muted-foreground">{r.purchaseDate.replace(/-/g, ".")}</td>
                          <td className="px-2 py-1.5 text-right tabular text-foreground">{r.qty}</td>
                          <td className="px-2 py-1.5 text-right tabular text-muted-foreground">{won(r.oldUnitPrice)}</td>
                          <td className="px-2 py-1.5 text-right tabular text-foreground">
                            {won(r.oldTotal)} <span className="text-muted-foreground">→</span>{" "}
                            <strong>{won(r.newTotal)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </Card>
  );
}
