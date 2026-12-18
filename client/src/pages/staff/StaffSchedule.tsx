import { entryDay } from "@/components/StaffReview";
import { Choices } from "@/components/StaffTools";
import { RosterOverview } from "@/components/RosterOverview";
import { ScheduleWeek } from "@/components/ScheduleWeek";
import {visibleShiftTypes} from '@shared/shift-types';
import {useShiftTypes} from '@/components/ShiftTypesEditor';
import {ScheduleRequests,ScheduleLeaveNotice} from "@/components/ScheduleRequests";
import StaffQueryError from "@/components/StaffQueryError";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import { staffColor } from "@/lib/staffColors";
import { type Shift } from "@shared/schema";
import { ChevronLeft, ChevronRight } from "lucide-react";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function mondayOf(d: Date): Date {
  const x = new Date(d);
  const dow = x.getDay();
  x.setDate(x.getDate() - (dow === 0 ? 6 : dow - 1));
  x.setHours(0, 0, 0, 0);
  return x;
}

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

type ShiftResponse = { shifts: Shift[]; staff: { id: number; name: string; position: string }[] };

import { StaffCalendarCard } from "@/components/StaffCalendar";

export default function StaffSchedule() {
  const shiftConfig=useShiftTypes(false);
  const { data: me } = useStaff();
  const today = new Date(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10) + "T00:00:00");
  const [start] = useState(entryDay);
  const [day, setDay] = useState(start ?? ymd(today));
  const cursor = useMemo(() => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 }), [day]);

  const weeks = useMemo(() => weeksOfMonth(cursor.y, cursor.m), [cursor]);
  // 이번 주·다음 주만 펼치고 나머지는 접는다. 한 달 5주를 다 그리면 화면이 세로로 너무 길었다.
  const [openWeeks, setOpenWeeks] = useState<Set<string>>(new Set());
  const from = ymd(weeks[0][0]);
  const to = ymd(weeks[weeks.length - 1][6]);
  const todayStr = ymd(today);
  const isThisMonth = cursor.y === today.getFullYear() && cursor.m === today.getMonth();

  const { data, isLoading, isError, refetch } = useQuery<ShiftResponse>({
    queryKey: [`/api/staff/shifts?from=${from}&to=${to}`],
  });

  const nameOf = new Map((data?.staff ?? []).map((s) => [s.id, s.name]));
  const SHIFT_SLOTS=visibleShiftTypes(shiftConfig.types,data?.shifts??[]).map(t=>t.id);

  const cellMap = useMemo(() => {
    const m = new Map<string, Shift>();
    for (const s of data?.shifts ?? []) m.set(`${s.workDate}|${s.position}`, s);
    return m;
  }, [data]);

  const [view, setView] = useState(start ? "day" : "team");
  const dayHeading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view !== "day" || !me) return;
    const frame = requestAnimationFrame(() => {
      const heading = dayHeading.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      if (heading.getBoundingClientRect().top > window.innerHeight * 0.38 || heading.getBoundingClientRect().top < 0) {
        heading.scrollIntoView({ block: "start" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [view, me?.id]);
  const daily = (data?.shifts ?? []).filter(s => s.workDate === day)
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  const selectedDay = new Date(day + "T00:00:00");
  function moveDay(delta: number) {
    const next = new Date(selectedDay);
    next.setDate(next.getDate() + delta);
    setDay(ymd(next));
  }
  const mine = useMemo(() => {
    const month = ymd(new Date(cursor.y, cursor.m, 1)).slice(0, 7);
    return (data?.shifts ?? [])
      .filter(s => me && s.staffId === me.id && s.workDate.startsWith(month))
      .sort((a,b) => a.workDate.localeCompare(b.workDate) || a.startTime.localeCompare(b.startTime));
  }, [data, me, cursor]);
  const myDays = new Set(mine.map(s => s.workDate)).size;

  function moveMonth(delta: number) {
    const monthStart = ymd(new Date(cursor.y, cursor.m + delta, 1));
    setDay(monthStart.slice(0, 7) === todayStr.slice(0, 7) ? todayStr : monthStart);
  }

  return (
    <StaffLayout title="스케줄" subtitle="근무표">
      {/* 월 이동 — 선 없이 카드 하나로 */}
      <div className="s-card flex items-center justify-between" style={{ padding: "9px 10px" }}>
        <button
          onClick={() => moveMonth(-1)}
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ background: "var(--s-bg)" }}
          data-testid="button-prev-month"
          aria-label="이전 달"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
        </button>

        <button
          onClick={() => setDay(todayStr)}
          className="text-center"
          disabled={isThisMonth}
        >
          <div className="staff-month-title">
            {cursor.y}년 {cursor.m + 1}월
          </div>
          <div className="s-k" style={{ marginTop: 1 }}>
            {isThisMonth && !data ? "이번 달" : isThisMonth ? `내 근무 ${myDays}일` : "이번 달로"}
          </div>
        </button>

        <button
          onClick={() => moveMonth(1)}
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ background: "var(--s-bg)" }}
          data-testid="button-next-month"
          aria-label="다음 달"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>

      <Choices label="근무표 보기" value={view} change={setView} choices={[
        ["team", "전체 근무표"], ["mine", "내 근무만"], ["day", "하루 보기"],
      ]}/>
      {view === "day" && <div className="sr-day shift-target" ref={dayHeading} role="group" aria-label="근무 날짜 선택" tabIndex={-1}>
        <button type="button" aria-label="전날" onClick={() => moveDay(-1)}><ChevronLeft size={17}/></button>
        <label>
          {selectedDay.getMonth()+1}월 {selectedDay.getDate()}일 {DOW[(selectedDay.getDay()+6)%7]}요일
          <input aria-label="근무 날짜" type="date" min="2000-01-01" max="2099-12-31" value={day} onChange={e => {
            const value = e.currentTarget.value;
            if (/^20\d\d-\d\d-\d\d$/.test(value)) setDay(value);
          }}/>
        </label>
        <button type="button" aria-label="다음 날" onClick={() => moveDay(1)}><ChevronRight size={17}/></button>
      </div>}
      {isError ? <StaffQueryError retry={refetch} /> : isLoading ? (
        <div className="mt-2.5 space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-40 w-full animate-pulse"
              style={{ background: "var(--s-surface)", borderRadius: "var(--s-radius)" }}
            />
          ))}
        </div>
      ) : view === "day" ? (
        <section aria-label="하루 근무표">
          <div className="sr-line">
            <span aria-live="polite">{daily.length ? "근무 " + new Set(daily.map(s => s.staffId)).size + "명" : "배정된 근무가 없습니다."}</span>
            {day !== todayStr && <button type="button" onClick={() => setDay(todayStr)}>오늘로</button>}
          </div>
          <ul className="sr-roster">
            {daily.map(s => <li key={s.id} data-mine={s.staffId === me?.id}>
              <span>{s.startTime}–{s.endTime}</span>
              <span>{nameOf.get(s.staffId) || "이름 미등록"}{s.staffId === me?.id && <b>(나)</b>}</span>
              <span>{shiftConfig.label(s.position)}</span>
            </li>)}
          </ul>
        </section>
      ) : view === "mine" ? (
        mine.length ? <ul className="shift-list" aria-label="내 근무 일정">
          {mine.map(shift => {
            const d = new Date(shift.workDate + "T00:00:00");
            const current = shift.workDate === todayStr;
            return <li key={shift.id} aria-current={current ? "date" : undefined}>
              <time dateTime={shift.workDate}>{d.getMonth()+1}.{d.getDate()} {DOW[(d.getDay()+6)%7]}{current && " · 오늘"}</time>
              <button className="sr-shift" type="button" onClick={() => { setDay(shift.workDate); setView("day"); }}>
                {shiftConfig.label(shift.position)}　{shift.startTime}–{shift.endTime} ›
              </button>
            </li>;
          })}
        </ul> : <p className="s-empty" role="status">이 달에 배정된 근무가 없습니다.</p>
      ) : (
        weeks.map((week) => {
          const myCount = week.filter((d) =>
            SHIFT_SLOTS.some((slot) => cellMap.get(`${ymd(d)}|${slot}`)?.staffId === me?.id),
          ).length;
          const hasToday = week.some((d) => ymd(d) === todayStr);
          const weekKey = ymd(week[0]);
          const weekEnd = ymd(week[6]);
          // 기본 펼침: 이번 주, 다음 주. 지난 주와 그 뒤는 접어두고 탭하면 연다.
          const nextWeekStart = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + (7 - ((today.getDay() + 6) % 7))));
          const defaultOpen = hasToday || weekKey === nextWeekStart;
          const isOpen = openWeeks.has(weekKey) ? !defaultOpen : defaultOpen;
          const isPast = weekEnd < todayStr;
          const slots = SHIFT_SLOTS.filter(slot => week.some(d => cellMap.has(`${ymd(d)}|${slot}`)));
          const toggle = () =>
            setOpenWeeks((prev) => {
              const n = new Set(prev);
              if (n.has(weekKey)) n.delete(weekKey); else n.add(weekKey);
              return n;
            });

          return (
            <div key={weekKey}>
              <button
                type="button"
                onClick={toggle}
                aria-expanded={isOpen}
                className="roster-toggle s-sect flex w-full items-baseline justify-between text-left"
                style={{ margin: "16px 4px 8px", width: "calc(100% - 8px)" }}
                data-testid={`toggle-week-${weekKey}`}
              >
                <span className="text-[13px] font-medium" style={{ color: isPast ? "var(--s-faint)" : "var(--s-muted)" }}>
                  {week[0].getMonth() + 1}.{week[0].getDate()} – {week[6].getMonth() + 1}.{week[6].getDate()}
                  {hasToday && (
                    <span style={{ color: "var(--s-accent)", fontWeight: 600 }}> · 이번 주</span>
                  )}
                  {weekKey === nextWeekStart && <span style={{ color: "var(--s-muted)" }}> · 다음 주</span>}
                </span>
                <span className="flex items-center gap-1.5 text-[12px] font-semibold" style={isPast ? { color: "var(--s-faint)" } : undefined}>
                  내 근무 {myCount}일
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} style={{ transform: isOpen ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
                </span>
              </button>

              {isOpen && (
                <ScheduleWeek dates={week.map(ymd)} today={todayStr} month={cursor.m}
                  shifts={data?.shifts ?? []} myId={me?.id}>
                  {(selected, fullWeek) => fullWeek ? (
                    <RosterOverview dates={week.map(ymd)} today={todayStr} slots={slots} label={shiftConfig.label}
                      cells={cellMap} names={nameOf} myId={me?.id} />
                  ) : (
                    <div className="roster-scroll table-scroll" role="region" aria-label="주간 근무자" tabIndex={0}>
                      <table className="roster-staff">
                        <thead>
                          <tr>
                            <th className="sticky-col" scope="col">근무</th>
                            {week.map((d, i) => (
                              <th key={ymd(d)} scope="col" data-selected={ymd(d) === selected}
                                aria-current={ymd(d) === todayStr ? "date" : undefined}>
                                {DOW[i]} {d.getDate()}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {slots.map(slot => (
                            <tr key={slot} data-empty={!cellMap.has(`${selected}|${slot}`)}>
                              <th className="sticky-col" scope="row">{shiftConfig.label(slot)}</th>
                              {week.map(d => {
                                const date = ymd(d);
                                const cell = cellMap.get(`${date}|${slot}`);
                                const mine = !!cell && cell.staffId === me?.id;
                                return (
                                  <td key={date} data-selected={date === selected} data-mine={mine}>
                                    {cell ? (
                                      <span style={{ borderInlineStartColor: mine ? "var(--s-accent)" : staffColor(cell.staffId).fg }}>
                                        {nameOf.get(cell.staffId)?.trim() || "이름 미등록"}
                                        {mine && <small> (나)</small>}
                                      </span>
                                    ) : "—"}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {!slots.length ? <p className="roster-none">이번 주에 배정된 근무가 없습니다.</p>
                        : !slots.some(slot => cellMap.has(`${selected}|${slot}`)) &&
                          <p className="roster-none roster-day-only">이날은 배정된 근무가 없습니다.</p>}
                    </div>
                  )}
                </ScheduleWeek>
              )}
            </div>
          );
        })
      )}

      {view === "team" && <p className="roster-legend">테두리와 ‘나’ 표시가 있는 칸이 내 근무입니다.</p>}

      <ScheduleRequests shifts={data?.shifts ?? []} staff={data?.staff ?? []} />
      <ScheduleLeaveNotice from={from} to={to} staff={data?.staff ?? []} />

      {/* 앞으로 2주 일정(단체 주문·행사·준비 작업) — 홈에 있던 것을 여기로 옮겼다. 홈은 오늘 것만 보여준다 */}
      <StaffCalendarCard shiftLabel={shiftConfig.label} />

    </StaffLayout>
  );
}
