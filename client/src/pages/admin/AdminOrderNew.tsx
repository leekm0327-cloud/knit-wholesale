import { matchesSearch, ResetFilters, ListRetry } from "@/components/AdminListTools";
import "./admin-sales.css";
import { AdminFold } from "@/components/AdminFold";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { won } from "@/lib/format";
import { errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import type { Customer, Product, CustomerPrice } from "@shared/schema";
import { Plus, Trash2, Loader2, ShoppingCart } from "lucide-react";


// productId 가 null 이면 단발성(직접입력) 품목 — 이름과 단가를 그때그때 적는다.
type CartLine = { productId: number | null; qty: number; name?: string; unitPrice?: number };

export default function AdminOrderNew() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [customerId, setCustomerId] = useState<string>("");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [addProductId, setAddProductId] = useState<string>("");
  const [desiredDate, setDesiredDate] = useState("");
  const [note, setNote] = useState("");
  const [quickRequest, setQuickRequest] = useState(false);
  // 정액 할인 — 문자열로 들고 있다가 보낼 때만 숫자로 바꾼다 (입력 중 0이 끼는 것 방지)
  const [discountInput, setDiscountInput] = useState("");
  const [discountLabel, setDiscountLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // 거래처 목록 (승인/활성 거래처)
  const { data: customers, isLoading: loadingCustomers, isError: customersError, refetch: retryCustomers } = useQuery<Customer[]>({
    queryKey: ["/api/admin/customers"],
  });
  // 전체 상품 목록
  const { data: products, isLoading: loadingProducts, isError: productsError, refetch: retryProducts } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });
  // 카테고리(원두 여부)
  // 선택 거래처의 등록 단가 오버라이드
  const numericCustomerId = customerId ? Number(customerId) : 0;
  const { data: prices } = useQuery<CustomerPrice[]>({
    queryKey: [`/api/admin/customers/${numericCustomerId}/prices`],
    enabled: numericCustomerId > 0,
  });

  const customerList = useMemo(
    () => (customers ?? []).filter((c) => c.role === "customer"),
    [customers],
  );
  const availableProducts = useMemo(
    () => (products ?? []).filter((p) => p.available),
    [products],
  );

  const priceMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of prices ?? []) m.set(p.productId, p.price);
    return m;
  }, [prices]);

  // 선택 거래처가 '매장 내부 계정'이면 매입원가(costPrice) 기준으로 계상
  const selectedIsStore = useMemo(
    () => !!((customers ?? []).find((c) => c.id === numericCustomerId) as any)?.isStore,
    [customers, numericCustomerId],
  );

  // 매장 계정 = 매입원가 / 그 외 = 거래처 등록단가(있으면) ?? 기본가
  function unitPriceOf(product: Product): number {
    if (selectedIsStore) return (product as any).costPrice ?? 0;
    return priceMap.get(product.id) ?? product.price;
  }

  const productById = useMemo(() => {
    const m = new Map<number, Product>();
    for (const p of products ?? []) m.set(p.id, p);
    return m;
  }, [products]);

  const cartRows = useMemo(() => {
    return lines
      .map((l, idx) => {
        if (l.productId == null) {
          const unitPrice = Math.max(0, Math.round(l.unitPrice ?? 0));
          return {
            idx,
            custom: true as const,
            productId: null,
            name: l.name ?? "",
            category: "",
            minOrderQty: 0,
            qty: l.qty,
            unitPrice,
            amount: unitPrice * l.qty,
            hasCustomPrice: false,
          };
        }
        const product = productById.get(l.productId);
        if (!product) return null;
        const unitPrice = unitPriceOf(product);
        return {
          idx,
          custom: false as const,
          productId: product.id,
          name: product.name,
          category: product.category,
          minOrderQty: (product as any).minOrderQty ?? 0,
          qty: l.qty,
          unitPrice,
          amount: unitPrice * l.qty,
          hasCustomPrice: priceMap.has(product.id),
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, productById, priceMap]);

  const itemsTotal = cartRows.reduce((s, r) => s + r.amount, 0);
  // 할인은 공급가액에서 뺀다 → 부가세도 줄어든 공급가액 기준
  const discountRaw = Math.max(0, Math.round(Number(discountInput.replace(/[^0-9]/g, "")) || 0));
  const discountTooBig = discountRaw > itemsTotal;
  const discount = Math.min(discountRaw, itemsTotal);
  const supplyAmount = itemsTotal - discount;
  const vat = Math.round(supplyAmount * 0.1);
  const totalAmount = supplyAmount + vat;

  // 관리자 대리 주문에는 최소 주문 규칙(원두 5kg, 상품별 최소수량)을 적용하지 않는다.
  // 거래처 사정에 맞춰 대표가 직접 넣는 주문이라 거래처 종류와 무관하게 자유롭게 담을 수 있다.
  // 거래처가 주문 화면에서 직접 넣을 때는 규칙이 그대로 살아 있다.

  function addLine() {
    const pid = Number(addProductId);
    if (!pid) return;
    setLines((prev) => {
      const exist = prev.find((l) => l.productId === pid);
      if (exist) return prev.map((l) => (l.productId === pid ? { ...l, qty: l.qty + 1 } : l));
      return [...prev, { productId: pid, qty: 1 }];
    });
    setAddProductId("");
  }
  // 단발성(직접입력) 품목 — 상품 관리에 등록하지 않고 이번 주문에만 파는 것
  function addCustomLine() {
    setLines((prev) => [...prev, { productId: null, qty: 1, name: "", unitPrice: 0 }]);
  }
  function updateCustomLine(idx: number, patch: Partial<CartLine>) {
    setLines((prev) => prev.map((l, n) => (n === idx ? { ...l, ...patch } : l)));
  }
  // 수량 칸에 "-"만 찍힌 중간 상태를 허용하려고 입력 중 문자열을 따로 들고 있는다.
  // 줄은 상품 ID가 아니라 '몇 번째 줄'로 다룬다 — 단발성 품목은 ID가 없기 때문.
  const [qtyDraft, setQtyDraft] = useState<Record<number, string>>({});

  // 관리자 대리 주문은 손상·반품 차감을 위해 음수 수량을 허용한다. 0만 막는다.
  function setQty(idx: number, qty: number) {
    if (qty === 0 || !Number.isInteger(qty)) return;
    setLines((prev) => prev.map((l, n) => (n === idx ? { ...l, qty } : l)));
  }
  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, n) => n !== idx));
    setQtyDraft({});
  }

  async function submit() {
    if (!numericCustomerId) {
      toast({ variant: "destructive", title: "거래처를 선택해 주세요." });
      return;
    }
    if (cartRows.length === 0) {
      toast({ variant: "destructive", title: "주문 품목을 추가해 주세요." });
      return;
    }
    if (cartRows.some((r) => r.custom && !r.name.trim())) {
      toast({ variant: "destructive", title: "단발성 품목의 이름을 입력해 주세요." });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        customerId: numericCustomerId,
        items: cartRows.map((r) => ({
          productId: r.productId,
          name: r.name.trim(),
          category: r.category,
          unitPrice: r.unitPrice,
          qty: r.qty,
          amount: r.amount,
        })),
        desiredDate,
        note,
        quickRequest,
        discountAmount: discountRaw,
        discountLabel: discountLabel.trim(),
      };
      const res = await apiRequest("POST", "/api/admin/orders", payload);
      const data = await res.json();
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
      toast({ title: "대리 주문 생성 완료", description: `주문번호 ${data.orderNo}` });
      navigate(`/admin/orders/${data.orderId ?? data.id}`);
    } catch (e) {
      toast({ variant: "destructive", title: "주문 생성 실패", description: errMsg(e) });
    } finally {
      setSubmitting(false);
    }
  }

  const [buyer, setBuyer] = useState("");
  const [goods, setGoods] = useState("");
  const matchingCustomers = customerList.filter(c =>
    matchesSearch(buyer,[c.businessName, c.managerName, c.phone]));
  const matchingProducts = availableProducts.filter(p => matchesSearch(goods, [p.name]));
  const selectedCustomer = customerList.find((c) => c.id === numericCustomerId);

  return (
    <AdminLayout>
      <div className="flow-page erp-page sales-page sales-new">
        <div className="mb-6">
          <div className="eyebrow">Orders</div>
          <h1 className="font-display mt-1 text-xl font-semibold text-foreground">대리 주문 입력</h1>
          <AdminFold id="AdminOrderNew.tsx-intro-0"><p className="mt-1 text-sm text-muted-foreground">
            거래처를 대신하여 도매 주문을 생성합니다. 거래처 등록 단가가 자동 적용됩니다.
          </p></AdminFold>
        </div>

        {customersError || productsError ? <ListRetry subject="거래처·상품 목록" retry={()=>{ if (customersError) void retryCustomers(); if (productsError) void retryProducts(); }} /> : loadingCustomers || loadingProducts ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="space-y-4">
            {/* 거래처 선택 */}
            <Card className="p-5">
              <label htmlFor="order-customer" className="mb-2 block text-sm font-semibold text-foreground">01　거래처 선택</label>
              <div className="sales-tools">
                <input type="search" aria-label="상호·담당자·연락처" placeholder="상호·담당자·연락처" value={buyer} onChange={e => setBuyer(e.target.value)} />
                <ResetFilters active={!!buyer} reset={()=>setBuyer("")} />
                <small aria-live="polite">{matchingCustomers.length}곳</small>
              </div>
              {selectedCustomer && lines.length > 0 && <p className="sales-warning">거래처를 변경하면 담은 품목이 비워집니다.</p>}
              <Select
                value={customerId}
                onValueChange={(v) => {
                  setBuyer("");
                  setCustomerId(v);
                  setLines([]);
                }}
              >
                <SelectTrigger id="order-customer" data-testid="select-admin-order-customer">
                  <SelectValue placeholder="거래처를 선택하세요">{selectedCustomer && selectedCustomer.businessName + " (" + selectedCustomer.managerName + ")"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {!matchingCustomers.length && <p className="sales-empty">검색 결과가 없습니다.</p>}
                  {matchingCustomers.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.businessName} ({c.managerName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedCustomer && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {selectedCustomer.phone} · 결제: {selectedCustomer.paymentMethod}
                </p>
              )}
            </Card>

            {/* 품목 추가 */}
            <Card className="p-5">
              <label htmlFor="order-product" className="mb-2 block text-sm font-semibold text-foreground">02　품목 추가</label>
              <div className="sales-tools">
                <input type="search" aria-label="상품명" placeholder="상품명" value={goods} onChange={e => { setGoods(e.target.value); setAddProductId(""); }} />
                <ResetFilters active={!!goods} reset={()=>setGoods("")} />
                <small aria-live="polite">{matchingProducts.length}종</small>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select value={addProductId} onValueChange={setAddProductId}>
                  <SelectTrigger className="sales-product flex-1 min-w-0" id="order-product" data-testid="select-admin-order-product">
                    <SelectValue placeholder="상품을 선택하세요" />
                  </SelectTrigger>
                  <SelectContent>
                    {!matchingProducts.length && <p className="sales-empty">검색 결과가 없습니다.</p>}
                    {matchingProducts.map((p) => {
                      const up = numericCustomerId ? unitPriceOf(p) : p.price;
                      return (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name} — {won(up)}
                          {numericCustomerId && priceMap.has(p.id) ? " (등록단가)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={addLine}
                  disabled={!addProductId}
                  data-testid="button-admin-order-add-item"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  담기
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={addCustomLine}
                  data-testid="button-admin-order-add-custom"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  단발성 품목
                </Button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground break-keep">
                {!numericCustomerId && "거래처를 먼저 선택하면 해당 거래처 등록 단가로 미리보기됩니다. "}
                상품 관리에 없는 것을 이번 주문에만 팔 때는 <strong className="text-foreground">단발성 품목</strong>으로
                이름과 단가를 직접 적으세요. 원두로 잡히지 않으므로 5kg 최소주문 계산과 공장 자동발주에는 들어가지 않습니다.
              </p>
            </Card>

            {/* 담긴 품목 */}
            <Card className="p-5">
              <div className="mb-3 flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-semibold text-foreground">03　주문 품목 · {cartRows.length}종</span>
              </div>
              {cartRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">담긴 품목이 없습니다.</p>
              ) : (
                <div className="space-y-2">
                  {cartRows.map((r) => (
                    <div
                      key={r.idx}
                      className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3"
                      data-testid={`row-admin-order-item-${r.idx}`}
                    >
                      <div className="min-w-[160px] flex-1">
                        {r.custom ? (
                          /* 단발성 품목 — 이름과 단가를 직접 적는다 */
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_110px]">
                            <Input
                              value={r.name}
                              onChange={(e) => updateCustomLine(r.idx, { name: e.target.value })}
                              placeholder="품목명 (예: 드립백 세트)"
                              data-testid={`input-admin-custom-name-${r.idx}`}
                            />
                            <Input
                              inputMode="numeric"
                              value={r.unitPrice ? String(r.unitPrice) : ""}
                              onChange={(e) =>
                                updateCustomLine(r.idx, {
                                  unitPrice: Number(e.target.value.replace(/[^0-9]/g, "")) || 0,
                                })
                              }
                              placeholder="단가"
                              data-testid={`input-admin-custom-price-${r.idx}`}
                            />
                          </div>
                        ) : (
                          <>
                            <div className="text-sm font-medium text-foreground">{r.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {won(r.unitPrice)}
                              {r.hasCustomPrice ? " · 등록단가" : ""}
                            </div>
                          </>
                        )}
                      </div>
                      <Input
                        type="text"
                        inputMode="numeric"
                        value={qtyDraft[r.idx] ?? String(r.qty)}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (!/^-?\d*$/.test(v)) return;
                          setQtyDraft((d) => ({ ...d, [r.idx]: v }));
                          const n = Number(v);
                          if (v !== "" && v !== "-" && Number.isInteger(n) && n !== 0) setQty(r.idx, n);
                        }}
                        onBlur={() =>
                          setQtyDraft((d) => {
                            const nd = { ...d };
                            delete nd[r.idx];
                            return nd;
                          })
                        }
                        className={`w-20 ${r.qty < 0 ? "text-destructive" : ""}`}
                        data-testid={`input-admin-order-qty-${r.idx}`}
                      />
                      <div className="w-24 text-right text-sm font-medium text-foreground">
                        {won(r.amount)}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeLine(r.idx)}
                        data-testid={`button-admin-order-remove-${r.idx}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}


              {cartRows.length > 0 && (
                <div className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
                  {/* 정액 할인 */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <div className="space-y-1">
                      <Label className="text-xs">할인 금액 (공급가액에서 차감)</Label>
                      <Input
                        inputMode="numeric"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value.replace(/[^0-9]/g, ""))}
                        placeholder="예: 200000"
                        data-testid="input-order-discount"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">할인 사유 (선택)</Label>
                      <Input
                        value={discountLabel}
                        onChange={(e) => setDiscountLabel(e.target.value)}
                        placeholder="예: 8월 프로모션"
                        maxLength={60}
                        data-testid="input-order-discount-label"
                      />
                    </div>
                  </div>
                  {discountTooBig && (
                    <p className="text-xs text-destructive">
                      할인 금액이 품목 합계({won(itemsTotal)})보다 큽니다.
                    </p>
                  )}
                  {discount > 0 && !discountTooBig && (
                    <p className="text-xs leading-relaxed text-muted-foreground break-keep">
                      공급가액에서 {won(discount)}을 빼므로 부가세도 {won(Math.round(discount * 0.1))} 줄어듭니다.
                      거래처가 실제로 덜 내는 금액은 <strong className="text-foreground">{won(discount + Math.round(discount * 0.1))}</strong>입니다.
                    </p>
                  )}

                  <div className="space-y-1">
                  {discount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">품목 합계</span>
                      <span className="text-foreground">{won(itemsTotal)}</span>
                    </div>
                  )}
                  {discount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">할인</span>
                      <span className="text-foreground">− {won(discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">공급가액</span>
                    <span className="text-foreground">{won(supplyAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">부가세</span>
                    <span className="text-foreground">{won(vat)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span className="text-foreground">합계</span>
                    <span className="text-foreground">{won(totalAmount)}</span>
                  </div>
                  </div>
                </div>
              )}
            </Card>

            {/* 추가 정보 */}
            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold">04　배송과 메모</h2>
              <div>
                <label htmlFor="knit-desired-day" className="mb-1 block text-sm font-semibold text-foreground">희망 배송일</label>
                <Input id="knit-desired-day"
                  type="date"
                  value={desiredDate}
                  onChange={(e) => setDesiredDate(e.target.value)}
                  data-testid="input-admin-order-desired-date"
                />
              </div>
              <div>
                <label htmlFor="order-note" className="mb-1 block text-sm font-semibold text-foreground">메모</label>
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="주문 메모 (선택)"
                  id="order-note" data-testid="input-admin-order-note"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={quickRequest}
                  onCheckedChange={(v) => setQuickRequest(!!v)}
                  data-testid="checkbox-admin-order-quick"
                />
                빠른 발송 요청
              </label>
            </Card>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => navigate("/admin/orders")}>
                취소
              </Button>
              <Button
                onClick={submit}
                disabled={submitting || !numericCustomerId || cartRows.length === 0}
                data-testid="button-admin-order-submit"
              >
                {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                주문 생성
              </Button>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
