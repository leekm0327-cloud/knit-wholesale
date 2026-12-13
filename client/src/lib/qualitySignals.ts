import type { EspressoLog, DessertLog } from "@shared/schema";

type Event = { id:number; date:string; group:string; value:number; unit?:string; waste?:number; created:number };
type Signal = { id:number; reasons:string[] };
const median = (nums:number[]) => {
  const sorted = [...nums].sort((a,b) => a-b);
  return (sorted[Math.floor((nums.length-1)/2)] + sorted[Math.floor(nums.length/2)]) / 2;
};
const fmt = (n:number) => n.toLocaleString("ko-KR",{maximumFractionDigits:1});
const clean = (s:string) => String(s || "").normalize("NFC").trim().toLowerCase();
export const qualityGuide = {
  espresso: "같은 원두와 머신의 직전 추출 시간 5~7건을 비교합니다. 중앙값과 3초 이상 차이가 나면 표시합니다. 시간이 비어 있거나 0인 기록은 빼고 계산합니다.",
  dessert: "같은 품목과 단위의 직전 생산 기록 5~7건을 비교합니다. 생산량이 중앙값에서 30% 이상 변하거나, 폐기량을 생산량으로 나눈 비율이 이전 합계 기준보다 10%p 이상 높으면 표시합니다. 당일 생산보다 폐기가 많으면 이월분도 확인하세요.",
};

export function shotSignals(rows: EspressoLog[]) {
  return analyze(rows.filter(r => r.timeSec > 0 && clean(r.beanName)).map(r => ({
    id:r.id, date:r.logDate, group:JSON.stringify([clean(r.beanName),clean(r.machine)]),
    value:r.timeSec, created:r.createdAt,
  })));
}
export function dessertSignals(rows: DessertLog[]) {
  return analyze(rows.filter(r => r.qty > 0 || r.discardQty > 0 || r.producedAt || r.producedByName).map(r => ({
    id:r.id, date:r.prodDate, group:JSON.stringify([r.itemId || clean(r.itemName),clean(r.unit)]),
    value:r.qty, unit:r.unit || "개", created:r.createdAt,
    waste:r.discardedAt || r.discardedByName || r.discardQty > 0 ? r.discardQty : undefined,
  })));
}

// Analyze in chronological order, independent of the order used by the table.
// Keep at most seven samples per item. Missing waste entries are not zero waste.
function analyze(rows: Event[]) {
  const groups = new Map<string,Event[]>();
  const flagged = new Map<number,Signal>();
  let compared = 0;
  const dated = rows.filter(r => typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.value));
  for (const row of dated.sort((a,b) => a.date.localeCompare(b.date) || a.created-b.created || a.id-b.id)) {
    const prev = groups.get(row.group) || [];
    const reasons:string[] = [];
    if (prev.length >= 5) {
      const usual = median(prev.map(p => p.value));
      if (!row.unit) {
        compared++;
        if (Math.abs(row.value-usual) >= 3)
          reasons.push("추출 시간 " + fmt(row.value) + "초 · 이전 중앙값 " + fmt(usual) + "초");
      } else if (usual > 0) {
        compared++;
        if (Math.abs(row.value-usual)*10 >= usual*3)
          reasons.push("생산 " + fmt(row.value) + row.unit + " · 이전 중앙값 " + fmt(usual) + row.unit);
        const complete = prev.filter(p => p.waste !== undefined && p.value > 0 && p.waste <= p.value);
        if (complete.length >= 5 && row.waste !== undefined && row.value > 0 && row.waste <= row.value) {
          const amount = complete.reduce((n,p) => n+p.value,0);
          const waste = complete.reduce((n,p) => n+(p.waste ?? 0),0);
          if (10*(row.waste*amount - waste*row.value) >= row.value*amount)
            reasons.push("폐기 비율 " + fmt(row.waste*100/row.value) + "% · 이전 " + fmt(waste*100/amount) + "%");
        }
      }
    }
    if (row.unit && row.waste !== undefined && row.waste > row.value)
      reasons.push("생산량보다 폐기량이 많습니다. 이월분을 확인해 주세요.");
    if (reasons.length) flagged.set(row.id,{id:row.id,reasons});
    prev.push(row);
    if (prev.length > 7) prev.shift();
    groups.set(row.group,prev);
  }
  return {flagged,compared};
}
