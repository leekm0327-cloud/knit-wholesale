import { dayPlus } from "./staff-alerts";

type Entry = { staffId: number; workDate: string; position: string };

/** 그 달을 덮는 월~일 주 목록. 앞뒤 달에 걸친 날도 포함한다. */
export function monthWeeks(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
  const weeks: string[][] = [];
  for (let d = dayPlus(first.toISOString().slice(0, 10), -((first.getUTCDay() + 6) % 7)); d <= last; d = dayPlus(d, 7))
    weeks.push(Array.from({ length: 7 }, (_, i) => dayPlus(d, i)));
  return weeks;
}

/**
 * 채워야 할 빈 근무. 같은 요일의 같은 조를 보통 채우는데 비어 있는 칸만 센다.
 * 그래서 늘 비워 두는 조(일요일 Close 등), 쉬는 날, 아직 짜지 않은 주는 나오지 않는다.
 */
export function emptyShifts(weeks: string[][], slots: string[], shifts: Entry[], today: string) {
  const filled = new Set(shifts.map(s => s.workDate + "|" + s.position));
  const open = new Set(shifts.map(s => s.workDate));
  const gaps: { date: string; slot: string }[] = [];
  for (let day = 0; day < 7; day++) {
    const dates = weeks.map(w => w[day]).filter(d => open.has(d));
    for (const slot of slots) {
      const empty = dates.filter(d => !filled.has(d + "|" + slot));
      if (empty.length * 2 < dates.length)
        gaps.push(...empty.filter(d => d >= today).map(date => ({ date, slot })));
    }
  }
  return gaps.sort((a, b) => a.date.localeCompare(b.date) || slots.indexOf(a.slot) - slots.indexOf(b.slot));
}

/** 주간 근무일. 하루에 여러 조를 맡아도 1일이다. */
export function weekDays(week: string[], shifts: Entry[]) {
  const days = new Map<number, Set<string>>();
  for (const s of shifts) if (week.includes(s.workDate))
    days.set(s.staffId, (days.get(s.staffId) ?? new Set()).add(s.workDate));
  return new Map(Array.from(days, ([id, set]) => [id, set.size]));
}
