import { dayPlus, kstDay } from "@shared/staff-alerts";

export type Count = { createdAt: number; tracked: number; grams: number | null };

// History includes threshold edits, corrections and restocks, not just consumption.
export function beanForecast(history: Count[], current: number | null, today: string) {
  if (current === null) return { note: "현재 총재고를 먼저 입력해 주세요." };
  if (current === 0) return { note: "마지막 실측 재고가 0g입니다. 입고 여부를 확인해 주세요." };
  const ordered = [...history].sort((a,b) => b.createdAt - a.createdAt);
  const last = ordered[0];
  if (!last || !last.tracked || current !== last.grams || !Number.isFinite(last.createdAt)) {
    return { note: "최신 실측 내역과 현재 재고를 확인해 주세요." };
  }
  const asOf = kstDay(last.createdAt);
  if (asOf > today || asOf < dayPlus(today,-3)) {
    return { note: "최근 3일 안에 기록한 재고가 필요합니다. 다시 실측해 주세요." };
  }
  // Retain the last reading of each KST day, stopping at any increase even within a day.
  const points: {date:string; grams:number}[] = [];
  let prev = current;
  for (const r of ordered) {
    if (!r.tracked || r.grams === null || !Number.isFinite(r.grams) || r.grams < prev || !Number.isFinite(r.createdAt)) break;
    const date = kstDay(r.createdAt);
    if (date < dayPlus(asOf,-14)) break;
    if (points.at(-1)?.date !== date) points.push({date,grams:r.grams});
    prev = r.grams;
  }
  const first = points.at(-1);
  if (!first || points.length < 3) return {note: "서로 다른 날짜의 실측이 3회 이상 필요합니다. 재고가 늘면 그날부터 다시 계산합니다."};
  const days = (Date.parse(asOf) - Date.parse(first.date)) / 86400000;
  const rate = (first.grams - current) / days;
  if (!(rate > 0)) return {note: "실측 재고가 줄지 않아 소진일을 계산할 수 없습니다."};
  const left = Math.ceil(current / rate);
  if (left > 90) return {note: "예상 소진까지 90일을 넘어 추정 날짜를 표시하지 않습니다."};
  return { date:dayPlus(asOf,left), asOf, days, rate, samples:points.length };
}
