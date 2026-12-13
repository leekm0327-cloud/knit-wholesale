import type { Attendance, DessertLog, HandoverRow, PrepTask } from "@shared/schema";
import { dayPlus, kstStamp } from "@shared/staff-alerts";

type Shift = {staffId:number; name:string; startTime:string; endTime:string};
type Note = Pick<HandoverRow, "id"|"staffId"|"createdAt"|"workDate"|"important"|"readers"|"body">;
type Clock = Pick<Attendance,"staffId"|"workDate"|"clockInAt"|"clockOutAt">;
type Prep = Pick<PrepTask,"workDate"|"done"|"doneByStaffId">;

// Attendance is one record per person per day, even for split shifts.
export function staffProgress(today:string, now:number, shifts:Shift[], clocks:Clock[], notes:Note[], prep:Prep[]) {
  const people = new Map<number, {name:string; start:number; end:number}>();
  for (const s of shifts) {
    const p = people.get(s.staffId);
    people.set(s.staffId,{
      name:s.name,
      start:Math.min(p?.start ?? Infinity,kstStamp(today,s.startTime)),
      end:Math.max(p?.end ?? -Infinity,kstStamp(today,s.endTime)),
    });
  }
  return Array.from(people, ([id, p]) => {
    const clock = clocks.find(r => r.workDate === today && r.staffId === id);
    const started = !!clock?.clockInAt || p.start <= now;
    const ended = !!clock?.clockOutAt || p.end <= now;
    const cutoff = Math.min(now,clock?.clockOutAt || p.end);
    const assigned = started ? notes.filter(n => n.workDate === today && n.staffId !== id && n.createdAt <= cutoff) : [];
    const pending = assigned.filter(n=>!n.readers.some(r=>r.staffId===id));
    const missing = [];
    if (started && !clock?.clockInAt) missing.push("출근");
    if (started && ended && !clock?.clockOutAt) missing.push("퇴근");
    const total = started ? 1 + Number(ended) + assigned.length : 0;
    const done = total - missing.length - pending.length;
    const prepared = prep.filter(t=>t.workDate===today && t.done===1 && t.doneByStaffId===id).length;
    return {id,name:p.name,done,total,pending,missing,prepared,ended,
      percent:total ? Math.floor(done*100/total) : null};
  });
}

export function pastMonths(today:string) {
  let start = today.slice(0,7)+"-01";
  return Array.from({length:3},()=>{
    const to = dayPlus(start,-1);
    start = to.slice(0,7)+"-01";
    return {from:start,to};
  }).reverse();
}

export function laborRatio(sales:number, amount:number|null) {
  return sales>0 && amount!==null && Number.isFinite(sales) && Number.isFinite(amount) ? 100*amount/sales : null;
}

type Batch = Pick<DessertLog, "itemId"|"itemName"|"unit"|"prodDate"|"producedAt"|"discardedAt"|"producedByName"|"discardedByName"|"qty"|"discardQty">;

export function productionPlan(rows:Batch[], today:string, target:string) {
  const groups = new Map<string,{name:string; unit:string; days:Map<string,number|null>}>();
  const first = dayPlus(today,-56);
  const dates = new Set(Array.from({length:8},(_,i)=>dayPlus(target,-7*(i+1))));
  for (const r of rows) {
    if (r.prodDate>=today || r.prodDate<first || !r.itemName.trim() || !r.unit.trim()) continue;
    const key = JSON.stringify([r.itemId,r.itemName.trim(),r.unit.trim()]);
    const group = groups.get(key) ?? {name:r.itemName,unit:r.unit,days:new Map<string,number|null>()};
    groups.set(key,group);
    if (!dates.has(r.prodDate)) continue;
    const paired = (r.producedAt || r.producedByName) && (r.discardedAt || r.discardedByName);
    const valid = paired && Number.isInteger(r.qty) && r.qty>0 && Number.isInteger(r.discardQty)
      && r.discardQty>=0 && r.discardQty<=r.qty && !group.days.has(r.prodDate);
    group.days.set(r.prodDate,valid ? r.qty-r.discardQty : null);
  }
  return Array.from(groups,([key,g])=>{
    const values = [...g.days.values()].filter((x):x is number=>x!==null).sort((a,b)=>a-b);
    const n=values.length;
    const quantity=n>=3 ? Math.round((values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2) : null;
    return {key,name:g.name,unit:g.unit,quantity,count:n,low:values[0],high:values[n-1]};
  }).sort((a,b)=>Number(a.quantity===null)-Number(b.quantity===null)||a.name.localeCompare(b.name,"ko"));
}
