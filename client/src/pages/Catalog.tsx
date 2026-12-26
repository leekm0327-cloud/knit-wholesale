import { usePartnerLists, useReturnFocus } from "@/components/PartnerLists";
import { partnerSearch } from "@/components/PartnerFind";
import { pendingBeans } from "@/lib/pendingBeans";
import { mixShortages } from "@shared/mix-minimum";
import { productDetailKind } from "@shared/product-detail-kind";
import "./catalog.css";
import { useMemo, useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { KakaoChannelButton } from "@/components/KakaoChannelButton";
import { EspressoLogCharts } from "@/components/EspressoLogCharts";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/lib/auth";
import { won } from "@/lib/format";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Product, Order } from "@shared/schema";
import { reorderItems, lastRealOrder, summarizeItems } from "@/lib/reorder";
import { Plus, Minus, Star, ChevronDown, ArrowRight, Search } from "lucide-react";
import { fmtDate } from "@/lib/format";

// ③ 소식 카드 요약 타입
type NewsSummary = {
  id: number;
  title: string;
  coverImage: string;
  pinned: number;
  publishedAt: number;
};

// 카테고리 순서 — 서버(/api/product-categories)가 원본. 로딩 전 폴백용 기본값.
const DEFAULT_CATEGORY_ORDER = [
  { key: "blend", label: "블렌드", groupLabel: "", mixMinQty: 0 },
  { key: "decaf", label: "디카페인", groupLabel: "", mixMinQty: 0 },
  { key: "single", label: "싱글 오리진", groupLabel: "", mixMinQty: 0 },
];

// ===== detailJson에서 컬럼별 값 추출 =====
type ProductFields = {
  composition?: string; // 블렌드: 구성 (blendRatio)
  variety?: string;     // 디카페인/싱글: 품종
  process?: string;     // 디카페인/싱글: 가공방식
  notes?: string;       // 공통: 노트 (향미 노트 = flavorNotes)
  roastLevel?: string;  // 공통: 로스팅 레벨
};

function getProductFields(product: Product): ProductFields {
  if (!product.detailJson) return {};
  try {
    const json = JSON.parse(product.detailJson);
    const template = product.detailTemplate || (product.category === "blend" ? "blend" : "single");

    // 노트 = 향미 노트(flavorNotes)만. 로스팅 레벨은 별도 항목으로 분리.
    const notes = json.flavorNotes ? String(json.flavorNotes) : undefined;
    const roastLevel = json.roastLevel ? String(json.roastLevel) : undefined;

    if (template === "blend") {
      return {
        composition: json.blendRatio || undefined,
        notes,
        roastLevel,
      };
    }
    // single / decaf
    return {
      variety: json.variety || undefined,
      process: json.process || undefined,
      notes,
      roastLevel,
    };
  } catch {
    return {};
  }
}

function isBlendCategory(category: string): boolean {
  return category === "blend";
}

// 블렌드 구성 항목 파싱: detailJson.blendComponents(JSON 문자열 또는 배열) → [{name, ratio}]
function parseBlendComponents(raw: any): { name: string; ratio: string }[] {
  let arr = raw;
  if (typeof raw === "string") {
    try { arr = JSON.parse(raw || "[]"); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x: any) => ({ name: String(x?.name ?? "").trim(), ratio: String(x?.ratio ?? "").trim() }))
    .filter((c) => c.name || c.ratio);
}

// 비율 표기: 숫자만 있으면 % 붙임
function fmtRatio(r: string): string {
  const t = r.trim();
  if (!t) return "";
  return /%$/.test(t) ? t : `${t}%`;
}

// Coffee Information 패널용: 블렌드 구성(components) + 기본 정보(품종/가공방식/노트/로스팅레벨) + 권장 레시피(택1)
function getCoffeeInfo(product: Product): {
  components: { name: string; ratio: string }[];
  rows: [string, string][];
  recipe: { label: string; rows: [string, string][] } | null;
} {
  let j: any = {};
  try { j = product.detailJson ? JSON.parse(product.detailJson) : {}; } catch {}
  const s = (v: any) => (typeof v === "string" ? v : "");
  const template = product.detailTemplate || (product.category === "blend" ? "blend" : "single");
  const components = parseBlendComponents(j.blendComponents);

  const rows: [string, string][] = [];
  if (template === "blend") {
    // 구성은 components로 별도 표시. 레거시 자유입력만 있으면 한 줄로.
    if (components.length === 0 && s(j.blendRatio).trim()) rows.push(["구성", s(j.blendRatio)]);
  } else {
    if (s(j.variety).trim()) rows.push(["품종", s(j.variety)]);
    if (s(j.process).trim()) rows.push(["가공방식", s(j.process)]);
  }
  if (s(j.flavorNotes).trim()) rows.push(["노트", s(j.flavorNotes)]);
  if (s(j.roastLevel).trim()) rows.push(["로스팅 레벨", s(j.roastLevel)]);

  let recipe: { label: string; rows: [string, string][] } | null = null;
  if (j.recipeType === "espresso") {
    const rr = ([
      ["포터필터 바스켓", s(j.espBasket)], ["Temperature", s(j.espTemp)], ["Dose", s(j.espDose)], ["Yield", s(j.espYield)], ["Time", s(j.espTime)],
    ] as [string, string][]).filter(([, v]) => v.trim());
    if (rr.length) recipe = { label: "에스프레소", rows: rr };
  } else if (j.recipeType === "filter") {
    const rr = ([
      ["Dripper", s(j.filDripper)], ["필터", s(j.filPaper)], ["Dose", s(j.filDose)], ["Ground Size (EK43 기준)", s(j.filGrind)], ["Water", s(j.filWater)], ["Temperature", s(j.filTemp)], ["Time", s(j.filTime)],
    ] as [string, string][]).filter(([, v]) => v.trim());
    if (rr.length) recipe = { label: "필터", rows: rr };
  }
  return { components, rows, recipe };
}

export default function Catalog() {
  const { user } = useAuth();
  return <CatalogDesk key={user?.id ?? "no-user"} />;
}

function CatalogDesk() {
  const lists = usePartnerLists();
  const [saved] = useState(() => lists.catalog);
  const { data: products, isLoading, isError, isFetching, refetch } = useQuery<Product[]>({ queryKey: ["/api/products"], staleTime: 0 });
  // 카테고리(순서·표시 여부)는 관리자 설정을 따른다.
  const { data: categoryRows } = useQuery<any[]>({ queryKey: ["/api/product-categories"] });
  const CATEGORY_ORDER = useMemo(() => {
    if (!categoryRows || categoryRows.length === 0) return DEFAULT_CATEGORY_ORDER;
    return categoryRows
      .filter((c) => c.active !== 0)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((c) => ({ key: c.key, label: c.label, groupLabel: c.groupLabel || "", mixMinQty: c.mixMinQty ?? 0 }));
  }, [categoryRows]);
  // ③ 니트커피 소식 (발행분). 최신 4개만 상품 목록 아래 카드로 노출.
  const { data: newsList } = useQuery<NewsSummary[]>({ queryKey: ["/api/news"] });
  const topNews = (newsList ?? []).slice(0, 4);
  const [qtyMap, setQtyMap] = useState<Record<number, number>>(saved?.quantities ?? {});
  const [mode, setMode] = useState<"frequent" | "all" | "selected" | null>(saved?.mode ?? null);
  const [search, setSearch] = useState(saved?.search ?? "");
  const [category, setCategory] = useState(saved?.category ?? "");
  const [expanded, setExpanded] = useState(false);
  function chooseList(next: "frequent" | "all" | "selected") {
    setMode(next);
    setCategory("");
    setSearch("");
  }
  const [replaceArmed, setReplaceArmed] = useState(false);
  const advancing = useRef(false);
  const { add, items: cartItems, setReorderNotice, supplyAmount: cartSupply } = useCart();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  // 지난 주문 그대로 담기 — 매주 같은 걸 시키는 도매 특성상 가장 빠른 발주 경로
  const { data: myOrders } = useQuery<Order[]>({ queryKey: ["/api/orders/mine"] });
  const lastOrder = useMemo(() => lastRealOrder(myOrders), [myOrders]);
  const [reorderError, setReorderError] = useState("");
  const [draftNotice, setDraftNotice] = useState<ReturnType<typeof useCart>["reorderNotice"]>(saved?.notice ?? null);
  const frequentIds = useMemo(() => {
    const ids = new Set<number>();
    const recent = (myOrders ?? []).filter(o => lastRealOrder([o])).sort((a,b)=>b.createdAt-a.createdAt).slice(0, 6);
    for (const o of recent) reorderItems(o, products, p => ids.add(p.productId));
    for (const p of products ?? []) if ((p as Product & {isFavorite?: boolean}).isFavorite && p.available !== 0 && p.hidden !== 1) ids.add(p.id);
    return ids;
  }, [myOrders, products]);
  const activeMode = mode ?? (frequentIds.size ? "frequent" : "all");
  function reorderLast() {
    if (!lastOrder || !products || isFetching || isError) return;
    const next: Record<number, number> = {};
    const r = reorderItems(lastOrder, products, (item, qty) => { next[item.productId] = (next[item.productId] || 0) + qty; });
    if (!r || r.added === 0) { setReorderError(r?.skipped.join(" / ") || "지난 주문의 상품 정보를 읽을 수 없습니다."); return; }
    if (Object.values(qtyMap).some(q => q > 0) && !replaceArmed) { setReplaceArmed(true); return; }
    setReplaceArmed(false);setReorderError("");chooseList("all");setQtyMap(next);
    setDraftNotice({ ...r, orderNo: lastOrder.orderNo });
  }

  function setQty(productId: number, qty: number) {
    setReplaceArmed(false);
    setQtyMap((prev) => ({ ...prev, [productId]: Math.min(999, Math.max(0, Math.trunc(qty) || 0)) }));
  }

  // #1 즐겨찾기 토글 — 낙관적 업데이트 후 서버 반영
  async function toggleFavorite(product: Product) {
    const nowFav = !(product as any).isFavorite;
    // 낙관적 업데이트: 캐시의 isFavorite 값을 먼저 바꿈
    queryClient.setQueryData<Product[]>(["/api/products"], (old) =>
      (old ?? []).map((p) => (p.id === product.id ? ({ ...p, isFavorite: nowFav } as any) : p)),
    );
    try {
      if (nowFav) {
        await apiRequest("POST", `/api/favorites/${product.id}`, {});
      } else {
        await apiRequest("DELETE", `/api/favorites/${product.id}`);
      }
    } catch {
      // 실패 시 롤백
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      toast({ title: "즐겨찾기 처리 실패", description: "잠시 후 다시 시도해 주세요.", variant: "destructive" });
    }
  }

  const available = useMemo(() => (products ?? []).filter(p=>p.available !== 0 && p.hidden !== 1), [products]);
  const categories = useMemo(() => {
    const rows = [...CATEGORY_ORDER];
    for (const p of available) {
      if (!rows.some(c => c.key === p.category)) rows.push({ key: p.category, label: p.category, groupLabel: "", mixMinQty: 0 });
    }
    return rows.filter(c => available.some(p => p.category === c.key));
  }, [available, CATEGORY_ORDER]);
  const selected = available.filter(p => (qtyMap[p.id] ?? 0) > 0);
  const term = search.trim().toLowerCase();
  const match = useMemo(() => partnerSearch(term), [term]);
  const results = useMemo(() => available.filter(p => {
    if (!term) return true;
    const group = categories.find(c => c.key === p.category);
    const info = getCoffeeInfo(p);
    return match([p.name, p.origin, group?.label, group?.groupLabel, ...info.rows.map(([, value]) => value),
      ...info.components.map(c => c.name)]);
  }), [available, categories, term, match]);
  const visible = results.filter(p => (!category || p.category === category)
    && (activeMode === "selected" ? qtyMap[p.id] > 0 : activeMode === "all" || frequentIds.has(p.id)));
  useReturnFocus(saved && "catalog-item-" + saved.product, !isLoading && !isError && !isFetching && !!categoryRows && !!myOrders);
  function rememberProduct(product: number) {
    lists.catalog = { search, category, mode: activeMode, quantities: qtyMap, notice: draftNotice, product };
  }
  const hiddenCount = selected.length - visible.filter(p => qtyMap[p.id] > 0).length;
  const grouped = categories.map(cat => ({ ...cat, items: visible.filter(p => p.category === cat.key) }))
    .filter(c => c.items.length);
  // 누적 합계
  const totals = useMemo(() => {
    const supplyAmount = available.reduce((sum, p) => {
      const qty = qtyMap[p.id] ?? 0;
      const unit = (p as any).effectivePrice ?? p.price;
      return sum + unit * qty;
    }, 0);
    const vat = Math.round(supplyAmount * 0.1);
    return { supplyAmount, vat, total: supplyAmount + vat };
  }, [available, qtyMap]);

  // 최소주문(5kg) 진행 상황 — 장바구니에 담긴 것 + 지금 입력 중인 수량을 합산해 미리 안내한다.
  const beanProgress = useMemo(() => {
    const beanKeys = new Set(
      categoryRows && categoryRows.length > 0
        ? categoryRows.filter((c: any) => c.isBean).map((c: any) => c.key)
        : ["blend", "decaf", "single", "single_espresso", "single_filter"],
    );
    const inCart = (cartItems ?? [])
      .filter((i: any) => beanKeys.has(i.category))
      .reduce((sum: number, i: any) => sum + i.qty, 0);
    const typing = available.reduce((sum, p) => {
      if (!beanKeys.has(p.category)) return sum;
      return sum + (qtyMap[p.id] ?? 0);
    }, 0);
    return { total: inCart + typing, beanKeys };
  }, [available, qtyMap, cartItems, categoryRows]);
  const { existingItems, existingBeanQty } = pendingBeans(myOrders, beanProgress.beanKeys);
  const beanTotal = beanProgress.total + existingBeanQty;
  const kgRemaining = Math.max(0, 5 - beanTotal);
  const mixShort = mixShortages(categoryRows, [...cartItems,
    ...selected.map(p => ({ category: p.category, qty: qtyMap[p.id] }))], existingItems);

  function addAllToCart() {
    if (advancing.current || isError || isLoading || isFetching || (!selected.length && !cartItems.length)) return;
    advancing.current = true;
    lists.catalog = undefined;
    for (const p of selected) add({ productId:p.id, name:p.name, category:p.category, unitPrice:(p as any).effectivePrice ?? p.price },qtyMap[p.id]);
    if (draftNotice) setReorderNotice(draftNotice);
    navigate("/cart");
  }
  const summarySupply = totals.supplyAmount + cartSupply;
  const summaryVat = Math.round(summarySupply * .1);
  const summaryTotal = summarySupply + summaryVat;

  return (
    <div className="partner-editorial min-h-screen bg-background catalog-compact">
      <AppHeader />

      <main className="catalog-main desk-catalog mx-auto max-w-[1200px] px-5 pb-56 pt-8 sm:px-8 sm:pb-60 sm:pt-10">
        <div className="desk-grid">
          <section className="desk-work" aria-labelledby="desk-title">
            <div className="desk-title"><h1 id="desk-title">새 발주</h1><span>원두 5kg부터</span></div>
            {lastOrder && <div className="partner-reorder desk-reorder" data-testid="card-reorder-last">
              <div><h2>지난 주문</h2><p>{summarizeItems(lastOrder) || fmtDate(lastOrder.createdAt)}</p></div>
              <Button onClick={reorderLast} disabled={isError || isFetching || !products} data-testid="button-reorder-last">
                {replaceArmed ? "지난 주문 수량으로 교체" : "수량 불러오기"}
              </Button>
            </div>}
            {reorderError && <p className="desk-note" role="alert">{reorderError}</p>}
            {draftNotice && <div className="desk-notice" role="status"><p>지난 주문의 수량을 채웠습니다. 수량과 최신 단가를 확인해 주세요.</p>
              {draftNotice.skipped.map((n,i)=><p key={i}>{n}</p>)}
              {draftNotice.changed.map((n,i)=><p key={i}>{n.name}: {won(n.before)} → {won(n.after)}</p>)}</div>}
            <div className="desk-tools partner-find">
              <div className="desk-toggle" role="group" aria-label="상품 목록">
                {frequentIds.size > 0 && <button type="button" aria-pressed={activeMode === "frequent"} onClick={() => chooseList("frequent")}>자주 주문</button>}
                <button type="button" aria-pressed={activeMode === "all"} onClick={() => chooseList("all")}>전체 상품</button>
                <button type="button" id="selected-products" aria-pressed={activeMode === "selected"} onClick={() => chooseList("selected")}>선택 품목 {selected.length}</button>
              </div>
              <label><Search size={17} aria-hidden="true" /><span className="sr-only">전체 상품 검색</span>
                <input type="search" value={search} onChange={e => {
                  setSearch(e.target.value);
                  if (e.target.value.trim()) setMode("all");
                }} placeholder="상품명, 원산지, 향미 검색" />
              </label>
            </div>
            <div className="partner-filters">
              <select aria-label="상품 분류" value={category} onChange={e => {
                setCategory(e.target.value);
                setMode("all");
              }}>
                <option value="">모든 분류</option>
                {categories.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <span role="status">{visible.length}개 품목</span>
              {(term || category || activeMode === "selected") && <button type="button" onClick={() => chooseList("all")}>조건 초기화</button>}
            </div>
            {term && category && !visible.length && !!results.length && (
              <div className="partner-shortcuts">
                <button type="button" onClick={()=>setCategory("")}>모든 분류에서 검색 결과 {results.length}개 보기</button>
              </div>
            )}
            {!isLoading && !isError && hiddenCount > 0 && (
              <div className="desk-hidden" data-testid="selection-outside-filter">
                <p role="status">목록에 보이지 않는 {hiddenCount}개 품목도 합계에 포함됩니다.</p>
                <button type="button" data-testid="review-selection" onClick={() => {
                  chooseList("selected");
                  document.getElementById("selected-products")?.focus();
                }}>선택한 {selected.length}개 품목 보기</button>
              </div>
            )}
            <div className="desk-legend" aria-hidden="true"><span>상품명 · 단위</span><span>단가</span><span>수량 (EA)</span><span>품목 금액</span></div>
            {isLoading ? <p role="status" className="py-8 text-sm text-muted-foreground">상품 목록을 불러오고 있습니다.</p> : isError ? <LoadError compact onRetry={()=>refetch()} title="상품 목록을 불러오지 못했습니다." /> : !grouped.length ? <p className="desk-note" role="status">{activeMode === "selected" ? "수량을 입력한 품목을 여기에서 모아 볼 수 있습니다." : term || category ? "조건에 맞는 상품이 없습니다. 다른 검색어나 분류를 선택해 주세요." : "표시할 상품이 없습니다."}</p> :
              grouped.map(group=><section key={group.key} className="desk-group" aria-label={group.label}>
                {grouped.length > 1 && <h2>{group.groupLabel ? group.groupLabel+" · " : ""}{group.label}</h2>}
                {(group.mixMinQty ?? 0) > 0 && <p className="desk-note desk-mix">종류를 섞어 {group.mixMinQty}개부터 주문하실 수 있습니다.</p>}
                <ul>{group.items.map(p=><ProductRow key={p.id} onOpen={rememberProduct} product={p} qty={qtyMap[p.id] ?? 0} onQtyChange={q=>setQty(p.id,q)} onToggleFavorite={()=>toggleFavorite(p)} />)}</ul>
              </section>)}
            <p className="desk-note">단가와 품목 금액은 부가세 별도입니다. 평일 12시 이전 주문은 택배 당일 출고 대상이며 주문량에 따라 지연될 수 있습니다.</p>
            <div className="desk-support"><KakaoChannelButton /><Link href="/visit-setup">커피 세팅 문의</Link><button type="button" onClick={()=>document.getElementById("espresso-section")?.scrollIntoView({behavior:"smooth"})}>니트커피 레시피</button></div>
          </section>
          <aside data-expanded={expanded} className={`desk-ledger ${!selected.length&&!cartItems.length ? "desk-ledger-idle" : ""}`} aria-label="발주 요약">
            <div className="desk-ledger-head"><h2 lang="en">Order Summary</h2></div>
            <button className="partner-expand" type="button" aria-expanded={expanded} aria-controls="partner-breakdown" onClick={() => setExpanded(v => !v)}>
              {expanded ? "품목 접기" : "품목과 세금 보기"} <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div id="partner-breakdown">
              <div className="desk-draft-lines">
                {selected.length > 0 && <h3>이번 선택 · {selected.length}품목</h3>}
                {selected.map(p => <div key={p.id}><span>{p.name}</span><b>{qtyMap[p.id]} EA</b></div>)}
                {cartItems.length > 0 && <h3>기존 장바구니 · {cartItems.length}품목</h3>}
                {cartItems.map(i => <div key={i.productId}><span>{i.name}</span><b>{i.qty} EA</b></div>)}
                {!selected.length && !cartItems.length && <p>수량을 입력하면 품목별로 표시됩니다.</p>}
              </div>
              <dl className="desk-totals"><div><dt>공급가</dt><dd>{won(summarySupply)}</dd></div><div><dt>부가세</dt><dd>{won(summaryVat)}</dd></div></dl>
            </div>
            <div className="desk-total" aria-live="polite" aria-atomic="true">
              <p data-testid="text-bean-progress">
                {beanProgress.total === 0 ? "원두 최소 주문 5kg" : <>
                  <b>원두 {beanTotal}kg</b>
                  {existingBeanQty > 0 && <small>오늘 접수분 포함</small>}
                  {kgRemaining > 0
                    ? <span className="knit-attention">{kgRemaining}kg 더 필요</span>
                    : <span>최소 수량 충족</span>}
                </>}
              </p>
              {beanProgress.total > 0 && <div className="desk-progress" aria-hidden="true">
                {[1, 2, 3, 4, 5].map(n => <i key={n} data-met={beanTotal >= n} />)}
              </div>}
              {mixShort.map(s => <p key={s.key} data-testid="text-mix-progress">
                <b>{s.name} {s.have}개</b><span className="knit-attention">{s.need}개 더 필요</span>
              </p>)}
              <div className="desk-grand">
                <span>예상 합계 <small>부가세 포함</small></span>
                <strong data-testid="text-total">{won(summaryTotal)}</strong>
              </div>
            </div>
            <Button disabled={(!selected.length&&!cartItems.length)||isError||isLoading||isFetching} onClick={addAllToCart} data-testid="button-add-all-to-cart">{selected.length ? "담고 확인" : "장바구니"}<ArrowRight aria-hidden="true" /></Button>
          </aside>
        </div>

        {/* 상품 발주 영역과 분리된 소식. 발행된 소식이 없으면 숨김. */}
        {topNews.length > 0 && (
          <section className="catalog-news" aria-labelledby="catalog-news-title" data-testid="section-catalog-news">
            <header className="catalog-news-header">
              <div>
                <h2 id="catalog-news-title" lang="en">News&amp;Stories</h2>
              </div>
              <Link href="/news" className="catalog-news-all">소식 전체 보기 <span aria-hidden="true">→</span></Link>
            </header>
            <div className="catalog-news-grid">
              {topNews.map((n) => (
                <Link
                  key={n.id}
                  href={`/news/${n.id}`}
                  className="catalog-news-card group"
                  data-testid={`card-news-${n.id}`}
                >
                  {n.coverImage && (
                    <div className="catalog-news-image">
                      <img src={n.coverImage} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    </div>
                  )}
                  <div className="catalog-news-copy">
                    <p className="catalog-news-meta">{n.pinned ? "주요 소식" : "소식"}{n.publishedAt ? ` · ${fmtDate(n.publishedAt).split(" ")[0]}` : ""}</p>
                    <h3>{n.title}</h3>
                    <span className="catalog-news-read">이야기 읽기 <span aria-hidden="true">↗</span></span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 에스프레소 추출 가이드 (공개 집계) */}
        <section id="espresso-section" className="mt-12 mb-24 scroll-mt-20" data-testid="section-espresso">
          <h2 className="mb-1 font-display text-lg font-semibold text-foreground">에스프레소 추출 가이드</h2>
          <p className="mb-4 text-sm text-muted-foreground">매장에서 매 세팅마다 기록한 추출 데이터를 집계했습니다.</p>
          <EspressoLogCharts />
        </section>
      </main>

    </div>
  );
}

// #1 즐겨찾기 별표 토글 버튼
function StarButton({
  productId,
  isFavorite,
  onToggle,
}: {
  productId: number;
  isFavorite: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
      aria-pressed={isFavorite}
      data-testid={`button-favorite-${productId}`}
      className={`shrink-0 rounded p-0.5 transition-colors ${
        isFavorite
          ? "text-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
    </button>
  );
}

function ProductRow({
  onOpen,
  product,
  qty,
  onQtyChange,
  onToggleFavorite,
}: {
  onOpen: (id: number) => void;
  product: Product;
  qty: number;
  onQtyChange: (qty: number) => void;
  onToggleFavorite: () => void;
}) {
  const [open, setOpen] = useState(false);
  const soldOut = product.available === 0;
  const unitPrice = (product as any).effectivePrice ?? product.price;
  const hasCustomPrice = Boolean((product as any).hasCustomPrice);
  const isFavorite = Boolean((product as any).isFavorite);
  const { data: detailCategories } = useQuery<any[]>({ queryKey: ["/api/product-categories"] });
  const isCoffee = productDetailKind(product.category, detailCategories?.find(c => c.key === product.category)).coffee;
  const info = getCoffeeInfo(product);
  const hasInfo = isCoffee && (info.components.length > 0 || info.rows.length > 0 || info.recipe !== null);

  return (
    <li
      className={`py-3 transition-colors ${soldOut ? "opacity-50" : ""}`}
      data-testid={`row-product-${product.id}`}
    >
      {/* 상단: 상품명 / 가격 / 수량 (한 줄, 반응형 공통) */}
      <div className="desk-row">
        <StarButton productId={product.id} isFavorite={isFavorite} onToggle={onToggleFavorite} />
        <div className="min-w-0 flex-1">
          {soldOut && (
            <span className="mb-0.5 inline-flex py-0.5 font-ui text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Sold out
            </span>
          )}
          <Link id={"catalog-item-" + product.id} onClick={e => {
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) onOpen(product.id);
          }} href={`/products/${product.id}`}
              className="block text-sm font-medium text-foreground underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current"
              data-testid={`link-product-${product.id}`}
            >
              {product.name}
          </Link>
        </div>
        <div className="shrink-0 text-right" data-testid={`text-price-${product.id}`}>
          <div className="font-ui text-sm tabular text-foreground"><span className="desk-mobile-label">단가 </span>{won(unitPrice)}</div>
          {hasCustomPrice && (
            <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">전용가</div>
          )}
          {/* 상품별 최소 주문 수량 — 장바구니에서야 알게 되지 않도록 여기서 미리 표시 */}
          {(product as any).minOrderQty > 0 && (
            <div className="text-[9px] text-muted-foreground">최소 {(product as any).minOrderQty} EA</div>
          )}
        </div>
        <div className="desk-quantity" data-chosen={qty > 0}>
          <QtyControl productId={product.id} qty={qty} soldOut={soldOut} onQtyChange={onQtyChange} compact />
        </div>
        <div className="desk-amount" data-chosen={qty > 0}>
          {qty > 0 ? <><span className="desk-mobile-label">금액 </span>{won(unitPrice * qty)}</> : "–"}
        </div>
      </div>

      {/* Coffee Information — 접이식 */}
      {hasInfo && (
        <div className="desk-info">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 font-ui text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-foreground"
            data-testid={`button-coffee-info-${product.id}`}
          >
            원두 정보
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div className="desk-coffee max-w-2xl space-y-3 py-3">
              {info.components.length > 0 && (
                <div>
                  <div className="mb-1.5 font-ui text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">구성</div>
                  <ul className="space-y-1">
                    {info.components.map((c, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="min-w-0 text-foreground">{c.name}</span>
                        {c.ratio && <span className="shrink-0 tabular text-muted-foreground">{fmtRatio(c.ratio)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {info.rows.length > 0 && (
                <dl className="space-y-1.5">
                  {info.rows.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[84px_1fr] gap-3 text-xs">
                      <dt className="font-ui text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{k}</dt>
                      <dd className="min-w-0 text-foreground">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {info.recipe && (
                <div>
                  <div className="mb-1.5 font-ui text-[11px] font-semibold text-foreground">
                    권장 레시피 · {info.recipe.label}
                  </div>
                  <dl className="space-y-1">
                    {info.recipe.rows.map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[130px_1fr] gap-3 text-xs">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="text-foreground">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function QtyControl({
  productId,
  qty,
  soldOut,
  onQtyChange,
  compact = false,
}: {
  productId: number;
  qty: number;
  soldOut: boolean;
  onQtyChange: (qty: number) => void;
  compact?: boolean;
}) {
  // 입력 중에는 빈 문자열도 허용하기 위해 로컬 문자열 state 유지
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft ?? (qty > 0 ? String(qty) : "");

  return (
    <div className="qty-control flex items-center">
      <button
        type="button"
        disabled={soldOut || (qty === 0 && !draft)}
        onClick={() => onQtyChange(qty - 1)}
        className="px-2 py-1.5 text-muted-foreground hover:text-foreground disabled:opacity-40"
        aria-label="수량 감소"
        data-testid={`button-qty-minus-${productId}`}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        disabled={soldOut}
        value={display}
        placeholder="0"
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9]/g, "");
          const next = Math.min(999, Number(v));
          setDraft(v ? String(next) : "");
          // Keep a selected row mounted while replacing its quantity.
          if (next > 0 && next !== qty) onQtyChange(next);
        }}
        onFocus={(e) => {
          setDraft(display);
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          const next = Number(e.currentTarget.value) || 0;
          if (next !== qty) onQtyChange(next);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        aria-label="수량 입력"
        className={`${compact ? "w-9" : "w-11"} border-x border-border bg-transparent py-1.5 text-center font-ui text-sm tabular text-foreground focus-visible:outline disabled:opacity-40`}
        data-testid={`input-qty-${productId}`}
      />
      <button
        type="button"
        disabled={soldOut}
        onClick={() => onQtyChange(qty + 1)}
        className="px-2 py-1.5 text-muted-foreground hover:text-foreground disabled:opacity-40"
        aria-label="수량 증가"
        data-testid={`button-qty-plus-${productId}`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
