import { SectionLinks } from "@/components/AdminDeskTools";
import { ListRetry } from "@/components/AdminListTools";
import { RosterOverview } from "@/components/RosterOverview";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import "./admin-roster.css";
import { ScheduleWeek } from "@/components/ScheduleWeek";
import WorkNotes,{useWorkNotes} from '@/components/WorkNotes';
import {useAuth} from '@/lib/auth';
import ShiftTypesEditor,{useShiftTypes} from '@/components/ShiftTypesEditor';
import ShiftHoursEditor from "@/components/ShiftHoursEditor";
import {ScheduleRequests,ScheduleLeaveNotice} from "@/components/ScheduleRequests";
import { AdminFold } from "@/components/AdminFold";
import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { staffColor } from "@/lib/staffColors";
import { WEEKLY_TARGET_DAYS, type Shift, type PublicStaff } from "@shared/schema";
import { CalendarDays, ChevronLeft, ChevronRight, AlertTriangle, Copy, ClipboardPaste, X } from "lucide-react";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 그 날이 속한 주의 월요일 */
function mondayOf(d: Date): Date {
  const x = new Date(d);
  const dow = x.getDay();
  x.setDate(x.getDate() - (dow === 0 ? 6 : dow - 1));
  x.setHours(0, 0, 0, 0);
  return x;
}

/** 해당 월을 덮는 주(월~일) 목록. 앞뒤로 걸친 날짜도 포함한다. */
function weeksOfMonth(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const weeks: Date[][] = [];
  let cur = mondayOf(first);
  while (cur <= last) {
    const start = new Date(cur);
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        return d;
      }),
    );
    cur = new Date(cur);
    cur.setDate(cur.getDate() + 7);
  }
  return weeks;
}

function weekLabel(week: Date[], today: Date) {
  const start = week[0];
  const end = week[6];
  if (start.getFullYear() !== end.getFullYear()) {
    return [start, end].map(d => ymd(d).replaceAll("-", ".")).join(" – ");
  }
  const year = start.getFullYear() === today.getFullYear() ? "" : start.getFullYear() + "년 ";
  const nextMonth = start.getMonth() === end.getMonth() ? "" : (end.getMonth() + 1) + "월 ";
  return year + (start.getMonth() + 1) + "월 " + start.getDate() + "일 – " + nextMonth + end.getDate() + "일";
}

type Res = { shifts: Shift[]; staff: PublicStaff[]; from: string; to: string };

export default function AdminStaffSchedule() {
  const { toast } = useToast();
  const {user}=useAuth();
  const [noteTarget,setNoteTarget]=useState<{staffId:number;date:string}|null>(null);
  const today = new Date();
  // Match the width available inside the admin sidebar, including split-screen.
  const [desk, setDesk] = useState<HTMLDivElement | null>(null);
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && window.innerWidth <= 883);
  useLayoutEffect(() => {
    if (!desk) return;
    const observer = new ResizeObserver(([entry]) => setMobile(entry.contentRect.width <= 883));
    observer.observe(desk);
    return () => observer.disconnect();
  }, [desk]);
  const [showWeek, setShowWeek] = useState(true);
  const [focusDay, setFocusDay] = useState(ymd(today));
  const [pickedCell, setPickedCell] = useState<{date:string; slot:string; trigger:HTMLButtonElement} | null>(null);
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [editing, setEditing] = useState<{ date: string; slot: string } | null>(null);
  // 복사해 둔 주의 월요일 날짜. 다른 주에 붙여넣을 때까지 들고 있는다.
  const [copied, setCopied] = useState<string | null>(null);
  const [pasting, setPasting] = useState("");

  const weeks = useMemo(() => weeksOfMonth(cursor.y, cursor.m), [cursor]);
  const from = ymd(weeks[0][0]);
  const to = ymd(weeks[weeks.length - 1][6]);
  const todayStr = ymd(today);
  const notes=useWorkNotes(from,to);

  const key = `/api/admin/staff/shifts?from=${from}&to=${to}`;
  const { data, isLoading, isError, refetch } = useQuery<Res>({ queryKey: [key] });
  const shiftConfig=useShiftTypes(true,data?.shifts??[]);
  const SHIFT_SLOTS=shiftConfig.visible.map(t=>t.id),slotLabel=shiftConfig.label;
  // A week that straddles two months belongs to both cached schedules.
  const invalidate = () => queryClient.invalidateQueries({
    predicate: q => String(q.queryKey[0]).startsWith("/api/admin/staff/shifts?"),
  });

  const activeStaff = (data?.staff ?? []).filter((s) => s.active === 1);
  const nameOf = new Map((data?.staff ?? []).map((s) => [s.id, s.name]));

  // (날짜|슬롯) → shift
  const cellMap = useMemo(() => {
    const m = new Map<string, Shift>();
    for (const s of data?.shifts ?? []) m.set(`${s.workDate}|${s.position}`, s);
    return m;
  }, [data]);

  async function assign(date: string, slot: string, staffId: number) {
    if(staffId && !shiftConfig.types.some(t=>t.id===slot&&t.enabled)){toast({title:"사용 중지된 시프트입니다. 설정에서 다시 활성화해 주세요."});return;}
    setEditing(null);
    try {
      if (staffId === 0) {
        await apiRequest("POST", "/api/admin/staff/shifts/clear", { workDate: date, slot });
      } else {
        await apiRequest("POST", "/api/admin/staff/shifts/assign", { workDate: date, slot, staffId });
      }
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(err) });
    }
  }

  async function pasteWeek(toMonday: string, mode: "fill" | "overwrite") {
    if (!copied) return;
    if (
      mode === "overwrite" &&
      !confirm("이 주의 근무표를 모두 지우고 복사한 주로 덮어씁니다. 진행할까요?")
    )
      return;
    setPasting(toMonday);
    try {
      const res = await apiRequest("POST", "/api/admin/staff/shifts/copy-week", {
        fromMonday: copied,
        toMonday,
        mode,
      });
      const r = await res.json();
      const parts = [`${r.copied}칸을 붙여넣었습니다.`];
      if (r.skippedFilled > 0) parts.push(`이미 차 있던 ${r.skippedFilled}칸은 그대로 두었습니다.`);
      if ((r.skippedLeave ?? []).length > 0) {
        const names = (r.skippedLeave as { staffId: number }[])
          .map((x) => nameOf.get(x.staffId) ?? "직원")
          .filter((v, i, a) => a.indexOf(v) === i)
          .join(", ");
        parts.push(`연차인 ${names}은(는) 넣지 않았습니다.`);
      }
      toast({ title: "복사 완료", description: parts.join(" ") });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "복사 실패", description: errMsg(err) });
    } finally {
      setPasting("");
    }
  }

  function goToDate(date: string) {
    if (!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(date)) return;
    const next = new Date(date + "T00:00:00");
    setCursor({y: next.getFullYear(), m: next.getMonth()});
    setFocusDay(date);
    setEditing(null);
  }

  const shownWeek = weeks.find(week => week.some(d => ymd(d) === focusDay))
    ?? weeks.find(week => week.some(d => ymd(d) === todayStr)) ?? weeks[0];
  const currentDay = shownWeek.find(d => ymd(d) === focusDay) ?? shownWeek.find(d => d.getMonth() === cursor.m) ?? shownWeek[0];
  function shiftWeek(delta: number) {
    const d = new Date(currentDay);
    d.setDate(d.getDate() + delta * 7);
    goToDate(ymd(d));
  }
  const pickedShift = pickedCell && cellMap.get(pickedCell.date + "|" + pickedCell.slot);
  const hasNote = (entry: Shift) => user?.adminRole === "owner" &&
    !!notes.data?.some(n => n.staffId === entry.staffId && n.date === entry.workDate && n.text);

  function moveMonth(delta: number) {
    setCursor((c) => {
      const d = new Date(c.y, c.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  return (
    <AdminLayout>
      <div ref={setDesk} data-compact={mobile} className="admin-desk admin-schedule mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="eyebrow">Schedule</div>
        <div className="roster-title">
          <h1 className="font-display text-xl font-semibold">근무 스케줄</h1>
          {mobile && <div className="week-mode" role="group" aria-label="근무표 보기">
            <button type="button" aria-pressed={showWeek} onClick={() => setShowWeek(true)}>주간</button>
            <button type="button" aria-pressed={!showWeek} onClick={() => setShowWeek(false)}>하루</button>
          </div>}
          {!mobile && !isError && data && activeStaff.length > 0 && weeks.some(w => w.some(d => ymd(d) === todayStr)) && (
            <button type="button" onClick={() => {
              const target = document.getElementById("roster-current");
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: "start" });
            }}>이번 주로 이동</button>
          )}
        </div>
        <div className="roster-tools">
          <WorkNotes staff={data?.staff ?? []} notes={notes.data ?? []} target={noteTarget} select={setNoteTarget} isError={notes.isError} />
          <ShiftTypesEditor />
          <ShiftHoursEditor shifts={data?.shifts ?? []} staff={data?.staff ?? []} />
          <ScheduleRequests admin />
          <ScheduleLeaveNotice admin from={from} to={to} staff={data?.staff ?? []} />
          <AdminFold id="AdminStaffSchedule.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">
            근무 칸을 누르면 직원을 배정할 수 있습니다. 근무일은 하루에 여러 조를 맡아도 1일로 계산합니다. 주 {WEEKLY_TARGET_DAYS}일 미만인 직원은 주간 집계에 표시됩니다.
          </p></AdminFold>
        </div>

        {mobile ? (
          <nav className="week-nav" aria-label="주간 근무표 이동">
            <button type="button" aria-label="이전 주" onClick={() => shiftWeek(-1)}><ChevronLeft size={19} /></button>
            <label>
              <span aria-live="polite">{weekLabel(shownWeek, today)}</span>
              <CalendarDays size={15} aria-hidden />
              <input type="date" aria-label="근무 날짜로 이동" min="2000-01-01" max="2099-12-31" value={ymd(currentDay)}
                onChange={e => goToDate(e.target.value)} />
            </label>
            <button type="button" aria-label="다음 주" onClick={() => shiftWeek(1)}><ChevronRight size={19} /></button>
            <button type="button" className="week-jump" onClick={() => goToDate(todayStr)}>이번 주</button>
          </nav>
        ) : <div className="roster-month mb-4 flex flex-wrap items-center gap-1 sm:gap-2">
          <Button variant="outline" size="sm" onClick={() => moveMonth(-1)} data-testid="button-prev-month" aria-label="이전 달">
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">이전 달</span>
          </Button>
          <span className="px-1 font-display text-base font-semibold text-foreground">
            {cursor.y}년 {cursor.m + 1}월
          </span>
          <Button variant="outline" size="sm" onClick={() => moveMonth(1)} data-testid="button-next-month" aria-label="다음 달">
            <span className="hidden sm:inline">다음 달</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCursor({ y: today.getFullYear(), m: today.getMonth() })}
          >
            이번 달
          </Button>
        </div>}

        {isError ? <ListRetry subject="근무 스케줄" retry={refetch}/> : isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-40 w-full" />
            ))}
          </div>
        ) : activeStaff.length === 0 ? (
          <Card className="p-10 text-center">
            <p className="text-sm text-muted-foreground">
              등록된 직원이 없습니다. 먼저 <span className="font-medium text-foreground">직원 계정</span>에서 직원을 추가해 주세요.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {!mobile && <SectionLinks label="주간 근무표 바로가기" items={weeks.map(week => [
              week.some(d => ymd(d) === todayStr) ? "roster-current" : "roster-" + ymd(week[0]),
              week[0].getMonth()+1 + "/" + week[0].getDate() + " – " + (week[6].getMonth()+1) + "/" + week[6].getDate()
            ])}/>}
            {(mobile ? [shownWeek] : weeks).map((week) => {
              // 이 주의 직원별 근무일 수 — 하루에 두 칸에 들어가도 1일로 센다
              const daysByStaff = new Map<number, Set<string>>();
              for (const d of week) {
                const ds = ymd(d);
                for (const slot of SHIFT_SLOTS) {
                  const cell = cellMap.get(`${ds}|${slot}`);
                  if (!cell) continue;
                  const set = daysByStaff.get(cell.staffId) ?? new Set<string>();
                  set.add(ds);
                  daysByStaff.set(cell.staffId, set);
                }
              }
              const counts = new Map<number, number>(
                Array.from(daysByStaff.entries()).map(([id, set]) => [id, set.size]),
              );
              // 아직 아무도 배정하지 않은 주는 경고를 띄우지 않는다 (앞으로 짤 주)
              const weekEmpty = counts.size === 0;
              // 대표는 주 5일 기준 대상이 아니다
              const short = weekEmpty
                ? []
                : activeStaff.filter(
                    (s) => s.staffRole !== "owner" && (counts.get(s.id) ?? 0) < WEEKLY_TARGET_DAYS,
                  );

              const weekMonday = ymd(week[0]);
              const isCopied = copied === weekMonday;

              return (
                <Card key={weekMonday} className="roster-card overflow-hidden"
                  id={week.some(d => ymd(d) === todayStr) ? "roster-current" : "roster-" + weekMonday}
                  tabIndex={-1}>
                  {/* 주 단위 복사·붙여넣기 */}
                  <div className="roster-copy flex flex-wrap items-center gap-2 border-b px-4 py-2">
                    {!mobile && <span className="font-display text-xs text-muted-foreground">
                      {week[0].getMonth() + 1}/{week[0].getDate()} ~ {week[6].getMonth() + 1}/{week[6].getDate()}
                    </span>}
                    {isCopied || (mobile && copied) ? (
                      <>
                        <span className="admin-copy-status">
                          {mobile && copied && copied.slice(5).replace("-", "/") + " 주간표 "}복사됨
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => setCopied(null)} data-testid="button-copy-cancel">
                          <X className="h-3.5 w-3.5" />
                          취소
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCopied(weekMonday)}
                        disabled={weekEmpty}
                        data-testid={`button-copy-${weekMonday}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        이 주 복사
                      </Button>
                    )}

                    {copied && !isCopied && (
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">여기에 붙여넣기</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => pasteWeek(weekMonday, "fill")}
                          disabled={pasting === weekMonday}
                          data-testid={`button-paste-fill-${weekMonday}`}
                        >
                          <ClipboardPaste className="h-3.5 w-3.5" />
                          빈 칸만
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => pasteWeek(weekMonday, "overwrite")}
                          disabled={pasting === weekMonday}
                          data-testid={`button-paste-over-${weekMonday}`}
                        >
                          전체 덮어쓰기
                        </Button>
                      </div>
                    )}
                  </div>

                  <ScheduleWeek mobile={mobile ? { day: ymd(currentDay), showWeek, pick: goToDate } : undefined}
                    dates={week.map(ymd)} today={todayStr} month={cursor.m} shifts={data?.shifts ?? []}>
                    {selected => (
                      <div className="roster-layout">
                        {mobile && showWeek ? (
                          <RosterOverview dates={week.map(ymd)} today={todayStr} slots={SHIFT_SLOTS}
                            label={slotLabel} cells={cellMap} names={nameOf} hasNote={hasNote}
                            edit={(date, slot, trigger) => setPickedCell({ date, slot, trigger })} />
                        ) : <div className="roster-scroll table-scroll" role="region" aria-label="근무 배정표" tabIndex={0}>
                          <table className="w-full table-fixed border-collapse text-sm">
                            <thead>
                              <tr>
                                <th scope="col" className="sticky-col w-24 border-b border-r bg-muted/40 px-2 py-2 text-xs">근무</th>
                                {week.map((d, i) => {
                                  const inMonth = d.getMonth() === cursor.m;
                                  const isToday = ymd(d) === todayStr;
                                  return (
                                    <th
                                      key={ymd(d)} scope="col" data-selected={ymd(d) === selected}
                                      className={`border-b border-r px-2 py-2 text-center ${
                                        isToday ? "bg-foreground/5" : "bg-muted/40"
                                      }`}
                                    >
                                      <div
                                        className={`font-ui text-[10px] font-medium ${
                                          i >= 5 ? "text-foreground font-semibold" : "text-muted-foreground"
                                        }`}
                                      >
                                        {DOW[i]}
                                      </div>
                                      <div
                                        className={`font-display text-sm font-semibold ${
                                          inMonth ? "text-foreground" : "text-muted-foreground/40"
                                        }`}
                                      >
                                        {d.getDate()}
                                      </div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {SHIFT_SLOTS.map((slot) => (
                                <tr key={slot}>
                                  <th scope="row" className="sticky-col border-b border-r bg-muted/20 px-2 py-1 text-left font-ui text-[11px] font-medium leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                                    {slotLabel(slot)}
                                  </th>
                                  {week.map((d) => {
                                    const ds = ymd(d);
                                    const cell = cellMap.get(`${ds}|${slot}`);
                                    const isEditing = editing?.date === ds && editing?.slot === slot;
                                    const color = cell ? staffColor(cell.staffId) : null;
                                    return (
                                      <td key={ds} data-selected={ds === selected} className="border-b border-r p-0">
                                        <div className="roster-assignment">
                                        {isEditing ? (
                                          <select
                                            autoFocus
                                            aria-label={`${ds} ${slotLabel(slot)} 근무자 선택`}
                                            defaultValue={cell ? String(cell.staffId) : ""}
                                            onChange={(e) => assign(ds, slot, Number(e.target.value))}
                                            onBlur={() => setEditing(null)}
                                            className="h-9 w-full min-w-0 border-0 bg-background px-1 text-xs outline-none"
                                            data-testid={`select-shift-${ds}-${slot}`}
                                          >
                                            <option value="">— 비우기 —</option>
                                            {activeStaff.map((s) => (
                                              <option key={s.id} value={s.id}>
                                                {s.name}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          <button
                                            onClick={() => setEditing({ date: ds, slot })}
                                            className="min-h-9 w-full px-1 py-1 text-center text-xs transition-opacity hover:opacity-75 [overflow-wrap:anywhere]"
                                            aria-label={`${ds} ${slotLabel(slot)} · ${cell ? nameOf.get(cell.staffId) ?? "직원" : "미배정"}`}
                                            style={color ? { borderInlineStart: `3px solid ${color.fg}` } : undefined}
                                            data-testid={`cell-shift-${ds}-${slot}`}
                                          >
                                            {cell ? nameOf.get(cell.staffId) ?? "직원" : <span className="roster-empty">미배정</span>}
                                          </button>
                                        )}
                                        {cell && user?.adminRole === "owner" && (
                                          <button aria-label={`${ds} ${nameOf.get(cell.staffId)} 근무 메모`} className="roster-memo"
                                            onClick={() => setNoteTarget({staffId: cell.staffId, date: ds})}>
                                            {hasNote(cell) ? "메모 있음" : "+ 메모"}
                                          </button>
                                        )}
                                        </div>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>}

                        {/* 주간 근무일 집계 */}
                        {mobile && showWeek && <div className="week-key">
                          <span>칸을 눌러 배정{user?.adminRole === "owner" && " · 메모"}</span>
                          <span>– 미배정</span>
                          {user?.adminRole === "owner" && week.some(d => SHIFT_SLOTS.some(slot => {
                            const entry = cellMap.get(ymd(d) + "|" + slot);
                            return entry && hasNote(entry);
                          })) && <span>• 메모 있음</span>}
                        </div>}
                        <div className="roster-totals" style={mobile ? {
                          gridTemplateColumns: `repeat(${Math.min(6, activeStaff.length)}, minmax(0, 1fr))`,
                        } : undefined}>
                          <div className="flex border-b bg-muted/40 px-2 py-2 font-ui text-[11px] font-medium text-muted-foreground">
                            <span className="flex-1">주간 근무일</span>
                          </div>
                          {activeStaff.map((s) => {
                            const n = counts.get(s.id) ?? 0;
                            const color = staffColor(s.id);
                            return (
                              <div key={s.id} className="week-total-person flex items-center border-b px-2 py-1.5 text-xs">
                                <span
                                  className="mr-1.5 inline-block h-3 w-3 shrink-0 rounded-sm"
                                  style={{ backgroundColor: color.fg }}
                                />
                                <span className="flex-1 text-foreground">{s.name}</span>
                                <span
                                  className={`font-display tabular w-12 text-right font-semibold ${
                                    weekEmpty || s.staffRole === "owner"
                                      ? "text-muted-foreground/50"
                                      : n < WEEKLY_TARGET_DAYS
                                        ? "text-destructive"
                                        : "text-foreground"
                                  }`}
                                >
                                  {n}일
                                </span>
                              </div>
                            );
                          })}
                          {short.length > 0 && (
                            <div className="flex items-start gap-1.5 px-2 py-2 text-[11px] text-destructive">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                {short.map((s) => s.name).join(", ")} — 주 {WEEKLY_TARGET_DAYS}일 미만
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </ScheduleWeek>
                </Card>
              );
            })}
          </div>
        )}
        <Dialog open={!!pickedCell} onOpenChange={open => { if (!open) setPickedCell(null); }}>
          {pickedCell && <DialogContent className="week-dialog" onCloseAutoFocus={event => {
            event.preventDefault();
            pickedCell.trigger.focus({preventScroll:true});
          }}>
            <DialogTitle>{Number(pickedCell.date.slice(5,7))}월 {Number(pickedCell.date.slice(8))}일 · {slotLabel(pickedCell.slot)}</DialogTitle>
            <DialogDescription>근무자를 선택하면 바로 저장됩니다.</DialogDescription>
            <div className="week-options">
              {activeStaff.map(person => (
                <button type="button" key={person.id} aria-pressed={person.id === pickedShift?.staffId}
                  onClick={() => {
                    if (person.id !== pickedShift?.staffId) void assign(pickedCell.date, pickedCell.slot, person.id);
                    setPickedCell(null);
                  }}>
                  <i style={{background:staffColor(person.id).fg}}/>{person.name}
                </button>
              ))}
            </div>
            {pickedShift && <div className="week-extras">
              {user?.adminRole === "owner" && <button type="button" onClick={() => {
                setNoteTarget({date:pickedCell.date, staffId:pickedShift.staffId});
                setPickedCell(null);
              }}>{nameOf.get(pickedShift.staffId)} 메모 {hasNote(pickedShift) ? "보기" : "남기기"}</button>}
              <button type="button" onClick={() => {
                void assign(pickedCell.date, pickedCell.slot, 0);
                setPickedCell(null);
              }}>배정 해제</button>
            </div>}
          </DialogContent>}
        </Dialog>
      </div>
    </AdminLayout>
  );
}
