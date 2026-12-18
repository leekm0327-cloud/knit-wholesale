import { useState, type ReactNode } from "react";
import type { Shift } from "@shared/schema";
import "./schedule-week.css";

const weekday = ["월", "화", "수", "목", "금", "토", "일"];
type Props = {
  dates: string[];
  today: string;
  month: number;
  shifts: Shift[];
  myId?: number;
  mobile?: { day: string; showWeek: boolean; pick: (date: string) => void };
  children: (selected: string, fullWeek: boolean) => ReactNode;
};

export function ScheduleWeek({ dates, today, month, shifts, myId, mobile, children }: Props) {
  const [picked, setPicked] = useState<string>();
  const [weekView, setWeekView] = useState(true);
  const fullWeek = mobile?.showWeek ?? weekView;
  const people = new Map(dates.map(date => [date, new Set<number>()]));
  for (const shift of shifts) people.get(shift.workDate)?.add(shift.staffId);

  const days = dates.map((date, i) => {
    const ids = people.get(date)!;
    const m = Number(date.slice(5, 7));
    const day = Number(date.slice(8));
    const mine = myId != null && ids.has(myId);
    return { date, day, mine, total: ids.size, inMonth: m === month + 1,
      label: `${m}월 ${day}일 ${weekday[i]}요일` };
  });
  const selected = days.find(d => d.date === (mobile?.day ?? picked))
    ?? days.find(d => d.date === today && d.inMonth)
    ?? days.find(d => d.inMonth && d.mine)
    ?? days.find(d => d.inMonth && d.total > 0)
    ?? days.find(d => d.inMonth) ?? days[0];

  return (
    <div className="roster-container">
      <div className="roster-week" data-view={fullWeek ? "week" : "day"}>
        <div className="roster-picker">
          {(!mobile || !fullWeek) && <div className="roster-picker-head">
            <span aria-live="polite" aria-atomic="true">
              {fullWeek ? "주간 근무표" : selected.label}
              {!fullWeek && <small>{selected.mine ? "나 포함 " : ""}{selected.total}명</small>}
            </span>
            {!mobile && <button type="button" onClick={() => setWeekView(v => !v)}>
              {fullWeek ? "하루씩 보기" : "주간표 보기"}
            </button>}
          </div>}
          {!fullWeek && (
            <div className="roster-days" role="group" aria-label="근무 날짜 선택">
              {days.map((d, i) => (
                <button key={d.date} type="button" onClick={() => (mobile?.pick ?? setPicked)(d.date)}
                  aria-label={`${d.label}, ${d.total}명${d.mine ? ", 내 근무" : ""}`}
                  aria-current={d.date === today ? "date" : undefined}
                  aria-pressed={selected.date === d.date}
                  data-date={d.date} data-mine={d.mine} data-outside={!d.inMonth}>
                  <span>{weekday[i]}</span>
                  <b>{d.day}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        {children(selected.date, fullWeek)}
      </div>
    </div>
  );
}

// Keep native selection, validation and keyboard controls. Long choices wrap
// in the visible layer instead of being clipped by a single-line select.
export function ShiftChoice({ text, children }: { text?: string; children: ReactNode }) {
  return (
    <span className="roster-choice">
      {children}
      {text && <span aria-hidden="true">{text}</span>}
    </span>
  );
}
