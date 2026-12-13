import { FindRows } from "@/components/AdminDeskTools";
import { matchesSearch } from "@/components/AdminListTools";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-store-ops.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import type { HandoverRow, PrepTask, PrepTaskPreset, StaffEvent } from "@shared/schema";
import { STAFF_EVENT_KIND_LABEL, STAFF_EVENT_KINDS } from "@shared/schema";
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Trash2 } from "lucide-react";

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
  return `${iso} (${dow})`;
}
function hhmm(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function AdminStaffHandover() {
  const { toast } = useToast();
  const { user } = useAuth();
  // 서버가 requireOwner 로 막는 삭제는 매니저에게 버튼 자체를 보이지 않는다 (누르면 403 나던 문제)
  const isOwner = (user as any)?.adminRole === "owner";
  const reviewTask = window.history.state?.reviewTask;
  const currentDay = reviewTask === "prep" || reviewTask === "notes";
  const [from, setFrom] = useState(currentDay ? today() : addDays(today(), -13));
  const [to, setTo] = useState(currentDay ? today() : addDays(today(), 14));

  const [section, setSection] = useState(reviewTask === "prep" ? "준비 작업" : "인수인계");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [importantOnly, setImportantOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const valid = !!from && !!to && from <= to;

  // 준비 작업 추가 폼
  const [tDate, setTDate] = useState(today());
  const [tTitle, setTTitle] = useState("");
  const [tMemo, setTMemo] = useState("");
  const [busy, setBusy] = useState(false);

  const hKey = `/api/admin/staff/handover?from=${from}&to=${to}`;
  const pKey = `/api/admin/staff/prep-tasks?from=${from}&to=${to}`;
  const notes = useQuery<{ rows: HandoverRow[] }>({ queryKey: [hKey], enabled: valid });
  const tasks = useQuery<{ rows: PrepTask[] }>({ queryKey: [pKey], enabled: valid });
  const { data: presets, isError: presetError, refetch: reloadPresets } = useQuery<PrepTaskPreset[]>({ queryKey: ["/api/admin/staff/prep-presets"] });

  // 자주 하는 일 등록 폼
  const [pTitle, setPTitle] = useState("");
  const [pMemo, setPMemo] = useState("");

  // 일정 등록 폼
  const eKey = `/api/admin/staff/events?from=${from}&to=${to}`;
  const events = useQuery<{ rows: StaffEvent[] }>({ queryKey: [eKey], enabled: valid });
  const [evTitle, setEvTitle] = useState("");
  const [evKind, setEvKind] = useState<string>("order");
  const [evStart, setEvStart] = useState(today());
  const [evEnd, setEvEnd] = useState(today());
  const [evMemo, setEvMemo] = useState("");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [hKey] });
    queryClient.invalidateQueries({ queryKey: [pKey] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/staff/prep-presets"] });
    queryClient.invalidateQueries({ queryKey: [eKey] });
  };

  async function addEvent() {
    if (!evTitle.trim()) {
      toast({ variant: "destructive", title: "일정 이름을 입력해 주세요." });
      return;
    }
    try {
      await apiRequest("POST", "/api/admin/staff/events", {
        title: evTitle.trim(),
        kind: evKind,
        startDate: evStart,
        endDate: evEnd || evStart,
        memo: evMemo.trim(),
      });
      toast({ title: "일정을 등록했습니다." });
      setEvTitle("");
      setEvMemo("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: errMsg(err) });
    }
  }

  async function delEvent(e: StaffEvent) {
    if (!confirm(`'${e.title}' 일정을 지울까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/events/${e.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  async function addPreset() {
    if (!pTitle.trim()) {
      toast({ variant: "destructive", title: "이름을 입력해 주세요." });
      return;
    }
    try {
      await apiRequest("POST", "/api/admin/staff/prep-presets", { title: pTitle.trim(), memo: pMemo.trim() });
      setPTitle("");
      setPMemo("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: errMsg(err) });
    }
  }

  async function movePreset(id: number, dir: -1 | 1) {
    try {
      await apiRequest("POST", `/api/admin/staff/prep-presets/${id}/move`, { dir });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "이동 실패", description: errMsg(err) });
    }
  }

  async function delPreset(p: PrepTaskPreset) {
    if (!confirm(`'${p.title}' 을(를) 목록에서 지울까요?\n이미 날짜에 걸어둔 작업은 그대로 남습니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/prep-presets/${p.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  async function addTask() {
    if (!tTitle.trim()) {
      toast({ variant: "destructive", title: "할 일을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff/prep-tasks", {
        workDate: tDate,
        title: tTitle.trim(),
        memo: tMemo.trim(),
      });
      toast({ title: "준비 작업을 등록했습니다." });
      setTTitle("");
      setTMemo("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function delTask(t: PrepTask) {
    if (!confirm(`'${t.title}' 을(를) 지울까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/prep-tasks/${t.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  async function delHandover(h: HandoverRow) {
    if (!confirm("이 인수인계를 지울까요?")) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/handover/${h.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  const ranges = [
    { label: "오늘", start: today(), end: today() },
    { label: "앞으로 7일", start: today(), end: addDays(today(), 6) },
    { label: "기본 4주", start: addDays(today(), -13), end: addDays(today(), 14) },
  ];
  const tabs = [
    { label: "인수인계", query: notes },
    { label: "준비 작업", query: tasks },
    { label: "일정", query: events },
  ];
  const current = tabs.find(tab => tab.label === section)!.query;
  const [search,setSearch] = useState("");
  const noteRows = (notes.data?.rows ?? []).filter(h=>matchesSearch(search,[h.staffName,h.body,h.workDate,...h.readers.map(r => r.staffName)]));
  const taskRows = (tasks.data?.rows ?? []).filter(t=>matchesSearch(search,[t.title,t.memo,t.createdByName,t.doneByName,t.workDate]));
  const eventRows = (events.data?.rows ?? []).filter(e=>matchesSearch(search,[e.title,e.memo,e.startDate,e.endDate,STAFF_EVENT_KIND_LABEL[e.kind]]));
  const important = noteRows.filter(h => h.important === 1);
  const candidateNotes = importantOnly ? important : noteRows;
  const pending = candidateNotes.filter(h => h.pending?.length);
  const shownNotes = pendingOnly ? pending : candidateNotes;
  const unfinished = taskRows.filter(t => t.done !== 1);
  const resultCount = section === "인수인계" ? shownNotes.length
    : section === "준비 작업" ? (openOnly ? unfinished : taskRows).length : eventRows.length;
  const noteGroups = groupByDate(shownNotes).reverse();
  const taskGroups = groupByDate(openOnly ? unfinished : taskRows);
  const activePresets = (presets ?? []).filter(p => p.active === 1);

  return (
    <AdminLayout>
      <div className="admin-desk erp-page store-ops">
        <div className="eyebrow">Handover</div>
        <h1>인수인계 · 일정</h1>
        <AdminFold id="AdminStaffHandover.tsx-intro-0">
          <p>기본 기간은 오늘을 포함한 최근 2주와 앞으로 2주입니다. 준비 작업은 직원 앱의 생산일지에, 일정은 홈 달력에 표시됩니다.</p>
        </AdminFold>
        <div className="ops-range">
          <div className="ops-dates">
            <label>시작일<Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label>종료일<Input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
          </div>
          <div className="ops-options" role="group" aria-label="조회 기간">
            {ranges.map(range => (
              <button key={range.label} aria-pressed={range.start === from && range.end === to}
                onClick={() => { setFrom(range.start); setTo(range.end); }}>{range.label}</button>
            ))}
          </div>
        </div>
        <div className="ops-tabs" role="group" aria-label="기록 구분">
          {tabs.map(({ label, query }) => (
            <button key={label} aria-pressed={section === label} onClick={() => { if (section !== label) setSearch(""); setSection(label); }}>
              {label} {valid && query.isSuccess && <span>{query.data.rows.length}</span>}
            </button>
          ))}
        </div>
        {section === "준비 작업" && (
          <>
            <details className="ops-fold">
              <summary>준비 작업 등록</summary>
              {activePresets.length > 0 && (
                <div className="ops-presets">
                  <p className="ops-meta">자주 하는 일에서 선택</p>
                  <div className="ops-actions">
                    {activePresets.map(p => (
                      <button key={p.id} onClick={() => { setTTitle(p.title); setTMemo(p.memo); }}
                        data-testid={`admin-preset-pick-${p.id}`}>{p.title}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="ops-form ops-prep">
                <label>날짜<Input type="date" value={tDate} onChange={e => setTDate(e.target.value)} /></label>
                <label>할 일<Input value={tTitle} onChange={e => setTTitle(e.target.value)} placeholder="휘낭시에 반죽" data-testid="input-admin-prep-title" /></label>
                <label>메모 (선택)<Input value={tMemo} onChange={e => setTMemo(e.target.value)} placeholder="분량, 주의사항 등" /></label>
                <Button onClick={addTask} disabled={busy} data-testid="button-admin-add-prep">
                  {busy ? <Loader2 className="animate-spin" /> : <Plus />}등록
                </Button>
              </div>
            </details>
            <details className="ops-fold">
              <summary>자주 하는 일 관리 {presets && <span>{presets.length}개</span>}</summary>
              <p className="ops-meta">이 순서대로 직원 앱에 표시됩니다.</p>
              <div className="ops-form">
                <label>이름<Input value={pTitle} onChange={e => setPTitle(e.target.value)}
                  placeholder="에그타르트 필링" data-testid="input-preset-title" /></label>
                <label>메모 (선택)<Input value={pMemo} onChange={e => setPMemo(e.target.value)} placeholder="분량, 주의사항 등" /></label>
                <Button onClick={addPreset} data-testid="button-add-preset"><Plus />목록에 추가</Button>
              </div>
              {presetError && <p role="alert" className="ops-empty">목록을 불러오지 못했습니다. <button onClick={() => reloadPresets()}>다시 시도</button></p>}
              {(presets ?? []).map((p, i, arr) => (
                <div key={p.id} className="ops-reorder" data-testid={`preset-row-${p.id}`}>
                  <div><strong>{p.title}</strong>{p.memo && <p className="ops-meta">{p.memo}</p>}</div>
                  <div className="ops-tools">
                    <Button size="icon" variant="ghost" onClick={() => movePreset(p.id, -1)} disabled={i === 0} aria-label="위로"><ArrowUp /></Button>
                    <Button size="icon" variant="ghost" onClick={() => movePreset(p.id, 1)} disabled={i === arr.length - 1} aria-label="아래로"><ArrowDown /></Button>
                    <Button size="icon" variant="ghost" onClick={() => delPreset(p)} aria-label="삭제"><Trash2 /></Button>
                  </div>
                </div>
              ))}
            </details>
          </>
        )}
        {section === "일정" && (
          <details className="ops-fold">
            <summary>일정 등록</summary>
            <p className="ops-meta">등록한 일정은 직원 앱 홈 달력에 표시됩니다.</p>
            <div className="ops-form ops-event">
              <label>종류
                <select value={evKind} onChange={e => setEvKind(e.target.value)} data-testid="select-event-kind">
                  {STAFF_EVENT_KINDS.map(k => <option key={k} value={k}>{STAFF_EVENT_KIND_LABEL[k]}</option>)}
                </select>
              </label>
              <label>일정명<Input value={evTitle} onChange={e => setEvTitle(e.target.value)}
                placeholder="디저트 단체 주문 30개" data-testid="input-admin-event-title" /></label>
              <label>일정 시작일<Input type="date" value={evStart} onChange={e => {
                setEvStart(e.target.value);
                if (e.target.value > evEnd) setEvEnd(e.target.value);
              }} /></label>
              <label>일정 종료일<Input type="date" value={evEnd} onChange={e => setEvEnd(e.target.value)} /></label>
              <label>메모 (선택)<Input value={evMemo} onChange={e => setEvMemo(e.target.value)} placeholder="수량, 픽업 시간 등" /></label>
              <Button onClick={addEvent} data-testid="button-admin-add-event"><Plus />등록</Button>
            </div>
          </details>
        )}

        {valid && current.isSuccess && <FindRows label={section+" 검색"}
          placeholder={section==="인수인계" ? "작성자·확인자·일자·내용" : section==="일정" ? "제목·일자·일정 내용" : "작업명·메모·담당자"}
          value={search} change={setSearch} count={resultCount}
          active={(section === "인수인계" && (importantOnly || pendingOnly)) || (section === "준비 작업" && openOnly)}
          reset={()=>{setSearch(""); if (section === "인수인계") {setImportantOnly(false);setPendingOnly(false);}  if(section==="준비 작업") setOpenOnly(false)}}/>}
        {!valid ? (
          <p className="ops-empty" role="alert">시작일과 종료일을 순서대로 선택해 주세요.</p>
        ) : current.isError ? (
          <p className="ops-empty" role="alert">목록을 불러오지 못했습니다. <button onClick={() => current.refetch()}>다시 시도</button></p>
        ) : current.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : section === "인수인계" ? (
          <section aria-label="인수인계">
            <div className="ops-switch flex-wrap gap-x-4">
              <label><input type="checkbox" checked={pendingOnly} onChange={e => setPendingOnly(e.target.checked)} />
                미확인자 있음 <strong>{pending.length}건</strong>
              </label>
              <label><input type="checkbox" checked={importantOnly} onChange={e => setImportantOnly(e.target.checked)} />
                중요만 보기 <strong data-alert={important.length > 0}>{important.length}건</strong>
              </label>
            </div>
            {!search && !noteGroups.length && <p className="ops-empty">{pendingOnly ? "조건에 맞는 미확인 내역이 없습니다." : "이 기간에 해당하는 인수인계가 없습니다."}</p>}
            {noteGroups.map(([date, rows]) => (
              <div key={date} className="ops-group">
                <h2>{fmtDay(date)}</h2>
                {rows.map(h => (
                  <article key={h.id} className="ops-record" data-testid={`admin-handover-${h.id}`}>
                    <div>
                      <div className="ops-line">
                        {h.important === 1 && <strong data-alert="true">중요</strong>}
                        <h3>{h.staffName}</h3><span className="ops-meta">{hhmm(h.createdAt)}</span>
                      </div>
                      <p className="ops-copy">{h.body}</p>
                      <p className="ops-meta">{h.readers.length
                        ? `확인 ${h.readers.length}명 · ${h.readers.map(r => r.staffName).join(", ")}`
                        : "확인한 사람 없음"}</p>
                      {!!h.pending?.length && <p className="ops-meta" data-alert="true">미확인 {h.pending.length}명</p>}
                    </div>
                    {isOwner && <Button size="icon" variant="ghost" onClick={() => delHandover(h)} aria-label="삭제"><Trash2 /></Button>}
                  </article>
                ))}
              </div>
            ))}
          </section>
        ) : section === "준비 작업" ? (
          <section aria-label="준비 작업">
            <div className="ops-switch">
              <label><input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} />
                미완료만 보기 <strong data-alert={unfinished.length > 0}>{unfinished.length}건</strong>
              </label>
            </div>
            {!search && !taskGroups.length && <p className="ops-empty">이 기간에 {openOnly && "미완료 "}준비 작업이 없습니다.</p>}
            {taskGroups.map(([date, rows]) => (
              <div key={date} className="ops-group">
                <h2>{fmtDay(date)}</h2>
                {rows.map(t => (
                  <article key={t.id} className="ops-record" data-testid={`admin-prep-${t.id}`}>
                    <div>
                      <div className="ops-line">
                        {t.done === 1 ? <strong data-accent="true"><Check size={15} />완료</strong> : <strong data-alert="true">미완료</strong>}
                        <h3>{t.title}</h3>
                      </div>
                      {t.memo && <p className="ops-copy">{t.memo}</p>}
                      <p className="ops-meta">{t.done === 1 ? t.doneByName && `${t.doneByName} 완료` : t.createdByName && `${t.createdByName} 등록`}</p>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => delTask(t)} aria-label="삭제"><Trash2 /></Button>
                  </article>
                ))}
              </div>
            ))}
          </section>
        ) : (
          <section aria-label="일정">
            {!search && !eventRows.length && <p className="ops-empty">이 기간에 등록된 일정이 없습니다.</p>}
            {eventRows.map(e => (
              <article key={e.id} className="ops-record" data-testid={`admin-event-${e.id}`}>
                <div>
                  <div className="ops-line"><strong data-accent="true">{STAFF_EVENT_KIND_LABEL[e.kind] ?? "기타"}</strong></div>
                  <h3>{e.title}</h3>
                  <p className="ops-meta">{fmtDay(e.startDate)}{e.startDate !== e.endDate && ` ~ ${fmtDay(e.endDate)}`}</p>
                  {e.memo && <p className="ops-copy">{e.memo}</p>}
                </div>
                <Button size="icon" variant="ghost" onClick={() => delEvent(e)} aria-label="삭제"><Trash2 /></Button>
              </article>
            ))}
          </section>
        )}
      </div>
    </AdminLayout>
  );
}

function groupByDate<T extends { workDate: string }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.workDate);
    if (group) group.push(row);
    else groups.set(row.workDate, [row]);
  }
  return Array.from(groups).sort(([a], [b]) => a.localeCompare(b));
}
