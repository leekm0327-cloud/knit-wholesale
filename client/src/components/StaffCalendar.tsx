// 직원 스케줄의 2주 달력.
// 단체 주문 같은 일정, 준비 작업, 내 근무를 한 화면에서 보고, 날짜를 누르면 그날 내용이 아래에 펼쳐진다.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import StaffQueryError from "./StaffQueryError";
import { Link } from "wouter";
import "./store-tools.css";
import { STAFF_EVENT_KIND_LABEL, type StaffCalendar, type StaffEvent } from "@shared/schema";
import { Trash2, Check } from "lucide-react";

const WEEK_LABEL = "일월화수목금토";

const eventKinds = ["order", "event", "etc"];

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = WEEK_LABEL[d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${dow}요일`;
}

export function StaffCalendarCard({ shiftLabel }: { shiftLabel: (position: string) => string }) {
  const { toast } = useToast();
  const { data, isError, isFetching, refetch, error } = useQuery<StaffCalendar>({ queryKey: ["/api/staff/calendar"] });
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("order");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [memo, setMemo] = useState("");

  if (!data && isError) return <StaffQueryError subject="2주 일정" retry={refetch} loading={isFetching} error={error}/>;
  if (!data) return <p className="s-empty" role="status">일정을 불러오는 중…</p>;

  const days = Array.from({ length: 14 }, (_, i) => addDays(data.from, i));
  const sel = picked && days.includes(picked) ? picked : data.today;

  const eventsOn = (d: string) => data.events.filter((e) => e.startDate <= d && e.endDate >= d);
  const tasksOn = (d: string) => data.prepTasks.filter((t) => t.workDate === d);
  const shiftsOn = (d: string) => data.shifts.filter(s => s.workDate === d);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/staff/calendar"] });
    queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
    queryClient.invalidateQueries({ queryKey: ["/api/staff/operations-calendar"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/operations-calendar"] });
  };

  function openForm() {
    setTitle("");
    setKind("order");
    setStart(sel);
    setEnd(sel);
    setMemo("");
    setAdding(true);
  }

  async function save() {
    if (busy) return;
    if (!start || (end && end < start)) {
      toast({ variant: "destructive", title: "시작일과 종료일을 확인해 주세요." });
      return;
    }
    if (!title.trim()) {
      toast({ variant: "destructive", title: "일정 이름을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/events", {
        title: title.trim(),
        kind,
        startDate: start,
        endDate: end || start,
        memo: memo.trim(),
      });
      toast({ title: "일정을 등록했습니다." });
      if (days.includes(start)) setPicked(start);
      setAdding(false);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeEvent(e: StaffEvent) {
    if (busy || !confirm(`'${e.title}' 일정을 지울까요?`)) return;
    setBusy(true);
    try {
      await apiRequest("DELETE", `/api/staff/events/${e.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: staffFeedback(err) });
    } finally { setBusy(false); }
  }

  const selEvents = eventsOn(sel);
  const selTasks = tasksOn(sel);
  const shifts = shiftsOn(sel);
  function discard() {
    if ((title || memo || start !== sel || end !== sel) && !confirm("작성 중인 일정을 닫을까요?")) return false;
    setAdding(false);
    return true;
  }
  return <section className="fortnight" aria-label="앞으로 2주">
    <header><h2>앞으로 2주</h2><Link href="/staff/operations-calendar">운영 캘린더 보기</Link></header>
    {isError && <StaffQueryError subject="2주 일정" retry={refetch} loading={isFetching} error={error}/>}
    <div className="fortnight-days">
      {days.slice(0, 7).map(d => <span key={d}>{WEEK_LABEL[new Date(d + "T00:00:00Z").getUTCDay()]}</span>)}
      {days.map(d => {
        const daily = eventsOn(d);
        const evs = daily.length;
        const names = daily.map(e => STAFF_EVENT_KIND_LABEL[e.kind] || "기타").join(", ");
        const tasks = tasksOn(d).length;
        const roles = shiftsOn(d).map(s => shiftLabel(s.position));
        return <button key={d} data-testid={`cal-day-${d}`} disabled={busy}
          title={names || undefined} aria-pressed={d === sel} aria-current={d === data.today ? "date" : undefined}
          aria-label={`${fmtDay(d)} ${roles.join(", ")} 일정 ${evs}건 ${names} 준비 ${tasks}건`}
          onClick={() => { if (d !== sel && (!adding || discard())) setPicked(d); }}>
          <span>{d.endsWith("-01") ? Number(d.slice(5, 7)) + "/1" : Number(d.slice(8))}</span>
          <small>{roles.length ? roles.length === 1 && roles[0].length <= 3 ? roles[0] : "근무" : ""}</small>
          <span className="fortnight-signs" aria-hidden="true">{evs > 0 && <i/>}{tasks > 0 && <b/>}</span>
        </button>;
      })}
    </div>
    <p className="fortnight-signs"><i/>일정 {data.events.length}건 <b/>준비 작업 {data.prepTasks.length}건</p>
    <header><h3>{fmtDay(sel)}{sel === data.today && " · 오늘"}</h3>
      {!adding && <button className="s-pill line" disabled={busy} onClick={openForm} data-testid="button-open-event-form">일정 추가</button>}
    </header>
    {adding && <fieldset disabled={busy}>
      <legend>직원 공유 일정</legend>
      <div className="fortnight-kinds" role="group" aria-label="종류">
        {eventKinds.map(k => <button key={k} className={`s-chip ${kind === k ? "on" : ""}`}
          aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`kind-${k}`}>{STAFF_EVENT_KIND_LABEL[k]}</button>)}
      </div>
      <label>일정 이름<input className="s-input" value={title} maxLength={60} onChange={e => setTitle(e.target.value)}
        placeholder="예) 디저트 단체 주문 30개" data-testid="input-event-title"/></label>
      <div className="fortnight-dates">
        <label>시작일<input className="s-input" type="date" value={start} onChange={e => {
          setStart(e.target.value);
          if (e.target.value > end) setEnd(e.target.value);
        }} data-testid="input-event-start"/></label>
        <label>종료일<input className="s-input" type="date" min={start} value={end} onChange={e => setEnd(e.target.value)} data-testid="input-event-end"/></label>
      </div>
      <label>메모 (선택)<input className="s-input" value={memo} maxLength={500} onChange={e => setMemo(e.target.value)} placeholder="수량, 픽업 시간 등"/></label>
      <div className="fortnight-kinds">
        <button className="s-pill" onClick={save} data-testid="button-save-event">{busy ? "등록 중…" : "등록"}</button>
        <button className="s-pill line" onClick={discard}>취소</button>
      </div>
    </fieldset>}
    {!!shifts.length && <article><span>내 근무</span><div>{shifts.map(s => shiftLabel(s.position)).join(" · ")}</div></article>}
    {!selEvents.length && !selTasks.length && !shifts.length && <p>이날은 등록된 일정이 없습니다.</p>}
    {selEvents.map(e => <article key={e.id} data-testid={`cal-event-${e.id}`}>
      <span>{STAFF_EVENT_KIND_LABEL[e.kind] ?? "기타"}</span>
      <div><strong>{e.title}</strong>
        {e.startDate !== e.endDate && <small>{e.startDate} – {e.endDate}</small>}
        <small>{e.memo || `${e.createdByName} 등록`}</small>
      </div>
      <button disabled={busy} onClick={() => removeEvent(e)} aria-label={`${e.title} 삭제`}><Trash2 size={16}/></button>
    </article>)}
    {selTasks.map(t => <article key={t.id}>
      <span>준비 작업</span><div>{t.title}
        {t.done === 1 && <small><Check size={14} aria-hidden="true"/>{t.doneByName} 완료</small>}
      </div>
    </article>)}
  </section>;
}
