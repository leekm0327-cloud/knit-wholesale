import { reviewForecast, type Trial } from "./forecastReview";
import { dayPlus, kstDay } from "@shared/staff-alerts";

type Point = {date:string; grams:number};
function rateBetween(newest:Point,oldest:Point) {
  const days=(Date.parse(newest.date)-Date.parse(oldest.date))/86400000;
  return {days,rate:(oldest.grams-newest.grams)/days};
}

function compareRates(points:Point[]) {
  const trials:Trial[]=[];
  for (let i=0;i+4<points.length;i++) {
    const training=points.slice(i+1);
    const result=rateBetween(points[i],training[0]);
    // A large gap or a stockout can conceal how much was actually needed.
    if (result.days>3 || points[i].grams===0) continue;
    trials.push({
      actual:result.rate,
      usual:rateBetween(training[0],training[training.length-1]).rate,
      recent:rateBetween(training[0],training[2]).rate,
    });
  }
  return reviewForecast(trials);
}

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
  const points: Point[] = [];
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
  const review = compareRates(points);
  const recent = rateBetween(points[0],points[2]);
  const usual = rateBetween(points[0],first);
  const adjusted = review.useRecent && recent.rate>0 && recent.rate!==usual.rate && Math.ceil(current/recent.rate)<=90;
  const {days,rate} = adjusted ? recent : usual;
  if (!(rate > 0)) return {note: "실측 재고가 줄지 않아 소진일을 계산할 수 없습니다."};
  const left = Math.ceil(current / rate);
  if (left > 90) return {note: "예상 소진까지 90일을 넘어 추정 날짜를 표시하지 않습니다."};
  return { date:dayPlus(asOf,left), asOf, days, rate, samples:adjusted ? 3 : points.length, adjusted, review };
}
