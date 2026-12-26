import { mixMessage, newMixShortages } from "@shared/mix-minimum";
import { LocateRow, SectionLinks } from "@/components/AdminDeskTools";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg, won, CATEGORY_LABEL } from "@/lib/format";
import type { Order, OrderItem, Product, Customer, CustomerPrice } from "@shared/schema";
import { Plus, Minus, Trash2, Loader2, X } from "lucide-react";

interface EditItem {
  // null = 단발성(직접입력) 품목
  productId: number | null;
  name: string;
  category: string;
  unitPrice: number;
  qty: number;
}

interface Props {
  order: Order;
  // "customer" → PATCH /api/orders/:id, "admin" → PATCH /api/admin/orders/:id
  mode: "customer" | "admin";
  onDone: () => void;
  onCancel: () => void;
}

export function OrderItemsEditor({ order, mode, onDone, onCancel }: Props) {
  const { toast } = useToast();
  const { data: products } = useQuery<Product[]>({ queryKey: ["/api/products"] });
  const { data: categoryRows } = useQuery<any[]>({ queryKey: ["/api/product-categories"] });

  // 관리자 수정 시: 이 주문 거래처의 등록단가(커스텀) + 매장 내부 계정 여부를 반영해 단가 결정
  const isAdmin = mode === "admin";
  // 정액 할인 — 기존 주문에 걸린 값을 초기값으로
  const [discountInput, setDiscountInput] = useState(
    ((order as any).discountAmount ?? 0) > 0 ? String((order as any).discountAmount) : "",
  );
  const [discountLabel, setDiscountLabel] = useState(((order as any).discountLabel ?? "") as string);
  const { data: adminPrices } = useQuery<CustomerPrice[]>({
    queryKey: [`/api/admin/customers/${order.customerId}/prices`],
    enabled: isAdmin,
  });
  const { data: adminCustomers } = useQuery<Customer[]>({
    queryKey: ["/api/admin/customers"],
    enabled: isAdmin,
  });
  const overrideMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of adminPrices ?? []) m.set(p.productId, p.price);
    return m;
  }, [adminPrices]);
  const isStoreCustomer = useMemo(
    () => !!((adminCustomers ?? []).find((c) => c.id === order.customerId) as any)?.isStore,
    [adminCustomers, order.customerId],
  );

  // 품목 추가 시 단가: 관리자+매장 → 매입원가, 관리자 → 등록단가 ?? 기본가, 거래처 → effectivePrice ?? 기본가
  function priceOf(p: Product): number {
    if (isAdmin) {
      if (isStoreCustomer) return (p as any).costPrice ?? 0;
      return overrideMap.get(p.id) ?? p.price;
    }
    return (p as any).effectivePrice ?? p.price;
  }

  const initialItems: OrderItem[] = useMemo(() => {
    try {
      return JSON.parse(order.items);
    } catch {
      return [];
    }
  }, [order.items]);

  const [items, setItems] = useState<EditItem[]>(
    initialItems.map((i) => ({
      productId: i.productId,
      name: i.name,
      category: i.category,
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
  );
  const [desiredDate, setDesiredDate] = useState(order.desiredDate ?? "");
  const [note, setNote] = useState(order.note ?? "");
  const [quickRequest, setQuickRequest] = useState((order as any).quickRequest === 1);
  const [addProductId, setAddProductId] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const itemsTotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  // 정액 할인(관리자 전용) — 공급가액에서 빼므로 부가세도 함께 줄어든다
  const discountRaw = Math.max(0, Math.round(Number(discountInput.replace(/[^0-9]/g, "")) || 0));
  const discountTooBig = isAdmin && discountRaw > itemsTotal;
  const discount = isAdmin ? Math.min(discountRaw, itemsTotal) : 0;
  const supplyAmount = itemsTotal - discount;
  const vat = Math.round(supplyAmount * 0.1);
  const total = supplyAmount + vat;

  // 관리자는 손상·반품 차감을 위해 음수 수량을 넣을 수 있다. 0은 의미가 없어 건너뛴다.
  // 거래처가 직접 고칠 때는 예전처럼 1 미만으로 내려가지 않는다.
  // 줄은 상품 ID가 아니라 '몇 번째 줄'로 다룬다.
  // 단발성(직접입력) 품목은 상품 ID가 없고, 같은 이름을 두 줄 넣을 수도 있기 때문이다.
  function setQty(idx: number, qty: number) {
    if (isAdmin) {
      if (qty === 0) return;
    } else if (qty < 1) {
      return;
    }
    setItems((prev) => prev.map((i, n) => (n === idx ? { ...i, qty } : i)));
  }

  // 수량 칸에 "-"만 찍힌 중간 상태를 허용하려고 입력 중 문자열을 따로 들고 있는다
  const [qtyDraft, setQtyDraft] = useState<Record<number, string>>({});
  function clearDraft(idx: number) {
    setQtyDraft((d) => {
      if (!(idx in d)) return d;
      const n = { ...d };
      delete n[idx];
      return n;
    });
  }

  // +/- 버튼은 관리자 모드에서 0을 건너뛴다 (1 → -1, -1 → 1)
  function stepQty(idx: number, delta: number) {
    const cur = items[idx]?.qty ?? 0;
    let next = cur + delta;
    if (isAdmin && next === 0) next = cur + delta * 2;
    clearDraft(idx);
    setQty(idx, next);
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, n) => n !== idx));
    setQtyDraft({});
  }

  // 단발성(직접입력) 품목 — 상품 마스터에 없는 것을 이름·단가만 적어 한 번 파는 경우
  function addCustomLine() {
    setItems((prev) => [...prev, { productId: null, name: "", category: "", unitPrice: 0, qty: 1 }]);
  }
  function updateCustomLine(idx: number, patch: Partial<EditItem>) {
    setItems((prev) => prev.map((i, n) => (n === idx ? { ...i, ...patch } : i)));
  }

  function addProduct() {
    const pid = Number(addProductId);
    if (!pid) return;
    if (items.some((i) => i.productId === pid)) {
      toast({ title: "이미 추가된 품목입니다.", variant: "destructive" });
      return;
    }
    const p = products?.find((pp) => pp.id === pid);
    if (!p) return;
    const unitPrice = priceOf(p);
    setItems((prev) => [
      ...prev,
      { productId: p.id, name: p.name, category: p.category, unitPrice, qty: 1 },
    ]);
    setAddProductId("");
  }

  const availableToAdd = (products ?? []).filter(
    (p) => p.available === 1 && !items.some((i) => i.productId === p.id),
  );

  // 저장 시점에 서버가 거절하지 않도록, 장바구니와 동일한 규칙을 화면에서 미리 검증한다.
  const beanKeys = new Set(
    categoryRows && categoryRows.length > 0
      ? categoryRows.filter((c: any) => c.isBean).map((c: any) => c.key)
      : ["blend", "decaf", "single", "single_espresso", "single_filter"],
  );
  const minMap = new Map<number, number>((products ?? []).map((p) => [p.id, (p as any).minOrderQty ?? 0]));
  const isSampleOrder = (order as any).isSample === 1;
  const beanQty = items.filter((i) => beanKeys.has(i.category)).reduce((s, i) => s + i.qty, 0);
  // 차감(음수) 라인이 있는 주문은 손상·반품 처리이므로 최소 주문량 규칙을 적용하지 않는다.
  // 관리자가 고치는 주문도 마찬가지 — 대리 주문과 같은 원칙으로 최소 주문 규칙을 적용하지 않는다.
  const hasDeduction = items.some((i) => i.qty < 0);
  const skipMinRules = isAdmin || isSampleOrder || hasDeduction;
  const belowMin = !skipMinRules && beanQty > 0 && beanQty < 5;
  const minViolations = skipMinRules
    ? []
    : items
        .map((i) => ({ name: i.name, qty: i.qty, min: i.productId == null ? 0 : (minMap.get(i.productId) ?? 0) }))
        .filter((v) => v.min > 0 && v.qty > 0 && v.qty < v.min);
  let savedItems: any[] = [];
  try { savedItems = JSON.parse(order.items); } catch { /* 서버에서 다시 확인한다 */ }
  const mixShort = skipMinRules ? [] : newMixShortages(categoryRows, items, savedItems);
  const blocked = belowMin || minViolations.length > 0 || mixShort.length > 0 || discountTooBig;

  async function submit() {
    if (blocked) {
      toast({ title: "주문 조건을 확인해 주세요.", variant: "destructive" });
      return;
    }
    if (items.length === 0) {
      toast({ title: "주문 품목을 선택해 주세요.", variant: "destructive" });
      return;
    }
    if (items.some((i) => i.productId == null && !i.name.trim())) {
      toast({ title: "단발성 품목의 이름을 입력해 주세요.", variant: "destructive" });
      return;
    }
    setSaving(true);
    const body = {
      items: items.map((i) => ({
        productId: i.productId,
        name: i.name.trim(),
        category: i.category,
        unitPrice: i.unitPrice,
        qty: i.qty,
        amount: i.unitPrice * i.qty,
      })),
      ...(isAdmin ? { desiredDate } : {}),
      note,
      quickRequest,
      // 할인은 관리자만 건드릴 수 있다. 거래처 수정 요청에는 아예 싣지 않는다.
      ...(isAdmin ? { discountAmount: discountRaw, discountLabel: discountLabel.trim() } : {}),
    };
    const url = mode === "admin" ? `/api/admin/orders/${order.id}` : `/api/orders/${order.id}`;
    try {
      await apiRequest("PATCH", url, body);
      queryClient.invalidateQueries({ queryKey: ["/api/orders", String(order.id)] });
      queryClient.invalidateQueries({ queryKey: ["/api/orders/mine"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      toast({ title: "주문이 수정되었습니다." });
      onDone();
    } catch (err: any) {
      toast({ title: "수정 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={isAdmin ? "admin-desk order-revision space-y-5 border-t border-border pt-5" : "space-y-5 border-t border-border pt-5"} data-testid="order-items-editor">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold text-foreground">주문 수정</h2>
        <button
          onClick={onCancel}
          className="p-1 text-muted-foreground hover-elevate"
          aria-label="수정 취소"
          data-testid="button-close-editor"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isAdmin && <>
        <SectionLinks label="주문 수정 항목" items={[
          ["revision-add","품목 추가"],["edit-note","요청사항"],["revision-discount","할인"],["revision-total","합계"]
        ]}/>
        <LocateRow label="수정할 품목 찾기" placeholder="품목명으로 위치 찾기"
          items={items.map((item,i) => ({id: "revision-line-"+i, text: (i+1)+" · "+(item.name || "직접 입력 품목")}))}/>
      </>}

      {/* 품목 리스트 */}
      <div className="space-y-2.5">
        {items.map((i, idx) => {
          const custom = i.productId == null;
          return (
          <div
            key={idx}
            className="flex flex-col gap-2 border-t border-border py-3 sm:flex-row sm:items-center"
            id={isAdmin ? "revision-line-"+idx : undefined} tabIndex={isAdmin ? -1 : undefined}
            data-testid={`row-edit-${idx}`}
          >
            <div className="min-w-0 flex-1">
              {custom ? (
                /* 단발성 품목 — 이름과 단가를 직접 적는다 */
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_120px]">
                  <Input
                    value={i.name}
                    onChange={(e) => updateCustomLine(idx, { name: e.target.value })}
                    placeholder="품목명 (예: 드립백 세트)"
                    aria-label={`직접 입력 품목 ${idx+1} 이름`} data-testid={`input-edit-custom-name-${idx}`}
                  />
                  <Input
                    inputMode="numeric"
                    value={i.unitPrice ? String(i.unitPrice) : ""}
                    onChange={(e) =>
                      updateCustomLine(idx, { unitPrice: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })
                    }
                    placeholder="단가"
                    aria-label={`직접 입력 품목 ${idx+1} 단가`} data-testid={`input-edit-custom-price-${idx}`}
                  />
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{i.name}</span>
                    <span className="shrink-0 py-0.5 font-ui text-xs tracking-wide text-muted-foreground">
                      {CATEGORY_LABEL[i.category] ?? i.category}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">단가 {won(i.unitPrice)}</div>
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <div className="flex items-center border-b border-border">
                <button
                  onClick={() => stepQty(idx, -1)}
                  className="grid min-h-11 min-w-11 place-items-center text-muted-foreground hover:underline"
                  aria-label={isAdmin ? (i.name || (idx+1)+"번 품목")+" 수량 감소" : "수량 감소"}
                  data-testid={`button-edit-minus-${idx}`}
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                {isAdmin ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={qtyDraft[idx] ?? String(i.qty)}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!/^-?\d*$/.test(v)) return;
                      setQtyDraft((d) => ({ ...d, [idx]: v }));
                      const n = Number(v);
                      if (v !== "" && v !== "-" && Number.isInteger(n) && n !== 0) setQty(idx, n);
                    }}
                    onBlur={() => clearDraft(idx)}
                    className={`w-14 border-x border-border bg-transparent py-1.5 text-center text-sm font-semibold tabular outline-none ${i.qty < 0 ? "text-destructive" : "text-foreground"}`}
                    aria-label={isAdmin ? (i.name || (idx+1)+"번 품목")+" 수량" : "수량"}
                    data-testid={`input-edit-qty-${idx}`}
                  />
                ) : (
                  <span className="w-8 text-center text-sm font-semibold tabular">{i.qty}</span>
                )}
                <button
                  onClick={() => stepQty(idx, +1)}
                  className="grid min-h-11 min-w-11 place-items-center text-muted-foreground hover:underline"
                  aria-label={isAdmin ? (i.name || (idx+1)+"번 품목")+" 수량 증가" : "수량 증가"}
                  data-testid={`button-edit-plus-${idx}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="w-24 text-right text-sm font-semibold tabular text-foreground">
                {won(i.unitPrice * i.qty)}
              </div>
              <button
                onClick={() => removeItem(idx)}
                className="p-1.5 text-muted-foreground hover-elevate"
                aria-label={isAdmin ? (i.name || (idx+1)+"번 품목")+" 삭제" : "삭제"}
                data-testid={`button-edit-remove-${idx}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
          );
        })}
        {items.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            품목이 없습니다. 아래에서 품목을 추가해 주세요.
          </p>
        )}
      </div>

      {/* 품목 추가 */}
      <div id="revision-add" tabIndex={-1} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="revision-add-product" className="text-xs">품목 추가</Label>
          <Select value={addProductId} onValueChange={setAddProductId}>
            <SelectTrigger id="revision-add-product" data-testid="select-add-product">
              <SelectValue placeholder="상품 선택" />
            </SelectTrigger>
            <SelectContent>
              {availableToAdd.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">추가할 상품이 없습니다.</div>
              ) : (
                availableToAdd.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name} · {won(priceOf(p))}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="outline"
          onClick={addProduct}
          disabled={!addProductId}
          data-testid="button-add-product"
        >
          <Plus className="mr-1.5 h-4 w-4" /> 추가
        </Button>
        {isAdmin && (
          <Button variant="ghost" onClick={addCustomLine} data-testid="button-add-custom-line">
            <Plus className="mr-1.5 h-4 w-4" /> 단발성 품목
          </Button>
        )}
      </div>

      {/* 기존 희망 납품일은 관리자만 수정한다. 고객 수정 시에는 기존 값을 보존한다. */}
      {isAdmin && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-desired" className="text-xs">희망 납품일</Label>
          <Input
            id="edit-desired"
            type="date"
            value={desiredDate}
            onChange={(e) => setDesiredDate(e.target.value)}
            data-testid="input-edit-desired-date"
          />
        </div>
      </div>}
      <div className="space-y-1.5">
        <Label htmlFor="edit-note" className="text-xs">요청사항</Label>
        <Textarea
          id="edit-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="예: 홀빈으로 주세요 / 오전 배송 희망 등"
          data-testid="input-edit-note"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
        <input
          type="checkbox"
          checked={quickRequest}
          onChange={(e) => setQuickRequest(e.target.checked)}
          className="h-4 w-4 accent-foreground"
          data-testid="checkbox-edit-quick-request"
        />
        퀵 요청
      </label>

      {/* 정액 할인 (관리자 전용) */}
      {isAdmin && (
        <div className="space-y-2 border-t border-border pt-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="space-y-1.5">
              <Label htmlFor="revision-discount" className="text-xs">할인 금액 (공급가액에서 차감)</Label>
              <Input
                inputMode="numeric"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="예: 200000"
                id="revision-discount" data-testid="input-edit-discount"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="revision-reason" className="text-xs">할인 사유 (선택)</Label>
              <Input
                value={discountLabel}
                onChange={(e) => setDiscountLabel(e.target.value)}
                placeholder="예: 8월 프로모션"
                maxLength={60}
                id="revision-reason" data-testid="input-edit-discount-label"
              />
            </div>
          </div>
          {discountTooBig ? (
            <p className="text-xs text-destructive">할인 금액이 품목 합계({won(itemsTotal)})보다 큽니다.</p>
          ) : discount > 0 ? (
            <p className="text-xs leading-relaxed text-muted-foreground break-keep">
              공급가액에서 {won(discount)}을 빼므로 부가세도 {won(Math.round(discount * 0.1))} 줄어듭니다.
              거래처가 실제로 덜 내는 금액은 <strong className="text-foreground">{won(discount + Math.round(discount * 0.1))}</strong>입니다.
            </p>
          ) : null}
        </div>
      )}

      {/* 합계 */}
      <div id="revision-total" tabIndex={-1} className="space-y-2 border-t border-border pt-4 text-sm">
        {discount > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>품목 합계</span>
            <span className="tabular text-foreground">{won(itemsTotal)}</span>
          </div>
        )}
        {discount > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>할인{discountLabel.trim() ? ` (${discountLabel.trim()})` : ""}</span>
            <span className="tabular text-foreground">− {won(discount)}</span>
          </div>
        )}
        <div className="flex justify-between text-muted-foreground">
          <span>공급가액</span>
          <span className="tabular text-foreground">{won(supplyAmount)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>부가세 (10%)</span>
          <span className="tabular text-foreground">{won(vat)}</span>
        </div>
        <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
          <span className="text-foreground">합계</span>
          <span className="font-ui tabular text-foreground" data-testid="text-edit-total">{won(total)}</span>
        </div>
      </div>

      {isAdmin && hasDeduction && (
        <div className="border-t border-border pt-3 text-sm text-[#a03d21]" data-testid="text-edit-deduction">
          <p>수량이 음수인 품목이 있습니다. 손상·반품 차감으로 처리됩니다.</p>
          <p className="mt-1">그만큼 주문 합계가 줄고, 세금계산서에도 차감된 금액으로 반영됩니다. 이 주문에서는 공장 자동발주가 생성되지 않습니다.</p>
        </div>
      )}

      {/* 저장이 막히는 이유를 미리 보여준다 (저장 눌렀다가 거절당하지 않도록) */}
      {blocked && (
        <div className="border-t border-border pt-3 text-sm text-destructive" data-testid="text-edit-blocked">
          {belowMin && <p>원두는 최소 5kg(수량 5개)부터 주문 가능합니다. 현재 {beanQty}개 — {5 - beanQty}개 더 필요합니다.</p>}
          {mixShort.map((s) => <p key={s.key}>{mixMessage(s)}</p>)}
          {minViolations.map((v) => (
            <p key={v.name}>‘{v.name}’은(는) 최소 {v.min}개부터 주문 가능합니다. (현재 {v.qty}개)</p>
          ))}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={saving} data-testid="button-cancel-edit">
          취소
        </Button>
        <Button onClick={submit} disabled={saving || blocked} data-testid="button-save-edit">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          수정 저장
        </Button>
      </div>
    </section>
  );
}
