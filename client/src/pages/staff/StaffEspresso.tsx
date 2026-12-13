import { BrewReview, brewRatio } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch, SectionLinks } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import StaffQueryError from "@/components/StaffQueryError";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import {
  ESPRESSO_BEAN_PRESETS,
  ESPRESSO_RATINGS,
  espressoRatingLabel,
  type EspressoLog,
  type EspressoStats,
} from "@shared/schema";
import { Loader2, Plus, Trash2, X } from "lucide-react";

import { EspressoSensoryEditor, EspressoSensorySummary } from "@/components/EspressoSensory";
import { emptySensory, readNotes, type EspressoSensory } from "@shared/espresso-sensory";

type Draft = {
  logDate: string;
  beanName: string;
  roastDays: string;
  doseG: string;
  yieldG: string;
  timeSec: string;
  grindSetting: string;
  waterTemp: string;
  grinderTemp: string;
  roomTemp: string;
  roomHumidity: string;
  rating: number;
  flavorTags: string[];
  sensory: EspressoSensory;
  recommendToPartners: boolean;
  memo: string;
};

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function emptyDraft(): Draft {
  return {
    logDate: today(),
    beanName: "",
    roastDays: "",
    doseG: "",
    yieldG: "",
    timeSec: "",
    grindSetting: "",
    waterTemp: "",
    grinderTemp: "",
    roomTemp: "",
    roomHumidity: "",
    rating: 0,
    flavorTags: [],
    sensory: emptySensory(),
    recommendToPartners: false,
    memo: "",
  };
}

/** 2026-08-09 → 8.9 */
function shortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  return `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`;
}

/** 평가에 따른 색 — 긍정은 세이지, 부정은 벽돌색 */
function ratingTone(n: number): { bg: string; fg: string } {
  if (n >= 4) return { bg: "var(--s-accent-soft)", fg: "var(--s-accent)" };
  if (n === 3) return { bg: "var(--s-bg)", fg: "#6d6c67" };
  if (n > 0) return { bg: "var(--s-bg)", fg: "var(--knit-alert, #b04626)" };
  return { bg: "var(--s-bg)", fg: "var(--s-faint)" };
}

export default function StaffEspresso() {
  const { toast } = useToast();
  const { data: me } = useStaff();
  const [term, setTerm] = useState("");
  const [scope, setScope] = useState("all");
  const [open, setOpen] = useState(() => window.history.state?.staffTask === "recipe");
  const [d, setD] = useState<Draft>(emptyDraft);
  const [beanEtc, setBeanEtc] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data: logs, isLoading, isError, error, isFetching, refetch } = useQuery<EspressoLog[]>({ queryKey: ["/api/staff/espresso-logs"], staleTime: 30000, refetchOnWindowFocus: true });
  // 요즘 세팅 — 공개 통계 API(전체 기간 · 긍정 평가 기준)를 그대로 쓴다. 서버가 30초 캐시한다.
  const { data: stats } = useQuery<EspressoStats>({ queryKey: ["/api/espresso-log-stats"] });

  // 원두별 가장 최근에 적힌 분쇄도 (이번 달 기록 중)
  const latestGrind = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of logs ?? []) {
      if (l.grindSetting && !m.has(l.beanName)) m.set(l.beanName, l.grindSetting);
    }
    return m;
  }, [logs]);

  // 오늘 입력한 습도가 있으면 그 구간, 없으면 가장 최근 기록의 습도 구간을 권장 레시피로 보여준다
  const humidityHint = useMemo(() => {
    if (!stats?.byHumidity?.length) return null;
    const h = Number(d.roomHumidity) || (logs ?? []).find((l) => l.roomHumidity > 0)?.roomHumidity || 0;
    if (!h) return null;
    const idx = h < 50 ? 0 : h < 60 ? 1 : h < 70 ? 2 : h < 80 ? 3 : 4;
    const row = stats.byHumidity[idx];
    return row && row.count > 0 ? { h, row } : null;
  }, [stats, logs, d.roomHumidity]);

  function set(patch: Partial<Draft>) {
    setD((prev) => ({ ...prev, ...patch }));
  }

  function resetForm() {
    setOpen(false);
    setBeanEtc(false);
    setD(emptyDraft());
  }

  function close() {
    if (busy) return;
    const original = emptyDraft();
    if (JSON.stringify(d) !== JSON.stringify(original) && !window.confirm("작성 중인 추출 기록을 닫을까요? 저장하지 않은 내용은 사라집니다.")) return;
    resetForm();
  }

  const previous = [...(logs ?? [])]
    .filter((log) => log.beanName === d.beanName && log.logDate <= d.logDate)
    .sort((a, b) => b.logDate.localeCompare(a.logDate) || b.createdAt - a.createdAt || b.id - a.id)[0];

  function loadPrevious() {
    if (!previous || busy) return;
    if ([d.doseG, d.yieldG, d.timeSec, d.grindSetting, d.waterTemp].some(Boolean) && !window.confirm("입력한 레시피를 직전 세팅으로 바꿀까요?")) return;
    const value = (n: number) => n > 0 ? String(n) : "";
    set({ doseG: value(previous.doseG), yieldG: value(previous.yieldG), timeSec: value(previous.timeSec), grindSetting: previous.grindSetting, waterTemp: value(previous.waterTemp) });
    toast({ title: `${shortDate(previous.logDate)} 레시피를 불러왔습니다.`, description: "도징·추출량·시간·분쇄도·추출 온도만 복사했습니다." });
  }

  async function save() {
    if (!d.beanName.trim()) {
      toast({ variant: "destructive", title: "원두를 골라 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/espresso-logs", {
        logDate: d.logDate,
        beanName: d.beanName.trim(),
        doseG: Number(d.doseG) || 0,
        yieldG: Number(d.yieldG) || 0,
        timeSec: Number(d.timeSec) || 0,
        grindSetting: d.grindSetting.trim(),
        waterTemp: Number(d.waterTemp) || 0,
        grinderTemp: Number(d.grinderTemp) || 0,
        roomTemp: Number(d.roomTemp) || 0,
        roomHumidity: Number(d.roomHumidity) || 0,
        roastDays: Number(d.roastDays) || 0,
        rating: d.rating,
        flavorTags: d.flavorTags,
        sensory: d.sensory,
        recommendToPartners: d.recommendToPartners,
        memo: d.memo.trim(),
      });
      toast({ title: "기록되었습니다." });
      resetForm();
      queryClient.invalidateQueries({ queryKey: ["/api/staff/espresso-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/espresso-brew-guide"] });
      queryClient.invalidateQueries({ queryKey: ["/api/espresso-log-stats"] });
    } catch (err) {
      toast({ variant: "destructive", title: "추출 기록 저장을 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("이 기록을 지울까요?")) return;
    try {
      await apiRequest("DELETE", `/api/staff/espresso-logs/${id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/staff/espresso-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/espresso-brew-guide"] });
      queryClient.invalidateQueries({ queryKey: ["/api/espresso-log-stats"] });
    } catch (err) {
      toast({ variant: "destructive", title: "추출 기록 삭제를 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  const matched = (logs ?? []).filter(l => matchesSearch(term, [
    l.beanName, l.staffName, l.logDate, l.memo, l.grindSetting, ...readNotes(l.flavorTags),
  ]));
  const mine = matched.filter(l => l.staffId === me?.id);
  const visible = scope === "mine" ? mine : matched;

  return (
    <StaffLayout title="추출 기록" subtitle="에스프레소"><div className="staff-work work-espresso">
      {!open ? (
        <button className="s-pill wide" onClick={() => setOpen(true)} data-testid="button-open-espresso-form">
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          오늘 추출 기록하기
        </button>
      ) : (
        <>
          <div className="s-sect flex items-center justify-between" style={{ margin: "2px 4px 9px" }}>
            <span>새 기록</span>
            <button className="s-icon" onClick={close} aria-label="닫기">
              <X className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>

          {/* 날짜 · 원두 */}
          <div className="s-card">
            <label className="s-label">날짜</label>
            <input
              className="s-input"
              type="date"
              value={d.logDate}
              onChange={(e) => set({ logDate: e.target.value })}
              aria-label="날짜" data-testid="input-log-date"
            />

            <div className="mt-3">
              <label className="s-label">원두 종류</label>
              <div className="flex flex-wrap gap-1.5">
                {ESPRESSO_BEAN_PRESETS.map((b) => (
                  <button
                    key={b}
                    aria-pressed={!beanEtc && d.beanName === b}
                    className={`s-chip ${!beanEtc && d.beanName === b ? "on" : ""}`}
                    onClick={() => {
                      setBeanEtc(false);
                      set({ beanName: b });
                    }}
                    data-testid={`bean-${b}`}
                  >
                    {b}
                  </button>
                ))}
                <button
                  aria-pressed={beanEtc}
                  className={`s-chip ${beanEtc ? "on" : ""}`}
                  onClick={() => {
                    setBeanEtc(true);
                    set({ beanName: "" });
                  }}
                >
                  기타
                </button>
              </div>
              {beanEtc && (
                <input
                  className="s-input mt-2"
                  value={d.beanName}
                  onChange={(e) => set({ beanName: e.target.value })}
                  placeholder="원두 이름을 적어주세요"
                  aria-label="기타 원두 이름" data-testid="input-bean-name"
                />
              )}
            </div>

            <div className="mt-3">
              <label className="s-label">로스팅 경과일 (D+)</label>
              <input
                className="s-input"
                value={d.roastDays}
                onChange={(e) => set({ roastDays: e.target.value })}
                inputMode="decimal"
                placeholder="9"
                aria-label="로스팅 경과일" data-testid="input-roast-days"
              />
            </div>
          </div>

          {/* 레시피 */}
          <SectionLinks links={[["shot-recipe","레시피"],["shot-notes","향미 평가"],["shot-logs","이번 달 기록"]]}/>
          <div className="s-sect shift-target" id="shot-recipe" tabIndex={-1}>레시피</div>
          <div className="s-card">
            <button type="button" className="s-pill line mb-3" onClick={loadPrevious} disabled={!previous || busy || isError} data-testid="button-load-previous-espresso">
              같은 원두 직전 세팅 불러오기
            </button>
            <p className="mb-3 text-[12px]" style={{ color: "var(--s-muted)" }}>
              {!d.beanName ? "원두를 먼저 선택해 주세요." : isError ? "기록을 불러오지 못했습니다." : isLoading ? "직전 기록을 찾는 중…" : previous ? `${shortDate(previous.logDate)} 기록 · 불러온 뒤 오늘 세팅에 맞게 수정하세요.` : "이 원두의 이전 기록이 없습니다."}
            </p>
            <div className="work-recipe grid grid-cols-3 gap-x-2.5 gap-y-3">
              <Field label="도징 (g)" value={d.doseG} onChange={(v) => set({ doseG: v })} placeholder="19.5" test="input-dose" />
              <Field label="추출량 (g)" value={d.yieldG} onChange={(v) => set({ yieldG: v })} placeholder="34" test="input-yield" />
              <Field label="시간 (초)" value={d.timeSec} onChange={(v) => set({ timeSec: v })} placeholder="27" test="input-time" />
            </div>
            <BrewReview current={{ doseG: Number(d.doseG), yieldG: Number(d.yieldG), timeSec: Number(d.timeSec) }}
              previous={d.beanName && !isError ? previous : undefined} />
            <div className="mt-3">
              <label className="s-label">분쇄도 (그라인더 눈금)</label>
              <input
                className="s-input"
                value={d.grindSetting}
                onChange={(e) => set({ grindSetting: e.target.value })}
                placeholder="예: 2.4 / 한 칸 곱게"
                aria-label="분쇄도" data-testid="input-grind"
              />
            </div>
          </div>

          {/* 환경 */}
          <details className="s-card mt-3" data-testid="espresso-environment">
            <summary className="min-h-11 cursor-pointer text-[14px] font-medium">상세 입력 · 온도와 습도 (선택)</summary>
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label="추출 온도 (℃)" value={d.waterTemp} onChange={(v) => set({ waterTemp: v })} placeholder="93" />
              <Field
                label="그라인더 온도 (℃)"
                value={d.grinderTemp}
                onChange={(v) => set({ grinderTemp: v })}
                placeholder="27"
              />
              <Field label="실내 온도 (℃)" value={d.roomTemp} onChange={(v) => set({ roomTemp: v })} placeholder="25" />
              <Field
                label="실내 습도 (%)"
                value={d.roomHumidity}
                onChange={(v) => set({ roomHumidity: v })}
                placeholder="50"
              />
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
              실내 온도와 습도는 거래처가 보는 페이지에서 환경별 권장 레시피를 뽑는 데 쓰입니다.
            </p>
          </details>

          <div className="s-sect shift-target" id="shot-notes" tabIndex={-1}>향미 · 감각 평가</div>
          <div className="s-card">
            <EspressoSensoryEditor value={d.sensory} onChange={sensory => set({ sensory })} notes={d.flavorTags} onNotesChange={flavorTags => set({ flavorTags })}>
              <div className="mt-4">
                <label className="s-label">종합 평가 · 내부 기록</label>
                <div className="grid grid-cols-5 gap-1">
                  {ESPRESSO_RATINGS.map(r => <button type="button" key={r.value} aria-pressed={d.rating === r.value} className={d.rating === r.value ? "selected" : ""} onClick={() => set({ rating: d.rating === r.value ? 0 : r.value })} data-testid={`rating-${r.value}`}>{r.label}</button>)}
                </div>
              </div>
              <div className="mt-4">
                <label className="s-label" htmlFor="espresso-memo">내부 메모</label>
                <textarea id="espresso-memo" className="s-input" value={d.memo} onChange={e => set({ memo: e.target.value })} rows={2} placeholder="세팅을 바꾼 이유, 다음 추출 때 참고할 점" data-testid="input-memo" />
              </div>
            </EspressoSensoryEditor>
            <label className="mt-4 flex items-start gap-2 border-t pt-3 text-xs leading-relaxed">
              <input type="checkbox" className="mt-0.5" checked={d.recommendToPartners} onChange={e => set({ recommendToPartners: e.target.checked })} />
              <span>이 세팅을 파트너 권장 레시피로 공유<br /><span style={{ color: "var(--s-muted)" }}>도징·추출량·시간을 확인한 경우 선택해 주세요.</span></span>
            </label>
          </div>

          <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
            <button className="s-pill" onClick={save} disabled={busy} data-testid="button-save-espresso">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "저장"}
            </button>
            <button className="s-pill line" style={{ paddingLeft: 22, paddingRight: 22 }} onClick={close}>
              취소
            </button>
          </div>
        </>
      )}

      {/* 요즘 세팅 — 긍정 평가 기록의 원두별 평균 */}
      {(stats?.byBeanRecipe?.length ?? 0) > 0 && (
        <>
          <div className="s-sect flex items-baseline justify-between">
            <span>요즘 세팅</span>
            <span className="text-[11px] font-normal" style={{ color: "var(--s-muted)" }}>
              긍정 평가 기준 평균
            </span>
          </div>
          <div className="s-card" data-testid="card-recipe">
            {stats!.byBeanRecipe.slice(0, 4).map((b, i) => (
              <div
                key={b.bean}
                className="flex items-center gap-2 py-2"
                style={i > 0 ? { borderTop: "1px solid var(--s-hair)" } : undefined}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{b.bean}</div>
                  <div className="s-k mt-0.5">
                    {b.count}회{latestGrind.get(b.bean) ? ` · 분쇄 ${latestGrind.get(b.bean)}` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[13.5px] font-medium">
                    {b.avgDose}g → {b.avgYield}g
                  </div>
                  <div className="text-[11px]" style={{ color: "var(--s-muted)" }}>
                    {b.avgTime}초 · 1:{b.ratio}
                  </div>
                </div>
              </div>
            ))}
            {humidityHint && (
              <div
                className="mt-2 rounded-[10px] px-3 py-2 text-[12px] leading-relaxed"
                style={{ background: "var(--s-accent-soft)", color: "var(--s-accent)" }}
              >
                습도 {humidityHint.row.label}일 때 잘 나온 세팅 · {humidityHint.row.avgDose}g → {humidityHint.row.avgYield}g,{" "}
                {humidityHint.row.avgTime}초 ({humidityHint.row.count}회)
              </div>
            )}
          </div>
        </>
      )}

      <div className="s-sect flex items-baseline justify-between">
        <span className="shift-target" id="shot-logs" tabIndex={-1}>이번 달 기록</span>
      </div>

      {!isError && !isLoading && !!logs?.length && <>
        <Choices label="기록 범위" value={scope} change={setScope} choices={[
          ["all","전체",matched.length],["mine","내 기록",mine.length],
        ]}/>
        <FindRow label="원두·작성자·향미·메모 검색" value={term} change={setTerm} count={visible.length}/>
        {!visible.length && <p className="s-empty" role="status">조건에 맞는 추출 기록이 없습니다.</p>}
      </>}
      {isError ? <StaffQueryError subject="추출 기록" error={error} loading={isFetching} retry={refetch} /> : isLoading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 w-full animate-pulse"
              style={{ background: "var(--s-surface)", borderRadius: "var(--s-radius)" }}
            />
          ))}
        </div>
      ) : (logs?.length ?? 0) === 0 ? (
        <div className="s-card">
          <div className="s-empty">
            아직 기록이 없습니다.
            <br />첫 추출을 남겨 보세요.
          </div>
        </div>
      ) : (
        visible.map((l) => {
          const tags = readNotes(l.flavorTags);
          const tone = ratingTone(l.rating);
          return (
            <div key={l.id} className="s-card" data-testid={`row-espresso-${l.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold">{l.beanName}</span>
                    {l.rating > 0 && (
                      <span
                        className="work-rating"
                        style={{ color: tone.fg }}
                      >
                        {espressoRatingLabel(l.rating)}
                      </span>
                    )}
                  </div>
                  <div className="s-k mt-0.5">
                    {shortDate(l.logDate)}
                    {l.staffName ? ` · ${l.staffName}` : ""}
                    {l.roastDays > 0 ? ` · D+${l.roastDays}` : ""}
                  </div>
                </div>
                {me?.id === l.staffId && (
                  <button className="s-icon" onClick={() => remove(l.id)} aria-label="삭제">
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </button>
                )}
              </div>

              <dl className="work-brew">
                <div><dt>도징</dt><dd>{l.doseG ? `${l.doseG} g` : "—"}</dd></div>
                <div><dt>추출량</dt><dd>{l.yieldG ? `${l.yieldG} g` : "—"}</dd></div>
                <div><dt>시간</dt><dd>{l.timeSec ? `${l.timeSec}초` : "—"}</dd></div>
              </dl>
              {brewRatio(l.doseG, l.yieldG) && <p className="sr-ratio">추출 비율　{brewRatio(l.doseG, l.yieldG)}</p>}
              {(l.grindSetting || l.waterTemp > 0) && (
                <p className="work-meta">{[l.grindSetting && `분쇄 ${l.grindSetting}`,
                  l.waterTemp > 0 && `추출 온도 ${l.waterTemp}℃`].filter(Boolean).join(" · ")}</p>
              )}

              {(l.roomTemp > 0 || l.roomHumidity > 0 || l.grinderTemp > 0) && (
                <div className="mt-1 text-[11.5px]" style={{ color: "var(--s-muted)" }}>
                  {[
                    l.roomTemp > 0 ? `실내 ${l.roomTemp}℃` : "",
                    l.roomHumidity > 0 ? `습도 ${l.roomHumidity}%` : "",
                    l.grinderTemp > 0 ? `그라인더 ${l.grinderTemp}℃` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              )}

              <EspressoSensorySummary raw={l.sensory} />
              {l.recommendToPartners === 1 && <p className="mt-2 text-xs">파트너 권장 레시피로 공유한 기록</p>}
              {l.memo && (
                <p className="mt-2.5 text-[12.5px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
                  {l.memo}
                </p>
              )}

              {tags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="s-chip tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      <p className="mt-4 px-2 text-center text-[11px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
        향미·기본 강도·추출 세팅은 파트너 가이드에 반영됩니다. 품질 평가와 메모는 내부에서만 확인해요.
        <br />
        평가하지 않은 항목은 빈 값으로 저장되고 평균에 포함되지 않아요.
      </p>
    </div></StaffLayout>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  test,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  test?: string;
}) {
  return (
    <div>
      <label className="s-label" style={{ whiteSpace: "nowrap" }}>
        {label}
      </label>
      <input
        className="s-input center"
        style={{ padding: "10px 4px" }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode="decimal"
        aria-label={label} data-testid={test}
      />
    </div>
  );
}
