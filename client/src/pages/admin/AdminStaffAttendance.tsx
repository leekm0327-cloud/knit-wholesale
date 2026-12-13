import { jumpToSection } from "@/components/AdminDeskTools";
import { ResetFilters } from "@/components/AdminListTools";
import StaffPayroll from '@/components/StaffPayroll';
import AttendanceRequests from "@/components/AttendanceRequests";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import "./admin-people.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import type { Attendance, PublicStaff, AttendanceSummaryRow } from "@shared/schema";
import { Loader2, Save, Trash2 } from "lucide-react";

type Row = Attendance & { minutes: number; staffName: string };
type Res = { rows: Row[]; summary: AttendanceSummaryRow[]; staff: PublicStaff[]; from: string; to: string };

function monthStart(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function hhmm(ts: number | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
/** "09:30" + 날짜 → epoch ms (로컬 기준) */
function toTs(date: string, hm: string): number | null {
  if (!hm) return null;
  const [h, m] = hm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const d = new Date(`${date}T00:00:00`);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}
function fmtMinutes(m: number): string {
  if (!m) return "-";
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

export default function AdminStaffAttendance() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [staffFilter, setStaffFilter] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [edit, setEdit] = useState<Record<number, { inT: string; outT: string; brk: string }>>({});
  const [busy, setBusy] = useState(false);

  // 수동 입력 폼
  const [mStaff, setMStaff] = useState("");
  const [mDate, setMDate] = useState(today());
  const [mIn, setMIn] = useState("09:00");
  const [mOut, setMOut] = useState("18:00");

  const key = `/api/admin/staff/attendance?from=${from}&to=${to}`;
  const validRange = !!from && !!to && from <= to;
  const { data, isLoading, isError, refetch } = useQuery<Res>({ queryKey: [key], enabled: validRange });

  const invalidate = () => { queryClient.invalidateQueries({ queryKey: [key] }); queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('/api/admin/payroll/')}); };

  async function saveRow(r: Row) {
    const e = edit[r.id] ?? { inT: hhmm(r.clockInAt), outT: hhmm(r.clockOutAt), brk: String(r.breakMinutes) };
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff/attendance", {
        staffId: r.staffId,
        workDate: r.workDate,
        clockInAt: toTs(r.workDate, e.inT),
        clockOutAt: toTs(r.workDate, e.outT),
        breakMinutes: Number(e.brk) || 0,
      });
      toast({ title: "저장되었습니다." });
      setEdit((prev) => { const n = { ...prev }; delete n[r.id]; return n; });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeRow(r: Row) {
    if (!confirm(`${r.staffName} · ${r.workDate} 기록을 지울까요?\n지운 기록은 되돌릴 수 없습니다.`)) return;
    setBusy(true);
    try {
      await apiRequest("DELETE", `/api/admin/staff/attendance/${r.id}`);
      toast({ title: "기록을 삭제했습니다." });
      setEdit((prev) => {
        const n = { ...prev };
        delete n[r.id];
        return n;
      });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function addManual() {
    const staffId = Number(mStaff);
    if (!staffId) {
      toast({ variant: "destructive", title: "직원을 선택해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff/attendance", {
        staffId,
        workDate: mDate,
        clockInAt: toTs(mDate, mIn),
        clockOutAt: toTs(mDate, mOut),
        breakMinutes: 0,
      });
      toast({ title: "근태가 입력되었습니다." });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "입력 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  const totalMinutes = (data?.summary ?? []).reduce((s, r) => s + r.minutes, 0);

  const now = today();
  const previousEnd = new Date(Date.parse(monthStart()) - 86400000).toISOString().slice(0, 10);
  const ranges = [
    { label: "오늘", start: now, end: now },
    { label: "이번 달", start: monthStart(), end: now },
    { label: "지난달", start: previousEnd.slice(0, 7) + "-01", end: previousEnd },
  ];
  const allRows = data?.rows ?? [];
  const names = new Map(allRows.map(r => [String(r.staffId), r.staffName]));
  const selected = names.has(staffFilter) ? staffFilter : "";
  const staffRows = allRows.filter(r => !selected || selected === String(r.staffId));
  const missed = (r: Row) => !!r.clockInAt && !r.clockOutAt && r.workDate < now;
  const openByStaff = new Map<number, { past: number; today: number }>();
  for (const row of allRows) {
    if (!row.clockInAt || row.clockOutAt || row.workDate > now) continue;
    const count = openByStaff.get(row.staffId) ?? { past: 0, today: 0 };
    if (row.workDate === now) count.today++;
    else count.past++;
    openByStaff.set(row.staffId, count);
  }
  const missing = staffRows.filter(missed);
  const allMissed = allRows.filter(missed).length;
  function showDays(person = "", missedOnly = false) {
    setStaffFilter(person);
    setMissingOnly(missedOnly);
    requestAnimationFrame(() => jumpToSection("desk-days"));
  }
  const rows = missingOnly ? missing : staffRows;

  return (
    <AdminLayout>
      <div className="admin-desk erp-page people-page">
        <div className="eyebrow">Attendance</div>
        <h1>근태 현황</h1>
        <AdminFold id="AdminStaffAttendance.tsx-intro-0"><p>
          출퇴근 기록을 수정한 뒤 해당 행의 저장을 눌러 주세요. 퇴근 미기록은 어제까지의 기록에서 확인합니다.
        </p></AdminFold>

        {user?.adminRole === "owner" && (
          <div className="people-review">
            <AttendanceRequests />
            <details className="people-fold">
              <summary>파트타이머 급여</summary>
              <StaffPayroll />
            </details>
          </div>
        )}

        <div className="people-range">
          <div className="people-dates">
            <label>시작일<Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label>종료일<Input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
          </div>
          <div className="people-tabs" role="group" aria-label="조회 기간">
            {ranges.map(({ label, start, end }) => (
              <button key={label} aria-pressed={from === start && to === end}
                onClick={() => {setFrom(start); setTo(end);}}>{label}</button>
            ))}
          </div>
        </div>

        {!validRange ? (
          <p role="alert" className="people-empty">시작일과 종료일을 순서대로 선택해 주세요.</p>
        ) : isError ? (
          <p role="alert" className="people-empty">근태 기록을 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : isLoading || !data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <section className="people-block">
              <div className="people-heading">
                <h2>직원별 합계</h2>
                <strong>총 {totalMinutes ? fmtMinutes(totalMinutes) : "0시간"}</strong>
              </div>
              {!!allRows.length && <nav className="desk-jumps" aria-label="일별 기록 바로가기">
                <button type="button" onClick={()=>showDays()}>전체 기록 {allRows.length}건</button>
                {!!allMissed && <button type="button" data-alert="true" onClick={()=>showDays("",true)}>퇴근 미기록 {allMissed}건</button>}
              </nav>}
              {data.summary.length === 0 ? (
                <p className="people-empty">이 기간에 기록이 없습니다.</p>
              ) : (
                <ul>
                  {data.summary.map(s => {
                    const open = openByStaff.get(s.staffId);
                    return (
                      <li key={s.staffId} className="people-row">
                        <div>
                          <h3>{names.has(String(s.staffId))
                            ? <button className="desk-inline" type="button" aria-label={s.name+" 일별 기록"} onClick={()=>showDays(String(s.staffId))}>{s.name}</button>
                            : s.name}</h3>
                          <p>{s.position} · {s.days}일 근무</p>
                        </div>
                        <div className="people-value">
                          <strong>{s.minutes ? fmtMinutes(s.minutes) : "0시간"}</strong>
                          {!!open?.past && <p data-alert="true">퇴근 미기록 {open.past}일</p>}
                          {!!open?.today && <p data-accent="true">오늘 퇴근 전</p>}
                          {!open && !!s.openDays && <p>퇴근 기록 없음 {s.openDays}일</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <details className="people-fold">
              <summary>근태 수동 입력</summary>
              <div className="people-manual">
                <label>직원
                  <select value={mStaff} onChange={e => setMStaff(e.target.value)}>
                    <option value="">직원 선택</option>
                    {data.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label>날짜<Input type="date" value={mDate} onChange={e => setMDate(e.target.value)} /></label>
                <label>출근<Input type="time" value={mIn} onChange={e => setMIn(e.target.value)} /></label>
                <label>퇴근<Input type="time" value={mOut} onChange={e => setMOut(e.target.value)} /></label>
                <Button onClick={addManual} disabled={busy} data-testid="button-add-attendance">
                  {busy ? <Loader2 className="animate-spin" /> : "입력"}
                </Button>
              </div>
            </details>

            <section className="people-block">
              <div className="people-heading"><h2 id="desk-days" tabIndex={-1}>일별 기록</h2><span>{rows.length}건</span></div>
              <div className="people-filters">
                <select aria-label="일별 기록 직원" value={selected} onChange={e => setStaffFilter(e.target.value)}>
                  <option value="">전체 직원</option>
                  {Array.from(names, ([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
                <label>
                  <input type="checkbox" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} />
                  퇴근 미기록 <strong data-alert={missing.length > 0}>{missing.length}건</strong>
                </label>
                <ResetFilters active={!!selected || missingOnly} reset={()=>{setStaffFilter("");setMissingOnly(false)}}/>
              </div>
              {!rows.length && <p className="people-empty">{missingOnly ? "어제까지 퇴근 미기록이 없습니다." : "이 기간에 기록이 없습니다."}</p>}
              {rows.map(r => {
                const e = edit[r.id] ?? { inT: hhmm(r.clockInAt), outT: hhmm(r.clockOutAt), brk: String(r.breakMinutes) };
                const dirty = !!edit[r.id];
                return (
                  <div key={r.id} className="people-time" data-testid={`row-attendance-${r.id}`}>
                    <div className="people-day">
                      <div><h3>{r.staffName}</h3><p>{r.workDate}</p></div>
                      <div className="people-value">
                        {missed(r) ? <strong data-alert="true">퇴근 미기록</strong>
                          : r.clockInAt && !r.clockOutAt ? <strong data-accent="true">퇴근 전</strong>
                          : <strong>{fmtMinutes(r.minutes)}</strong>}
                        {r.editedByAdmin === 1 && <p>관리자 수정</p>}
                      </div>
                    </div>
                    <div className="people-clocks">
                      <label>출근<Input type="time" value={e.inT}
                        onChange={ev => setEdit(p => ({ ...p, [r.id]: { ...e, inT: ev.target.value } }))} /></label>
                      <label>퇴근<Input type="time" value={e.outT}
                        onChange={ev => setEdit(p => ({ ...p, [r.id]: { ...e, outT: ev.target.value } }))} /></label>
                      <label>휴게(분)<Input inputMode="numeric" value={e.brk}
                        onChange={ev => setEdit(p => ({ ...p, [r.id]: { ...e, brk: ev.target.value } }))} /></label>
                    </div>
                    <div className="people-edit">
                      {dirty ? (
                        <>
                          <Button size="sm" variant="outline" disabled={busy}
                            onClick={() => setEdit(prev => {const next = { ...prev }; delete next[r.id]; return next;})}>취소</Button>
                          <Button size="sm" onClick={() => saveRow(r)} disabled={busy}><Save />저장</Button>
                        </>
                      ) : (
                        <Button size="icon" variant="ghost" onClick={() => removeRow(r)} disabled={busy}
                          aria-label="기록 삭제" data-testid={`button-delete-attendance-${r.id}`}><Trash2 /></Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
