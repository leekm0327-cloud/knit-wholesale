import { matchesSearch } from "@/components/AdminListTools";
import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useShiftTypes } from "@/components/ShiftTypesEditor";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import { FeatureShell, LoadState, MonthPicker, koreaToday, monthRange } from "./FeatureUI";
import type { CalendarItem } from "@shared/workspace-features";

const filters = ["전체", "근무", "단체주문", "행사", "방문 세팅", "기타·점검"];
const kinds = { order: "단체주문", event: "행사", etc: "기타·점검" };
const weekdays = "일월화수목금토";
const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();

export default function OperationsCalendar({ staff = false }: { staff?: boolean }) {
  const { formatShiftText } = useShiftTypes(!staff);
  const { toast } = useToast();
  const client = useQueryClient();
  const [selected, setSelected] = useState(koreaToday);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("전체");
  const [form, setForm] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<keyof typeof kinds>("event");
  const [end, setEnd] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const month = selected.slice(0, 7);
  const { from, to } = monthRange(month);
  const prefix = staff ? "/api/staff" : "/api/admin";
  const q = useQuery<CalendarItem[]>({
    queryKey: [prefix + "/operations-calendar", month], staleTime: 0, refetchInterval: 60000,
    queryFn: async () => (await apiRequest("GET", `${prefix}/operations-calendar?from=${from}&to=${to}`)).json()
  });
  const rows = (q.data || []).filter(e =>
    (filter === "전체" || e.kind === filter) &&
    matchesSearch(search, [e.title, e.kind, e.date, e.endDate, e.kind === "근무" ? formatShiftText(e.detail) : e.detail]));
  const dates = Array.from({ length: Number(to.slice(-2)) }, (_, i) => month + "-" + String(i + 1).padStart(2, "0"));
  const onDate = (d: string) => rows.filter(e => e.date <= d && e.endDate >= d);
  const events = onDate(selected);
  const today = koreaToday();
  const ready = !q.isPending && !q.isError;
  const matchingDates = search.trim() && ready ? dates.filter(d => onDate(d).length) : [];
  function closeEditor() {
    if (busy || (form && (title || memo || end !== selected) && !confirm("작성 중인 일정을 닫을까요?"))) return false;
    setForm(false);
    setTitle("");
    setMemo("");
    setEnd("");
    return true;
  }
  function choose(day: string) {
    if (day !== selected && closeEditor()) setSelected(day);
  }
  async function save() {
    if (busy) return;
    if (!title.trim() || (end && end < selected)) {
      toast({ variant: "destructive", title: "제목과 일정 날짜를 확인해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", prefix + (staff ? "/events" : "/staff/events"), {
        title, kind, startDate: selected, endDate: end || selected, memo
      });
      setForm(false);
      setTitle("");
      setMemo("");
      setEnd("");
      if (filter !== "전체" && filter !== kinds[kind]) setFilter("전체");
      for (const key of ["/api/staff/calendar", "/api/staff/home", "/api/staff/operations-calendar", "/api/admin/operations-calendar"]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
      toast({ title: "일정을 등록했어요." });
    } catch (e) {
      toast({ variant: "destructive", title: staffFeedback(e) });
    } finally { setBusy(false); }
  }
  return <FeatureShell staff={staff} title="매장 운영 캘린더">
    <div className="store-view store-calendar">
      <div>
        <MonthPicker month={month} today disabled={busy} onChange={(m, current) => choose(current ? koreaToday() : m + "-01")}/>
        <div className="ops-filters" role="group" aria-label="일정 종류">
          {filters.map(k => <button key={k} disabled={busy} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k}</button>)}
        </div>
        <div className="desk-find ops-calendar-search">
          <input type="search" aria-label="이번 달 일정 검색" placeholder="일정명·근무자·내용 검색" disabled={busy}
            value={search} onChange={e=>setSearch(e.target.value)}/>
          {ready && search.trim() && <span role="status">해당 날짜 {matchingDates.length}일</span>}
          {matchingDates.length > 0 && <button type="button" disabled={busy} className="desk-inline"
            onClick={()=>choose(matchingDates.filter(d=>d<selected).at(-1) ?? matchingDates[matchingDates.length-1])}>이전 일정일</button>}
          {matchingDates.length > 0 && <button type="button" disabled={busy} className="desk-inline"
            onClick={()=>choose(matchingDates.find(d=>d>selected) ?? matchingDates[0])}>다음 일정일</button>}
          {(search || filter !== "전체") && <button type="button" disabled={busy} className="desk-inline"
            onClick={()=>{setSearch("");setFilter("전체")}}>조건 초기화</button>}
        </div>
        <LoadState query={q}/>
        <div className="ops-days">
          {weekdays.split("").map(d => <span key={d}>{d}</span>)}
          {Array.from({ length: weekday(from) }, (_, i) => <span key={i}/>)}
          {dates.map(d => {
            const count = onDate(d).length;
            return <button key={d} disabled={busy} aria-label={ready ? `${d} ${count}건` : d}
              aria-current={today === d ? "date" : undefined} aria-pressed={d === selected} onClick={() => choose(d)}>
              <span>{Number(d.slice(-2))}</span><small>{ready && count > 0 ? count + "건" : ""}</small>
            </button>;
          })}
        </div>
      </div>
      <section className="ops-agenda">
        <div className="workspace-line">
          <h2>{Number(month.slice(-2))}월 {Number(selected.slice(-2))}일 {weekdays[weekday(selected)]}요일</h2>
          {!form && <button className="f-primary" disabled={busy} onClick={() => {
            setForm(true);
            setEnd(selected);
            setKind(filter === "단체주문" ? "order" : filter === "기타·점검" ? "etc" : "event");
          }}>일정 추가</button>}
        </div>
        {form && <fieldset className="ops-event-form" disabled={busy}>
          <p className="f-muted">{selected.replaceAll("-", ".")}부터 시작하며 직원에게도 공개됩니다.</p>
          <label>제목<input maxLength={60} value={title} onChange={e => setTitle(e.target.value)}/></label>
          <div className="ops-pair">
            <label>종류<select value={kind} onChange={e => setKind(e.target.value as keyof typeof kinds)}>
              {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>종료일<input type="date" min={selected} value={end} onChange={e => setEnd(e.target.value)}/></label>
          </div>
          <label>전달사항<textarea rows={3} value={memo} maxLength={500} onChange={e => setMemo(e.target.value)}/></label>
          <div className="ops-buttons">
            <button className="f-primary" onClick={save}>{busy ? "저장 중…" : "일정 저장"}</button>
            <button onClick={closeEditor}>취소</button>
          </div>
        </fieldset>}
        {ready && !events.length && <p className="ops-empty-row">
          {search.trim() ? "이 날짜에 일치하는 일정이 없습니다." : filter === "전체" ? "등록된 일정이 없습니다." : <>{filter} 일정이 없습니다. <button onClick={() => setFilter("전체")}>전체 보기</button></>}
        </p>}
        {ready && events.map(e => <article key={e.id}>
          <span>{e.kind}</span><div><h3>{e.title}</h3>
            {e.date !== e.endDate && <small>{e.date} – {e.endDate}</small>}
            <p>{e.kind === "근무" ? formatShiftText(e.detail) : e.detail}</p>
            {e.href && <Link className="f-button" href={e.href}>원래 화면에서 보기 · 수정</Link>}
          </div>
        </article>)}
      </section>
    </div>
  </FeatureShell>;
}
export function StaffOperationsCalendar() { return <OperationsCalendar staff/>; }
