import { staffColor } from "@/lib/staffColors";
import type { Shift } from "@shared/schema";
import "./roster-overview.css";

const days = ["월", "화", "수", "목", "금", "토", "일"];

type Props = {
  dates: string[];
  today: string;
  slots: string[];
  label: (slot: string) => string;
  cells: Map<string, Shift>;
  names: Map<number, string>;
  myId?: number;
  hasNote?: (entry: Shift) => boolean;
  edit?: (date: string, slot: string, trigger: HTMLButtonElement) => void;
};

export function RosterOverview({ dates, today, slots, label, cells, names, myId, hasNote, edit }: Props) {
  const columns = dates.map((date, i) => {
    const people = new Set<number>();
    for (const slot of slots) {
      const shift = cells.get(date + "|" + slot);
      if (shift) people.add(shift.staffId);
    }
    const day = Number(date.slice(-2));
    const month = Number(date.slice(5, 7));
    return {date, day, count: people.size, title: `${month}월 ${day}일 ${days[i]}요일`};
  });
  if (!slots.length) return <p className="roster-none">이번 주에 배정된 근무가 없습니다.</p>;
  return (
    <table className="week-matrix" aria-label={edit ? "주간 근무 배정표" : "주간 근무자"}>
      <thead>
        <tr>
          <th scope="col">근무</th>
          {columns.map(({ date, day, title }, i) => (
            <th scope="col" key={date} aria-label={title} aria-current={date === today ? "date" : undefined}>
              <span>{days[i]}</span><b>{day}</b>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {slots.map(slot => (
          <tr key={slot}>
            <th scope="row">{label(slot)}</th>
            {columns.map(({ date, title }) => {
              const shift = cells.get(date + "|" + slot);
              const mine = shift && shift.staffId === myId;
              const note = shift && hasNote?.(shift);
              const color = shift && staffColor(shift.staffId);
              const name = shift ? names.get(shift.staffId)?.trim() || "직원" : "미배정";
              const content = shift ? (
                <span className="week-person" data-note={note} data-self={mine}
                  style={color ? { backgroundColor: color.bg, color: color.fg } : undefined}>
                  {name}{mine && <small>나</small>}
                </span>
              ) : <span className="week-blank"><span aria-hidden="true">–</span><span className="sr-only">미배정</span></span>;
              return (
                <td key={date} data-today={date === today}>
                  {edit ? <button type="button" data-testid={`cell-shift-${date}-${slot}`}
                    aria-label={`${title} ${label(slot)} · ${name}${note ? ", 메모 있음" : ""}`}
                    aria-haspopup="dialog" onClick={e => edit(date, slot, e.currentTarget)}>
                    {content}
                  </button> : content}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">인원</th>
          {columns.map(({ date, count }) => (
            <td key={date} data-today={date === today}>{count}<span>명</span></td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}
