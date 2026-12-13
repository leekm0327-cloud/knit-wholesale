import StaffQueryError from "@/components/StaffQueryError";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Shift } from "@shared/schema";

type TeamSchedule = {
  shifts: Shift[];
  staff: { id: number; name: string; position: string }[];
};

export default function StaffWeekTeam({ from, today, staffId, myShifts, shiftLabel, onOpenSchedule }: {
  from: string;
  today: string;
  staffId: number;
  myShifts: Shift[];
  shiftLabel: (position: string) => string;
  onOpenSchedule: (date: string) => void;
}) {
  const [selected, setSelected] = useState(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(from + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const day = days.includes(selected) ? selected : today;
  const { data, isLoading, isError, refetch, isFetching, error } = useQuery<TeamSchedule>({
    queryKey: [`/api/staff/shifts?from=${from}&to=${days[6]}`],
    refetchInterval: 60000,
  });
  const daily = (data?.shifts ?? []).filter((s) => s.workDate === day);
  const mine = daily.some((s) => s.staffId === staffId);
  // 여러 담당을 맡은 사람도 명단에는 한 번만 표시한다.
  const people = Array.from(new Set(daily.map((s) => s.staffId))).map((id) => ({
    id,
    name: data?.staff.find((s) => s.id === id)?.name ?? "이름 미등록",
    assignments: daily.filter((s) => s.staffId === id).sort((a, b) => (a.startTime || "").localeCompare(b.startTime || "")),
  })).sort((a, b) => Number(b.id === staffId) - Number(a.id === staffId));

  return (
    <div className="team-week" data-testid="week-team">
      <div className="grid grid-cols-7 gap-0.5" aria-label="이번 주 날짜 선택">
        {days.map((d, i) => {
          const shift = myShifts.find((s) => s.workDate === d);
          const label = shift ? shiftLabel(shift.position) : "—";
          return (
            <button key={d} type="button" onClick={() => setSelected(d)}
              aria-pressed={d === day} aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 근무자 보기${shift ? ", 내 근무 " + label : ""}`}
              className="staff-week-day min-w-0 min-h-[64px] py-2 text-center">
              <span className="block text-[11px]">{["월", "화", "수", "목", "금", "토", "일"][i]}</span>
              <b className="block text-[14px]">{Number(d.slice(8))}</b>
              <span className="team-shift-name" title={shift ? label : undefined}>{label}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4" aria-live="polite">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="text-[14px] font-semibold">{day === today ? "오늘" : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`} 근무자</h2>
          {!isLoading && !isError && data && <span className="text-[12px]" style={{ color: "var(--s-muted)" }}>{mine ? `나 포함 ${people.length}명` : "내 근무 배정 없음"}</span>}
        </div>
        {isLoading ? <p className="mt-2 text-[13px]">근무표를 불러오는 중…</p> : isError ? (
          <StaffQueryError subject="근무표" error={error} loading={isFetching} retry={refetch} />
        ) : people.length === 0 ? <p className="mt-2 text-[13px]" style={{ color: "var(--s-muted)" }}>아직 배정된 근무자가 없습니다.</p> : (
          <ul className="team-rows">
            {people.map((p) => (
              <li key={p.id}>
                <span>{p.name}{p.id === staffId && <span className="personal-state"> (나)</span>}</span>
                <div>
                  {p.assignments.map((item) => (
                    <div className="team-slot" key={item.id}>
                      <span>{shiftLabel(item.position)}</span>
                      {item.startTime && item.endTime && <time>{item.startTime}–{item.endTime}</time>}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}

      </div>
      <button type="button" className="personal-text-button" onClick={() => onOpenSchedule(day)} data-testid="link-week">{Number(day.slice(5, 7))}월 {Number(day.slice(8))}일 전체 근무표 보기 ›</button>
    </div>
  );
}
