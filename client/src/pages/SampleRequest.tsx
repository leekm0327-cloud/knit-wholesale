import { PartnerFilter, partnerSearch } from "@/components/PartnerFind";
import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { PartnerSupport, SupportError } from "@/components/PartnerSupport";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg, CATEGORY_LABEL, won } from "@/lib/format";
import type { Product } from "@shared/schema";
import { ArrowLeft, Loader2, Check, PackageCheck, ChevronDown } from "lucide-react";

// 블렌드 구성 항목 파싱 (카탈로그와 동일)
function parseBlendComponents(raw: any): { name: string; ratio: string }[] {
  let arr = raw;
  if (typeof raw === "string") { try { arr = JSON.parse(raw || "[]"); } catch { return []; } }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x: any) => ({ name: String(x?.name ?? "").trim(), ratio: String(x?.ratio ?? "").trim() }))
    .filter((c) => c.name || c.ratio);
}
function fmtRatio(r: string): string {
  const t = r.trim();
  return t ? (/%$/.test(t) ? t : `${t}%`) : "";
}

// 상품 detailJson에서 Coffee Information용 정보 추출 — 카탈로그와 동일 양식
function parseSampleInfo(p: Product) {
  let j: any = {};
  try { j = p.detailJson ? JSON.parse(p.detailJson) : {}; } catch { j = {}; }
  const s = (v: any) => (typeof v === "string" ? v : "");
  const template = p.detailTemplate || (p.category === "blend" ? "blend" : "single");
  const components = parseBlendComponents(j.blendComponents);

  const rows: [string, string][] = [];
  if (template === "blend") {
    if (components.length === 0 && s(j.blendRatio).trim()) rows.push(["구성", s(j.blendRatio)]);
  } else {
    if (s(j.variety).trim()) rows.push(["품종", s(j.variety)]);
    if (s(j.process).trim()) rows.push(["가공방식", s(j.process)]);
  }
  if (s(j.flavorNotes).trim()) rows.push(["노트", s(j.flavorNotes)]);
  if (s(j.roastLevel).trim()) rows.push(["로스팅 레벨", s(j.roastLevel)]);

  const recipeType = s(j.recipeType);
  let recipe: { label: string; rows: [string, string][] } | null = null;
  if (recipeType === "espresso") {
    const rr = ([
      ["포터필터 바스켓", s(j.espBasket)], ["Temperature", s(j.espTemp)], ["Dose", s(j.espDose)], ["Yield", s(j.espYield)], ["Time", s(j.espTime)],
    ] as [string, string][]).filter(([, v]) => v.trim());
    if (rr.length) recipe = { label: "에스프레소", rows: rr };
  } else if (recipeType === "filter") {
    const rr = ([
      ["Dripper", s(j.filDripper)], ["필터", s(j.filPaper)], ["Dose", s(j.filDose)], ["Ground Size (EK43 기준)", s(j.filGrind)], ["Water", s(j.filWater)], ["Temperature", s(j.filTemp)], ["Time", s(j.filTime)],
    ] as [string, string][]).filter(([, v]) => v.trim());
    if (rr.length) recipe = { label: "필터", rows: rr };
  }
  return { components, rows, recipe };
}

function SampleInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[84px_1fr] gap-3 text-xs">
      <span className="font-ui text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      <span className="min-w-0 text-foreground">{value}</span>
    </div>
  );
}

// B-2: 샘플 신청 페이지 — 원두 최대 2종, 각 500g 고정, 무료. 승인+미사용 고객만 신청 가능.
// 샘플 신청 대상: 블렌드 + 디카페인만 (싱글 오리진 제외)
const BEAN_CATEGORIES = ["blend", "decaf"];
const MAX_TYPES = 2;

type Eligibility = { eligible: boolean; bizVerified: boolean; alreadyUsed: boolean; reason: string };

export default function SampleRequest() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  function toggleExpand(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const { data: eligibility, isLoading: eligLoading, isError: eligError, refetch: checkEligibility, isFetching: checking } = useQuery<Eligibility>({
    queryKey: ["/api/sample/eligibility"],
  });
  const { data: products, isLoading: prodLoading, isError: prodError, refetch: reloadProducts, isFetching: reloading } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  // 샘플 대상 카테고리는 서버(카테고리 관리의 sampleEligible)를 따른다. 설정이 없을 때만 하드코딩 폴백.
  const { data: categoryRows } = useQuery<any[]>({ queryKey: ["/api/product-categories"] });
  const sampleKeys = new Set<string>(
    categoryRows && categoryRows.some((c) => c.sampleEligible === 1)
      ? categoryRows.filter((c) => c.sampleEligible === 1).map((c) => c.key)
      : BEAN_CATEGORIES,
  );
  const beans = (products ?? []).filter(
    (p) => sampleKeys.has(p.category) && p.available === 1,
  );

  function toggle(id: number) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_TYPES) {
        toast({ title: `샘플은 최대 ${MAX_TYPES}종까지 신청할 수 있습니다.`, variant: "destructive" });
        return prev;
      }
      return [...prev, id];
    });
  }

  async function submit() {
    if (selected.length === 0) {
      toast({ title: "샘플 받을 원두를 1종 이상 선택해 주세요.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/sample/request", { productIds: selected });
      const result = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/sample/eligibility"] });
      queryClient.invalidateQueries({ queryKey: ["/api/orders/mine"] });
      toast({ title: "샘플 신청이 완료되었습니다.", description: "담당자가 확인 후 발송해 드립니다." });
      navigate(`/invoice/${result.id ?? result.orderId}`);
    } catch (err: any) {
      toast({ title: "샘플 신청 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  const eligible = eligibility?.eligible === true;
  const [beanQuery, setBeanQuery] = useState("");
  const matchBean = partnerSearch(beanQuery);
  const shownBeans = beans.filter(p => {
    if (!beanQuery.trim()) return true;
    const info = parseSampleInfo(p);
    return matchBean([p.name, p.origin, CATEGORY_LABEL[p.category], ...info.components.map(c => c.name),
      ...info.rows.map(([, value]) => value)]);
  });
  const chosen = beans.filter(p => selected.includes(p.id));
  const unavailable = selected.filter(id => !beans.some(p => p.id === id));

  return (
    <PartnerSupport page="sample" title="샘플 신청"
      description={<>승인된 거래처에 한 번, 원두를 최대 {MAX_TYPES}종까지 각 500g씩 무료로 보내드립니다.</>}>
        <div className="sample-tools">
          <button type="button" onClick={() => navigate("/catalog")} data-testid="link-back-catalog">
            <ArrowLeft size={15} aria-hidden="true" /> 상품 발주
          </button>
          {eligible && !eligError && !prodError && <button type="button" onClick={() => document.getElementById("sample-review")?.focus()}>
            선택 {selected.length} / {MAX_TYPES}종 · 신청 요약 ↓
          </button>}
        </div>
        {eligError ? (
          <SupportError label="샘플 신청 자격을 확인하지 못했습니다." retry={() => checkEligibility()} busy={checking} />
        ) : eligLoading ? (
          <p role="status" className="py-8 text-sm text-muted-foreground">샘플 신청 자격을 확인하고 있습니다.</p>
        ) : !eligible ? (
          <section className="sample-empty flex flex-col items-center gap-3 py-10 text-center" data-testid="card-not-eligible">
            <PackageCheck className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground break-keep">
              {eligibility?.reason || "현재 샘플을 신청할 수 없습니다."}
            </p>
            {!eligibility?.bizVerified ? (
              <BizVerifyForm />
            ) : (
              <Button variant="outline" onClick={() => navigate("/catalog")} data-testid="button-go-catalog">
                카탈로그로 이동
              </Button>
            )}
          </section>
        ) : (
          prodError ? <SupportError label="원두 목록을 불러오지 못했습니다." retry={() => reloadProducts()} busy={reloading} /> :
          <div className="sample-desk">
            <div className="space-y-3">
              {(beans.length > 1 || beanQuery) && <PartnerFilter label="샘플 원두 검색" placeholder="원두명·산지·노트 검색"
                count={shownBeans.length} query={beanQuery} onQuery={setBeanQuery} />}
              {chosen.some(p => !shownBeans.includes(p)) && (
                <p className="text-sm">검색 결과에 보이지 않는 원두도 선택한 목록에 남아 있습니다.</p>
              )}
              {prodLoading ? (
                <p role="status" className="py-8 text-sm text-muted-foreground">신청 가능한 원두를 불러오고 있습니다.</p>
              ) : beans.length === 0 ? (
                <p role="status" className="py-12 text-center text-sm text-muted-foreground">
                  신청 가능한 원두가 없습니다.
                </p>
              ) : (
                shownBeans.map((p) => {
                  const on = selected.includes(p.id);
                  const open = expanded.has(p.id);
                  const info = parseSampleInfo(p);
                  return (
                    <Card
                      key={p.id}
                      className="sample-row"
                      data-testid={`row-sample-${p.id}`}
                    >
                      <button type="button" className="sample-select" aria-pressed={on}
                        disabled={loading} onClick={() => toggle(p.id)}>
                        <span aria-hidden="true">{on && <Check size={15} />}</span>
                        <span>
                          <strong>{p.name}</strong>
                          <small>{CATEGORY_LABEL[p.category] ?? p.category}{on && " · 선택됨"}</small>
                        </span>
                        <span>500g · 무료</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleExpand(p.id); }}
                        className="mt-2 inline-flex items-center gap-1 font-ui text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:text-foreground"
                        aria-expanded={open}
                        data-testid={`button-sample-info-${p.id}`}
                      >
                        원두 정보와 추출 가이드
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                      </button>

                      {open && (
                        <div className="mt-3 space-y-2 border-t border-border pt-3">
                          <SampleInfoRow label="원래 납품가" value={won(p.price)} />
                          {info.components.length > 0 && (
                            <div>
                              <div className="mb-1 font-ui text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">구성</div>
                              <ul className="space-y-0.5">
                                {info.components.map((c, i) => (
                                  <li key={i} className="flex items-baseline justify-between gap-3 text-xs">
                                    <span className="min-w-0 text-foreground">{c.name}</span>
                                    {c.ratio && <span className="shrink-0 tabular text-muted-foreground">{fmtRatio(c.ratio)}</span>}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {info.rows.map(([k, v]) => (
                            <SampleInfoRow key={k} label={k} value={v} />
                          ))}
                          {info.recipe && (
                            <div className="pt-1">
                              <div className="mb-1 font-ui text-[11px] font-semibold text-foreground">
                                권장 레시피 · {info.recipe.label}
                              </div>
                              <dl className="space-y-0.5">
                                {info.recipe.rows.map(([k, v]) => (
                                  <div key={k} className="grid grid-cols-[120px_1fr] gap-2 text-xs">
                                    <dt className="text-muted-foreground">{k}</dt>
                                    <dd className="text-foreground">{v}</dd>
                                  </div>
                                ))}
                              </dl>
                            </div>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })
              )}
            </div>

            <div>
              <Card id="sample-review" tabIndex={-1} className="space-y-4">
                <h2 className="font-display text-lg font-semibold text-foreground">신청 요약</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>선택 원두</span>
                    <span className="tabular text-foreground" data-testid="text-sample-count">
                      {selected.length} / {MAX_TYPES}종
                    </span>
                  </div>
                  <div className="sample-choices" aria-live="polite">
                    {chosen.map(p => <div key={p.id}>
                      <span>{p.name}</span>
                      <button type="button" disabled={loading} aria-label={p.name + " 선택 해제"} onClick={() => toggle(p.id)}>해제</button>
                    </div>)}
                    {unavailable.map(id => <div key={id} role="alert">
                      <span>신청할 수 없는 원두입니다.</span>
                      <button type="button" disabled={loading} onClick={() => toggle(id)}>해제</button>
                    </div>)}
                    {!selected.length && <p>받아보실 원두를 선택해 주세요.</p>}
                    {selected.length === MAX_TYPES && <p>다른 원두를 고르려면 하나를 해제해 주세요.</p>}
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                    <span className="text-foreground">합계 · {chosen.length * 500}g</span>
                    <span className="font-ui tabular text-foreground">무료</span>
                  </div>
                </div>
                <Button
                  className="w-full"
                  size="lg"
                  onClick={submit}
                  disabled={loading || !chosen.length || !!unavailable.length}
                  data-testid="button-submit-sample"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  샘플 신청하기
                </Button>
                <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                  신청 즉시 접수되며 담당자가 확인 후<br />발송해 드립니다.
                </p>
              </Card>
            </div>
          </div>
        )}
    </PartnerSupport>
  );
}

// 승인 대기 상태에서 그 자리에서 사업자등록번호를 넣어 바로 승인받는 폼.
// (예전에는 "승인되면 신청 가능합니다"라는 문구와 카탈로그 버튼뿐이라 여기서 이탈했다)
function BizVerifyForm() {
  const { toast } = useToast();
  const [bizRegNo, setBizRegNo] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = bizRegNo.trim();
    if (!v) return;
    setSaving(true);
    try {
      await apiRequest("PATCH", "/api/auth/me", { bizRegNo: v });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/sample/eligibility"] }),
      ]);
      toast({ title: "승인되었습니다", description: "이제 샘플을 신청하실 수 있습니다." });
    } catch (err: any) {
      toast({ title: "확인 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="mt-2 w-full max-w-sm space-y-4">
      <form onSubmit={submit} className="space-y-2 text-left">
        <label htmlFor="bizRegNo" className="text-xs font-medium text-foreground">사업자등록번호를 입력하면 바로 승인됩니다</label>
        <div className="flex gap-2">
          <Input
            id="bizRegNo"
            value={bizRegNo}
            onChange={(e) => setBizRegNo(e.target.value)}
            placeholder="000-00-00000"
            inputMode="numeric"
            data-testid="input-biz-verify"
          />
          <Button type="submit" disabled={saving || !bizRegNo.trim()} data-testid="button-biz-verify">
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            확인
          </Button>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">
          사업자등록번호가 있는 카페·매장이면 자동으로 승인됩니다. 입력한 번호는 거래명세서와 세금계산서에 쓰입니다.
        </p>
      </form>
      <div className="border-t pt-4 text-[11px] leading-relaxed text-muted-foreground break-keep">
        아직 사업자등록 전이거나 개인이시면{" "}
        <a
          href="https://pf.kakao.com/_xiLQFG/chat"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-foreground underline underline-offset-2"
          data-testid="link-kakao-approve"
        >
          카카오톡 채널
        </a>
        로 알려주세요. 확인 후 직접 승인해 드립니다 (보통 당일 처리).
      </div>
    </div>
  );
}
