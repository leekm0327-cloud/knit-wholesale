import { ListRetry } from "@/components/AdminListTools";
import { RosterCopy } from "@/components/RosterCopy";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import "./admin-roster.css";
import WorkNotes, { useWorkNotes } from "@/components/WorkNotes";
import { useAuth } from "@/lib/auth";
import ShiftTypesEditor, { useShiftTypes } from "@/components/ShiftTypesEditor";
import ShiftHoursEditor from "@/components/ShiftHoursEditor";
import { ScheduleRequests, ScheduleLeaveNotice } from "@/components/ScheduleRequests";
import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { rosterColors } from "@/lib/staffColors";
import { emptyShifts, monthWeeks, weekDays } from "@shared/roster-month";
import { kstDay, type AlertConfig } from "@shared/staff-alerts";
import { WEEKLY_TARGET_DAYS, type Shift, type PublicStaff } from "@shared/schema";
import { ChevronLeft, ChevronRight } from "lucide-react";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const dow = (d: string) => DOW[(new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7];
const long = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 ${dow(d)}요일`;

type Res = { shifts: Shift[]; staff: PublicStaff[] };
type Cell = { date: string; slot: string };

export default function AdminStaffSchedule() {
  const { toast } = useToast();
  const { user } = useAuth();
  const owner = user?.adminRole === "owner";
  const today = kstDay();
  const thisMonth = { y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 };
  // Match the width available inside the admin sidebar, including split-screen.
  const [desk, setDesk] = useState<HTMLDivElement | null>(null);
  const [mobile, setMobile] = useState(() => window.innerWidth <= 700);
  useLayoutEffect(() => {
    if (!desk) return;
    const observer = new ResizeObserver(([entry]) => setMobile(entry.contentRect.width <= 700));
    observer.observe(desk);
    return () => observer.disconnect();
  }, [desk]);
  const [cursor, setCursor] = useState(thisMonth);
  const [day, setDay] = useState(today);
  const [showEmpty, setShowEmpty] = useState(false);
  const [settings, setSettings] = useState(false);
  const [copying, setCopying] = useState(false);
  const [noteTarget, setNoteTarget] = useState<{ staffId: number; date: string } | null>(null);
  const [picked, setPicked] = useState<Cell | null>(null);

  const weeks = useMemo(() => monthWeeks(cursor.y, cursor.m), [cursor]);
  const from = weeks[0][0], to = weeks[weeks.length - 1][6];
  const { data, isLoading, isError, refetch } = useQuery<Res>({ queryKey: [`/api/admin/staff/shifts?from=${from}&to=${to}`] });
  const { data: leave = [] } = useQuery<{ staffId: number; date: string }[]>({ queryKey: [`/api/admin/staff/leave/days?from=${from}&to=${to}`] });
  const { data: hours } = useQuery<AlertConfig>({ queryKey: ["/api/admin/staff/shift-hours"] });
  const notes = useWorkNotes(from, to);
  const shifts = data?.shifts ?? [], staff = data?.staff ?? [];
  const shiftConfig = useShiftTypes(true, shifts), label = shiftConfig.label;
  const slots = shiftConfig.visible.map(t => t.id);
  // A week that straddles two months belongs to both cached schedules.
  const invalidate = () => queryClient.invalidateQueries({
    predicate: q => String(q.queryKey[0]).startsWith("/api/admin/staff/shifts?"),
  });

  const active = staff.filter(s => s.active === 1);
  const names = new Map(staff.map(s => [s.id, s.name]));
  const color = rosterColors(staff);
  const cells = new Map(shifts.map(s => [s.workDate + "|" + s.position, s]));
  const at = (c: Cell) => cells.get(c.date + "|" + c.slot);
  const gaps = emptyShifts(weeks, slots, shifts, today);
  const isGap = (c: Cell) => gaps.some(g => g.date === c.date && g.slot === c.slot);
  const counts = weeks.map(week => weekDays(week, shifts));
  const inMonth = (d: string) => Number(d.slice(5, 7)) === cursor.m + 1;
  const planned = shifts.some(s => inMonth(s.workDate));
  const plan = planned ? { y: cursor.m === 11 ? cursor.y + 1 : cursor.y, m: (cursor.m + 1) % 12 } : cursor;
  const hasNote = (s: Shift) => owner && !!notes.data?.some(n => n.staffId === s.staffId && n.date === s.workDate && n.text);
  const current = weeks.flat().includes(day) && (inMonth(day) || day === today) ? day : weeks.flat().find(inMonth)!;
  const pickedShift = picked && at(picked);

  async function assign({ date, slot }: Cell, staffId: number) {
    if (staffId && !shiftConfig.types.some(t => t.id === slot && t.enabled)) {
      toast({ title: "사용 중지된 시프트입니다. 설정에서 다시 활성화해 주세요." });
      return;
    }
    try {
      if (staffId === 0) await apiRequest("POST", "/api/admin/staff/shifts/clear", { workDate: date, slot });
      else await apiRequest("POST", "/api/admin/staff/shifts/assign", { workDate: date, slot, staffId });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(err) });
    }
  }

  function moveMonth(delta: number) {
    const d = new Date(cursor.y, cursor.m + delta, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
  }

  /** 그 칸에 바로 넣을 수 있는 사람. 그날 근무와 연차가 없고, 그 주에 적게 일한 순서다. */
  function free({ date }: Cell) {
    const count = counts[weeks.findIndex(w => w.includes(date))];
    return active.filter(s => s.staffRole !== "owner"
        && !shifts.some(x => x.workDate === date && x.staffId === s.id)
        && !leave.some(l => l.date === date && l.staffId === s.id))
      .map(s => ({ id: s.id, name: s.name, n: count.get(s.id) ?? 0 }))
      .sort((a, b) => a.n - b.n).slice(0, 3);
  }

  function chip(c: Cell, interactive = true) {
    const shift = at(c), gap = !shift && isGap(c);
    const name = shift ? names.get(shift.staffId) ?? "직원" : gap ? "비어 있음" : "미배정";
    const look = {
      key: c.slot, className: "month-cell", "data-gap": gap || undefined, "data-blank": (!shift && !gap) || undefined,
      "data-note": (shift && hasNote(shift)) || undefined,
      style: shift ? { backgroundColor: color(shift.staffId).bg, color: color(shift.staffId).fg } : undefined,
    };
    if (!interactive) return <span {...look}>{name}</span>;
    return (
      <button type="button" {...look} aria-haspopup="dialog" data-testid={`cell-shift-${c.date}-${c.slot}`}
        title={label(c.slot)} aria-label={`${long(c.date)} ${label(c.slot)} · ${name}${shift && hasNote(shift) ? ", 메모 있음" : ""}`}
        onClick={() => setPicked(c)}>
        {!mobile && <i>{label(c.slot).slice(0, 1)}</i>}<span>{name}</span>
      </button>
    );
  }

  const calendar = (
    <div className="month-grid" role="group" aria-label={`${cursor.m + 1}월 근무표`}>
      {DOW.map(d => <div key={d} className="month-dow">{d}</div>)}
      {weeks.map((week, w) => week.map(date => {
        const shown = slots.filter(slot => at({ date, slot }) || isGap({ date, slot })
          || (!mobile && (showEmpty || (!counts[w].size && date >= today))));
        const head = <h3><span>{Number(date.slice(8))}</span>{hours?.holidays?.includes(date) && <em>공휴일</em>}</h3>;
        const look = { key: date, className: "month-day", "data-out": !inMonth(date) || undefined,
          "aria-current": date === today ? "date" as const : undefined };
        return mobile ? (
          <button type="button" {...look} aria-pressed={date === current} onClick={() => setDay(date)}
            aria-label={`${long(date)} 근무 보기, ${shown.map(slot => {
              const shift = at({ date, slot });
              return label(slot) + " " + (shift ? names.get(shift.staffId) ?? "직원" : "비어 있음");
            }).join(", ") || "배정 없음"}`}>
            {head}{shown.map(slot => chip({ date, slot }, false))}
          </button>
        ) : <section {...look} aria-label={long(date)}>{head}{shown.map(slot => chip({ date, slot }))}</section>;
      }))}
    </div>
  );

  return (
    <AdminLayout>
      <div ref={setDesk} data-compact={mobile} className="admin-desk admin-schedule mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="month-head">
          <h1 className="font-display">근무 스케줄</h1>
          <nav className="month-nav" aria-label="달 이동">
            <button type="button" onClick={() => moveMonth(-1)} data-testid="button-prev-month" aria-label="이전 달"><ChevronLeft size={18} /></button>
            <b aria-live="polite">{cursor.y}년 {cursor.m + 1}월</b>
            <button type="button" onClick={() => moveMonth(1)} data-testid="button-next-month" aria-label="다음 달"><ChevronRight size={18} /></button>
            {(cursor.y !== thisMonth.y || cursor.m !== thisMonth.m) && <button type="button" className="month-link"
              onClick={() => { setCursor(thisMonth); setDay(today); }}>이번 달</button>}
          </nav>
          <div className="month-actions">
            <button type="button" disabled={!data || !active.length} onClick={() => setCopying(true)}>{plan.m + 1}월 근무 짜기</button>
            <button type="button" aria-expanded={settings} onClick={() => { setSettings(v => !v); setNoteTarget(null); }}>설정</button>
          </div>
        </header>

        {(settings || noteTarget) && <div className="roster-tools">
          <WorkNotes staff={staff} notes={notes.data ?? []} target={noteTarget} select={setNoteTarget} isError={notes.isError} />
          {settings && <><ShiftTypesEditor /><ShiftHoursEditor shifts={shifts} staff={staff} /></>}
          {!owner && <p className="roster-hint">시프트와 시간 설정은 대표만 바꿀 수 있습니다.</p>}
        </div>}

        {isError ? <ListRetry subject="근무 스케줄" retry={refetch} /> : isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : active.length === 0 ? (
          <Card className="p-10 text-center">
            <p className="text-sm text-muted-foreground">
              등록된 직원이 없습니다. 먼저 <span className="font-medium text-foreground">직원 계정</span>에서 직원을 추가해 주세요.
            </p>
          </Card>
        ) : (
          <div className="month-layout">
            <div>
              {calendar}
              {mobile ? <section className="month-detail" aria-label="고른 날의 근무">
                <h2 aria-live="polite">{long(current)}</h2>
                <div>{slots.map(slot => <div key={slot}><small>{label(slot)}</small>{chip({ date: current, slot })}</div>)}</div>
              </section> : <button type="button" className="month-link" aria-pressed={showEmpty} onClick={() => setShowEmpty(v => !v)}>
                {showEmpty ? "빈 칸 접기" : "빈 칸 모두 펼치기"}
              </button>}
            </div>
            <aside>
              <section>
                <h2>{planned ? `빈 근무 ${gaps.length}` : "아직 짜지 않은 달"}</h2>
                {!planned ? <p className="roster-hint">위의 ‘{plan.m + 1}월 근무 짜기’를 누르면 한 주를 골라 한 번에 채울 수 있습니다.</p>
                  : !gaps.length && <p className="roster-hint">채울 근무가 없습니다.</p>}
                {gaps.slice(0, 6).map(g => <div key={g.date + g.slot} className="month-task">
                  <p>{short(g.date)} {dow(g.date)} {label(g.slot)}</p>
                  <div>
                    {free(g).map(p => <button type="button" key={p.id} onClick={() => void assign(g, p.id)}
                      aria-label={`${long(g.date)} ${label(g.slot)}에 ${p.name} 배정, 그 주 ${p.n}일 근무`}>{p.name} <small>그 주 {p.n}일</small></button>)}
                    {!free(g).length && <button type="button" onClick={() => setPicked(g)}>직접 고르기</button>}
                  </div>
                </div>)}
                {gaps.length > 6 && <p className="roster-hint">외 {gaps.length - 6}칸은 달력에 점선으로 표시했습니다.</p>}
              </section>
              <ScheduleRequests admin />
              <ScheduleLeaveNotice admin from={from} to={to} staff={staff} />
              <section className="month-weeks">
                <h2>주 {WEEKLY_TARGET_DAYS}일 확인</h2>
                {weeks.map((week, i) => {
                  const off = active.filter(s => s.staffRole !== "owner" && (counts[i].get(s.id) ?? 0) !== WEEKLY_TARGET_DAYS);
                  return <p key={week[0]}><span>{short(week[0])} – {short(week[6])}</span><span>
                    {!counts[i].size ? "아직 안 짬" : !off.length ? `모두 ${WEEKLY_TARGET_DAYS}일` : off.map(s => {
                      const n = counts[i].get(s.id) ?? 0;
                      return <span key={s.id} data-low={n < WEEKLY_TARGET_DAYS || undefined}>{s.name} {n}일</span>;
                    })}
                  </span></p>;
                })}
              </section>
            </aside>
          </div>
        )}

        {copying && <RosterCopy year={plan.y} month={plan.m} close={() => setCopying(false)}
          done={() => { setCursor(plan); invalidate(); }} />}
        <Dialog open={!!picked} onOpenChange={open => { if (!open) setPicked(null); }}>
          {picked && <DialogContent className="week-dialog">
            <DialogTitle>{long(picked.date)} · {label(picked.slot)}</DialogTitle>
            <DialogDescription>근무자를 선택하면 바로 저장됩니다.</DialogDescription>
            <div className="week-options">
              {active.map(person => (
                <button type="button" key={person.id} aria-pressed={person.id === pickedShift?.staffId}
                  onClick={() => {
                    if (person.id !== pickedShift?.staffId) void assign(picked, person.id);
                    setPicked(null);
                  }}>
                  <i style={{ background: color(person.id).bg }} />{person.name}
                </button>
              ))}
            </div>
            {pickedShift && <div className="week-extras">
              {owner && <button type="button" onClick={() => {
                setNoteTarget({ date: picked.date, staffId: pickedShift.staffId });
                setPicked(null);
              }}>{names.get(pickedShift.staffId)} 메모 {hasNote(pickedShift) ? "보기" : "남기기"}</button>}
              <button type="button" onClick={() => {
                void assign(picked, 0);
                setPicked(null);
              }}>배정 해제</button>
            </div>}
          </DialogContent>}
        </Dialog>
      </div>
    </AdminLayout>
  );
}
