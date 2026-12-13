import { entryScope, focusQuantity } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch, SectionLinks } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import { discardRecorded, missingDiscard } from "@/lib/dailyRecords";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import StaffQueryError from "@/components/StaffQueryError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import type { PrepTask, PrepTaskPreset } from "@shared/schema";
import { Loader2, ChefHat, Trash2, Check, Plus, X } from "lucide-react";

type Row = {
  itemId: number;
  name: string;
  unit: string;
  qty: number;
  discardQty: number;
  producedByName: string;
  discardedByName: string;
};
type DayRes = { date: string; rows: Row[] };
type Kind = "produce" | "discard";

// 폐기 초안은 편집 당시의 생산·폐기 수량과 일치하는 품목에만 복원한다.
function discardKey(r:Row) {
  return [r.itemId,r.qty,r.discardQty,Number(discardRecorded(r))].join(":");
}

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${dow}요일`;
}

export default function StaffDessert() {
  const { data: me } = useStaff();
  const openedPrep = useRef(false);
  useEffect(() => {
    if (!me || openedPrep.current) return;
    const task = window.history.state?.staffTask;
    let flag = "";
    try { flag = sessionStorage.getItem("knit.staffPrep") || ""; } catch {}
    if (!flag && task !== "left" && task !== "prep") return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById("staff-prep-section");
      if (!target) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
      openedPrep.current = true;
      try { sessionStorage.removeItem("knit.staffPrep"); } catch {}
    });
    return () => cancelAnimationFrame(frame);
  }, [me]);
  const { toast } = useToast();
  const [date, setDate] = useState(today());
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState<Kind>(() => window.history.state?.staffTask === "waste" ? "discard" : "produce");
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [itemName, setItemName] = useState("");
  const [itemUnit, setItemUnit] = useState("개");
  const [itemBusy, setItemBusy] = useState(false);
  const cachedDrafts = useRef<Record<string, Record<string, string>>>({});
  const draftKey = `knit.dessertDraft:${me?.id}:${date}:${kind === "discard" ? "discard-v2" : kind}`;

  const key = `/api/staff/dessert-logs/day?date=${date}`;
  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<DayRes>({ queryKey: [key], staleTime: 0, refetchOnWindowFocus: true });

  // 날짜나 모드가 바뀌면 서버 값으로 입력칸을 다시 채운다
  useEffect(() => {
    if (!data || data.date !== date || !me) return;
    let saved = cachedDrafts.current[draftKey];
    if (!saved) {
      try {
        const value = JSON.parse(sessionStorage.getItem(draftKey) || "null");
        if (value && typeof value === "object" && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string" && /^\d*$/.test(v))) saved = value;
      } catch { /* 메모리의 초안은 저장소 사용 불가 시에도 유지한다. */ }
    }
    const next: Record<number, string> = {};
    let restored = false;
    for (const r of data.rows) {
      const v = kind === "produce" ? r.qty : r.discardQty;
      next[r.itemId] = v || (kind === "discard" && discardRecorded(r)) ? String(v) : "";
      const stored = saved?.[kind === "produce" ? r.itemId : discardKey(r)];
      if (stored !== undefined) {
        next[r.itemId] = stored;
        restored = true;
      }
    }
    setDraft(next);
    setDirty(restored);
  }, [data, kind, date, draftKey, me]);

  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  function writeDraft(next: Record<number,string>) {
    const edits:Record<string,string> = kind === "produce" ? next : {};
    if (kind === "discard") {
      for (const r of rows) {
        const initial = discardRecorded(r) ? String(r.discardQty) : "";
        const value = next[r.itemId] ?? "";
        if (value !== initial) edits[discardKey(r)] = value;
      }
    }
    cachedDrafts.current[draftKey] = edits;
    try { sessionStorage.setItem(draftKey, JSON.stringify(edits)); } catch { /* 메모리 초안 유지 */ }
    setDraft(next);
    setDirty(Object.keys(edits).length > 0);
  }

  function updateQuantity(itemId: number, value: string) {
    writeDraft({ ...draft, [itemId]: value.replace(/[^0-9]/g, "") });
  }

  function confirmZero() {
    if (term.trim() || !pending.length || busy || isFetching) return;
    const next = { ...draft };
    for (const r of pending) next[r.itemId] = "0";
    writeDraft(next);
  }

  async function save() {
    if (!data || data.date !== date || busy || itemBusy || isError || isFetching) return;
    if (kind === "discard" && (incomplete.length || !discardChanges.length)) return;
    setBusy(true);
    try {
      if (kind === "discard") {
        // 저장 직전에 다른 기기에서 수정한 기록이 있는지 확인한다.
        const latest: DayRes = await (await apiRequest("GET", key)).json();
        if (latest.date !== date || latest.rows.length !== rows.length || latest.rows.some(r => {
          const old = rows.find(o => r.itemId === o.itemId);
          return !old || discardKey(old) !== discardKey(r);
        })) {
          toast({ variant:"destructive", title:"기록이 바뀌었습니다. 최신 수량을 확인하고 다시 저장해 주세요." });
          if (latest.date === date) queryClient.setQueryData([key], latest);
          else await refetch();
          return;
        }
      }
      await apiRequest("POST", "/api/staff/dessert-logs/save", {
        prodDate: date,
        kind,
        rows: kind === "discard" ? discardChanges : data.rows.map((r) => ({ itemId: r.itemId, value: Number(draft[r.itemId]) || 0 })),
      });
      delete cachedDrafts.current[draftKey];
      try { sessionStorage.removeItem(draftKey); } catch { /* 저장 성공은 유지 */ }
      setDirty(false);
      toast({ title: kind === "produce" ? "생산량이 저장되었습니다." : "폐기량이 저장되었습니다." });
      await queryClient.invalidateQueries({ queryKey: [key] });
    } catch (err) {
      toast({ variant: "destructive", title: "수량 저장을 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function addItem(event: React.FormEvent) {
    event.preventDefault();
    if (!itemName.trim() || itemBusy || busy) return;
    setItemBusy(true);
    try {
      await apiRequest("POST", "/api/staff/dessert-items", { name: itemName, unit: itemUnit });
      await queryClient.invalidateQueries({ predicate: (query) => {
        const path = String(query.queryKey[0]);
        return path.startsWith("/api/staff/dessert-") || path === "/api/admin/staff/dessert-items";
      } });
      setItemName("");
      setItemUnit("개");
      setAddingItem(false);
      toast({ title: "디저트를 추가했습니다.", description: "생산·폐기 목록에서 함께 사용할 수 있어요." });
    } catch (err) {
      toast({ variant: "destructive", title: "디저트 추가를 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setItemBusy(false);
    }
  }

  const rows = data?.rows ?? [];
  const visible = rows.filter(r => matchesSearch(term, [r.name]));
  useEffect(() => setTerm(""), [date, kind]);
  const isProduce = kind === "produce";
  const blank = (r:Row) => !draft[r.itemId]?.trim();
  const pending = rows.filter(r => missingDiscard(r) && blank(r));
  const incomplete = rows.filter(r => (r.qty > 0 || r.discardQty > 0) && blank(r));
  const discardChanges = rows.filter(r => !blank(r) && (Number(draft[r.itemId]) !== r.discardQty || missingDiscard(r)))
    .map(r => ({itemId:r.itemId, value:Number(draft[r.itemId])}));
  const totals = new Map<string, number>();
  const changes = rows.flatMap(r => {
    const before = isProduce ? r.qty : r.discardQty;
    const next = Number(draft[r.itemId]) || 0;
    totals.set(r.unit, (totals.get(r.unit) ?? 0) + next);
    return dirty && (isProduce ? before !== next : !blank(r) && (before !== next || missingDiscard(r))) ? [{ ...r, before, next }] : [];
  });
  const total = Array.from(totals, ([unit, n]) => n.toLocaleString("ko-KR") + unit).join(" · ");
  const isToday = date === today();

  return (
    <StaffLayout title="생산일지" subtitle="디저트"><div className="staff-work work-dessert">
      {/* 생산 / 폐기 */}
      <div className="s-seg" role="group" aria-label="기록 종류">
        <button disabled={busy} className={isProduce ? "on" : ""} onClick={() => setKind("produce")} aria-pressed={isProduce} data-testid="mode-생산">
          <ChefHat className="h-4 w-4" strokeWidth={1.6} />
          생산
        </button>
        <button disabled={busy} className={!isProduce ? "on" : ""} onClick={() => setKind("discard")} aria-pressed={!isProduce} data-testid="mode-폐기">
          <Trash2 className="h-4 w-4" strokeWidth={1.6} />
          폐기
        </button>
      </div>
      <p className="mt-2 flex items-center justify-between px-1 text-[11.5px]" style={{ color: "var(--s-muted)" }}>
        <span>{isProduce ? "이날 만든 누적 총수량을 적어주세요." : "이날 폐기한 누적 총수량을 적어주세요."}</span>
        <span className="s-k" style={{ fontSize: 10.5 }}>{isProduce ? "베이킹 담당" : "마감 담당"}</span>
      </p>

      {/* 날짜 */}
      <div className="s-card mt-2.5 flex items-center justify-between" style={{ padding: "9px 10px" }}>
        <button
          className="s-icon"
          disabled={busy}
          onClick={() => setDate((v) => addDays(v, -1))}
          aria-label="이전 날"
          data-testid="button-prev-day"
        >
          <span className="text-[15px] leading-none">‹</span>
        </button>
        <button className="text-center" onClick={() => setDate(today())} disabled={isToday || busy}>
          <div className="text-[14.5px] font-semibold tracking-tight">{fmtDay(date)}</div>
          <div className="s-k" style={{ marginTop: 1 }}>
            {isToday ? "오늘" : "오늘로"}
          </div>
        </button>
        <button
          className="s-icon"
          disabled={busy}
          onClick={() => setDate((v) => addDays(v, 1))}
          aria-label="다음 날"
          data-testid="button-next-day"
        >
          <span className="text-[15px] leading-none">›</span>
        </button>
      </div>

      {/* 이 날 해야 하는 준비 작업 — '더보기 → 준비 작업'으로 들어오면 여기로 스크롤 */}
      {!isError && !isLoading && !!rows.length && <SectionLinks links={[["staff-prep-section", "준비 작업"], ["dessert-lineup", "품목 관리"],
        ["dessert-qty", isProduce ? "생산 수량" : "폐기 수량"]]}/>}
      <PrepTasks date={date} />

      <div className="mt-3 mb-2 flex items-center justify-between">
        <span className="text-[13px] font-semibold shift-target" tabIndex={-1} id="dessert-lineup">디저트 라인업</span>
        <button
          type="button"
          className="flex items-center gap-1 rounded-md px-2 py-2 text-[12px]"
          style={{ color: "var(--s-accent)" }}
          aria-expanded={addingItem}
          aria-controls="dessert-item-form"
          disabled={busy || itemBusy}
          onClick={() => setAddingItem((open) => !open)}
          data-testid="button-toggle-dessert-item"
        >
          {addingItem ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {addingItem ? "닫기" : "디저트 추가"}
        </button>
      </div>
      {addingItem && (
        <form id="dessert-item-form" className="s-card mb-2.5" onSubmit={addItem}>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-[12px]">
              디저트 이름
              <input className="s-input mt-1 w-full" autoFocus required maxLength={40} value={itemName}
                onChange={(e) => setItemName(e.target.value)} disabled={itemBusy}
                placeholder="예: 레몬 마들렌" data-testid="input-new-dessert-name" />
            </label>
            <label className="w-[64px] shrink-0 text-[12px]">
              단위
              <input className="s-input mt-1 w-full" maxLength={10} value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)} disabled={itemBusy}
                placeholder="개" data-testid="input-new-dessert-unit" />
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: "var(--s-muted)" }}>모든 근무자의 생산·폐기 목록에 추가돼요.</span>
            <button type="submit" className="s-pill shrink-0" disabled={itemBusy || busy || !itemName.trim()} data-testid="button-create-dessert-item">
              {itemBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} 추가
            </button>
          </div>
        </form>
      )}

      {isError ? <StaffQueryError subject="생산·폐기 기록" error={error} loading={isFetching} retry={refetch} /> : isLoading ? (
        <div className="mt-2.5 space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-14 w-full animate-pulse"
              style={{ background: "var(--s-surface)", borderRadius: "var(--s-radius)" }}
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="s-card">
          <div className="s-empty">
            등록된 디저트 품목이 없습니다.
            <br />
            위의 ‘디저트 추가’로 첫 품목을 등록해 주세요.
          </div>
        </div>
      ) : (
        <>
          <div className="s-sect shift-target" tabIndex={-1} id="dessert-qty">{isProduce ? "생산 누적 수량" : "폐기 누적 수량"}</div>
          {!isProduce && <div className="px-1 pb-3 text-sm leading-relaxed" data-testid="discard-check">
            <p role="status">{incomplete.length ? "폐기 미확인 " + incomplete.length + "종 · 수량이 없으면 0을 입력하세요." :
              discardChanges.length ? "저장할 폐기 기록 " + discardChanges.length + "종" :
              rows.some(r=>r.qty>0) ? "생산한 품목의 폐기량을 모두 확인했습니다." : "이날 생산 기록이 없습니다."}</p>
            {pending.length > 0 && !term.trim() && <button type="button" className="s-pill line mt-2 min-h-11" disabled={busy || isFetching}
              onClick={confirmZero} data-testid="confirm-zero">미입력 {pending.length}종에 폐기 0 입력</button>}
          </div>}
          {dirty && <p className="mb-2 text-[12px]" role="status" style={{ color: "var(--s-accent)" }}>작성 중인 내용이 있습니다. 저장 버튼을 눌러야 근무자들과 공유됩니다.</p>}
          <FindRow label="디저트 이름 검색" value={term} change={setTerm} count={visible.length}/>
          {!visible.length && <p role="status" className="s-empty">해당 디저트가 없습니다.</p>}
          <div className="s-card work-quantities">
            {visible.map((r) => {
              const other = isProduce
                ? r.discardQty > 0
                  ? `폐기 ${r.discardQty}${r.discardedByName ? ` · ${r.discardedByName}` : ""}`
                  : ""
                : r.qty > 0
                  ? `생산 ${r.qty}${r.producedByName ? ` · ${r.producedByName}` : ""}`
                  : "";
              return (
                <div key={r.itemId} className="s-li" data-filled={Number(draft[r.itemId]) > 0} data-testid={`row-dessert-${r.itemId}`}>
                  <div className="min-w-0">
                    <div className="break-words text-[13.5px]">{r.name}</div>
                    <div className="s-k" style={{ fontSize: 10.5 }}>
                      {other || r.unit}
                    </div>
                  </div>
                  <input
                    className="s-input center"
                    style={{ width: 74, padding: "9px 6px" }}
                    id={"dessert-input-" + r.itemId}
                    value={draft[r.itemId] ?? ""}
                    disabled={busy}
                    onChange={(e) => updateQuantity(r.itemId, e.target.value)}
                    inputMode="numeric"
                    placeholder={isProduce ? "0" : "—"}
                    aria-label={`${r.name} ${isProduce ? "생산량" : "폐기량"}`}
                    data-testid={`input-${kind}-${r.itemId}`}
                  />
                </div>
              );
            })}
          </div>

          {visible.length !== rows.length && <p className="shift-hint" role="status">
            {isProduce ? "합계와 저장은 전체 " + rows.length + "개 품목에 적용됩니다." : "검색에서 숨겨진 변경 사항도 함께 저장합니다."}{" "}
            <button type="button" onClick={() => setTerm("")}>전체 확인</button>
          </p>}
          {changes.length > 0 && <details className="sr-changes" data-testid="dessert-review">
            <summary>저장 전 변경 {changes.length}개 품목</summary>
            {changes.map(r => <button key={r.itemId} className="sr-row" type="button" disabled={busy} onClick={() => {
              setTerm("");
              focusQuantity("dessert-input-" + r.itemId);
            }}>
              <span>{r.name}</span><strong>{!isProduce && missingDiscard(r) ? "미확인" : r.before + r.unit} → {r.next}{r.unit} ›</strong>
            </button>)}
          </details>}
          <div className="s-card work-total mt-2.5 flex items-center justify-between" aria-live="polite">
            <span className="text-[13px]" style={{ color: "var(--s-muted)" }}>
              {isProduce ? "생산 합계" : "폐기 합계"}
            </span>
            <span className="text-[19px] font-semibold tracking-tight">{total}</span>
          </div>

          <button className="s-pill wide mt-2.5" onClick={save} disabled={busy || itemBusy || isFetching || (!isProduce && (incomplete.length > 0 || !discardChanges.length))} data-testid="button-save-dessert">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isProduce ? "생산량 저장" : "폐기량 저장"}
          </button>
          <p className="mt-2 text-[12px]" style={{ color: "var(--s-muted)" }}>입력값으로 이날 합계를 바꿉니다. 예: 오전 20개 + 오후 10개를 만들었다면 30개.</p>

          <p className="mt-3 px-2 text-center text-[11px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
            {isProduce
              ? "폐기량은 마감 담당자가 따로 입력합니다."
              : "생산량은 베이킹 담당자가 입력한 값이며, 여기서 바뀌지 않습니다."}
          </p>
        </>
      )}
    </div></StaffLayout>
  );
}

/**
 * 간헐적으로 하는 준비 작업 (휘낭시에 반죽, 에그타르트 필링, 카라멜소스 제작 등).
 * 매일 하는 일이 아니라서 품목 마스터가 아니라 '그날 해야 할 일'로 붙여 둔다.
 */
function PrepTasks({ date }: { date: string }) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [manual, setManual] = useState(false);
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  const key = `/api/staff/prep-tasks?date=${date}`;
  const tasks = useQuery<{ date: string; rows: PrepTask[] }>({ queryKey: [key] });
  const options = useQuery<PrepTaskPreset[]>({ queryKey: ["/api/staff/prep-presets"] });
  const presets = options.data ?? [];
  const rows = tasks.data?.rows ?? [];
  const [scope, setScope] = useState(() => entryScope("left"));
  const previousDate = useRef(date);
  useEffect(() => {
    if (previousDate.current !== date) setScope("all");
    previousDate.current = date;
  }, [date]);
  const left = rows.filter((r) => r.done !== 1).length;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
  };

  async function add() {
    if (!title.trim()) {
      toast({ variant: "destructive", title: "할 일을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/prep-tasks", {
        workDate: date,
        title: title.trim(),
        memo: memo.trim(),
      });
      setTitle("");
      setMemo("");
      setAdding(false);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "준비 작업 추가를 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  /** 저장해 둔 일을 그대로 그날 할 일로 넣는다 */
  async function addFromPreset(p: PrepTaskPreset) {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/prep-tasks", {
        workDate: date,
        title: p.title,
        memo: p.memo,
      });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "준비 작업 추가를 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(t: PrepTask) {
    try {
      await apiRequest("POST", `/api/staff/prep-tasks/${t.id}/toggle`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "완료 상태 변경을 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  async function remove(t: PrepTask) {
    if (!confirm(`'${t.title}' 을(를) 지울까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/staff/prep-tasks/${t.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "준비 작업 삭제를 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  return (
    <>
      <div className="s-sect flex items-baseline justify-between">
        <h2 id="staff-prep-section" tabIndex={-1} className="shift-target">준비 작업</h2>
        <span className="text-[11px] font-normal" style={{ color: "var(--s-muted)" }}>
          {tasks.isLoading || tasks.isError ? null : rows.length === 0 ? "없음" : left === 0 ? "모두 완료" : `${left}개 남음`}
        </span>
      </div>

      {!tasks.isLoading && !tasks.isError && !!rows.length && <Choices label="준비 작업 필터"
        value={scope} change={setScope} choices={[["all", "전체", rows.length], ["left", "남은 작업", left], ["done", "완료", rows.length - left]]}/>}
      <div className="s-card" style={{ padding: rows.length ? "4px 16px 12px" : "14px 16px" }}>
        {tasks.isError ? (
          <StaffQueryError subject="준비 작업" retry={tasks.refetch} error={tasks.error} loading={tasks.isFetching} />
        ) : tasks.isLoading ? <p role="status">준비 작업을 불러오는 중…</p> : rows.length === 0 ? (
          <p className="text-[12.5px]" style={{ color: "var(--s-muted)" }}>
            이 날 해야 하는 준비 작업이 없습니다.
          </p>
        ) : scope === "left" && !left ? (
          <p className="shift-hint" role="status">준비 작업을 모두 완료했습니다.</p>
        ) : scope === "done" && left === rows.length ? (
          <p className="shift-hint">완료한 작업이 없습니다.</p>
        ) : (
          rows.filter(t => scope === "all" || (scope === "done" ? t.done === 1 : t.done !== 1)).map((t) => {
            const done = t.done === 1;
            return (
              <div key={t.id} className="s-li" data-testid={`row-prep-${t.id}`}>
                <button
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  aria-pressed={done}
                  onClick={() => toggle(t)}
                  data-testid={`toggle-prep-${t.id}`}
                >
                  <span
                    className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]"
                    style={
                      done
                        ? { background: "var(--s-ink)", color: "#fff" }
                        : { background: "var(--s-bg)", boxShadow: "inset 0 0 0 1.5px #dedcd6" }
                    }
                  >
                    {done && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
                  </span>
                  <span className="min-w-0">
                    <span
                      className="block truncate text-[13.5px]"
                      style={done ? { color: "var(--s-faint)", textDecoration: "line-through" } : undefined}
                    >
                      {t.title}
                    </span>
                    <span className="s-k block truncate" style={{ fontSize: 10.5 }}>
                      {done
                        ? `${t.doneByName} 완료`
                        : t.memo || (t.createdByName ? `${t.createdByName} 등록` : "")}
                    </span>
                  </span>
                </button>
                <button className="s-icon" onClick={() => remove(t)} aria-label="삭제">
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                </button>
              </div>
            );
          })
        )}

        {adding ? (
          <div className="mt-3">
            {/* 저장해 둔 일 고르기 — 목록이 길면 이 안에서만 스크롤된다 */}
            {options.isError && !manual && (
              <StaffQueryError subject="자주 하는 일" retry={options.refetch} error={options.error} loading={options.isFetching} />
            )}
            {presets.length > 0 && !manual && (
              <>
                <div className="s-label">자주 하는 일에서 고르기</div>
                <div className="s-picker" data-testid="prep-preset-list">
                  {presets.map((p) => {
                    const already = rows.some((r) => r.title === p.title);
                    return (
                      <button
                        key={p.id}
                        className="s-picker-item"
                        onClick={() => addFromPreset(p)}
                        disabled={already || busy}
                        data-testid={`preset-${p.id}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px]">{p.title}</span>
                          {p.memo && (
                            <span className="s-k block truncate" style={{ fontSize: 10.5 }}>
                              {p.memo}
                            </span>
                          )}
                        </span>
                        {already ? (
                          <Check className="h-4 w-4 shrink-0" style={{ color: "var(--s-accent)" }} strokeWidth={2.4} />
                        ) : (
                          <Plus className="h-4 w-4 shrink-0" style={{ color: "var(--s-faint)" }} strokeWidth={2} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {manual || presets.length === 0 ? (
              <>
                <input
                  className="s-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="예: 휘낭시에 반죽"
                  data-testid="input-prep-title"
                />
                <input
                  className="s-input mt-2"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="메모 (선택)"
                />
                <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
                  <button className="s-pill" onClick={add} disabled={busy} data-testid="button-add-prep">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "추가"}
                  </button>
                  <button
                    className="s-pill line"
                    style={{ paddingLeft: 18, paddingRight: 18 }}
                    onClick={() => {
                      setManual(false);
                      setAdding(false);
                    }}
                  >
                    <X className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button className="s-pill line" onClick={() => setManual(true)} data-testid="button-prep-manual">
                  직접 입력
                </button>
                <button className="s-pill line" onClick={() => setAdding(false)}>
                  닫기
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            className="s-pill line wide mt-3"
            onClick={() => setAdding(true)}
            data-testid="button-open-prep-form"
          >
            <Plus className="h-4 w-4" strokeWidth={1.8} />할 일 추가
          </button>
        )}
      </div>
    </>
  );
}
