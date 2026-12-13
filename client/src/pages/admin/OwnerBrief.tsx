import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { dayPlus, kstStamp } from "@shared/staff-alerts";
import type { Attendance, EspressoLog, DessertLog } from "@shared/schema";
import { BakePlan, DayReport, LaborTrend, StaffReview, read, summaryQuery } from "./StoreReview";
import { won } from "@/lib/format";
import { arrival, belowMinimum, payrollBreakdown, type StockLevel } from "@/lib/storeActivity";
import type { Operations } from "./OperationsHome";

type Props = { userId:number; today:string; data?:Operations; failed:boolean; refresh:()=>void; jump:(key:string)=>void };
function StoreCosts({ today, userId }: Pick<Props, "today"|"userId">) {
  const [last, setLast] = useState(false);
  const first = today.slice(0,7) + "-01";
  const to = last ? dayPlus(first,-1) : today;
  const from = to.slice(0,7) + "-01";
  const q = useQuery(summaryQuery(userId,from,to));
  const d = q.data;
  const valid = !q.isError && d?.from === from && d.to === to && d.sector === "store"
    && Array.isArray(d.expenseByCategory) && Number.isFinite(d.storeSales);
  const labor = payrollBreakdown(valid ? d.expenseByCategory : []);
  const share = valid && d.storeSales > 0 && labor.amount !== null
    ? (labor.amount * 100 / d.storeSales).toLocaleString("ko-KR", { maximumFractionDigits:1 }) + "%" : "—";
  return <section className="owner-costs">
    <div className="owner-title"><h3>매장 매출과 인건비</h3>
      <div role="group" aria-label="매장 집계 기간">
        <button type="button" aria-pressed={!last} onClick={() => setLast(false)}>이번 달</button>
        <button type="button" aria-pressed={last} onClick={() => setLast(true)}>지난달</button>
      </div>
    </div>
    <p>{from.replaceAll("-", ".")} – {to.replaceAll("-", ".")} · 매장 부문</p>
    {q.isPending ? <p role="status">장부 확인 중…</p> : !valid ?
      <button className="review-retry" type="button" onClick={() => q.refetch()}>매장 집계 다시 조회</button> :
      <>
        <dl>
          <div><dt>매장 매출</dt><dd>{won(d.storeSales)}</dd></div>
          <div><dt>기록한 인건비</dt><dd>{labor.amount === null ? <Link href="/admin/expenses">입력 내역 확인 →</Link> : won(labor.amount)}</dd></div>
          <div><dt>매출 대비</dt><dd>{share}</dd></div>
        </dl>
        <details><summary>인건비 집계 기준</summary>
          <p>매장에 기록한 비용만 반영합니다. 공통 비용과 미지급 급여는 별도로 확인해 주세요. 지출 내역의 분류명이 다르면 집계에서 빠질 수 있습니다.</p>
          <p>포함 항목　{labor.categories.join(" · ") || "해당 항목 없음"}</p>
          <Link href="/admin/dashboard-pnl">경영 대시보드로 →</Link>
        </details>
      </>}
  </section>;
}

function DailyRecords({today, userId}:Pick<Props, "today"|"userId">) {
  const span = "?from=" + today + "&to=" + today;
  const live = {gcTime:0, staleTime:60000, refetchInterval:90000, refetchOnWindowFocus:true};
  const shots = useQuery<EspressoLog[]>({
    queryKey:["/api/admin/staff/espresso-logs","owner-today",userId,today], ...live,
    queryFn:({signal}) => read("/api/admin/staff/espresso-logs" + span,signal),
  });
  const bakery = useQuery<DessertLog[]>({
    queryKey:["/api/admin/staff/dessert-logs","owner-today",userId,today], ...live,
    queryFn:({signal}) => read("/api/admin/staff/dessert-logs" + span,signal),
  });
  const rows = Array.isArray(bakery.data) ? bakery.data.filter(r=>r.prodDate===today) : [];
  const made = rows.filter(r=>r.producedAt || r.producedByName || r.qty > 0).length;
  const discarded = rows.filter(r=>r.discardedAt || r.discardedByName || r.discardQty > 0).length;
  const shotError = shots.isError || (!shots.isPending && !Array.isArray(shots.data));
  const cakeError = bakery.isError || (!bakery.isPending && !Array.isArray(bakery.data));
  return <>
    <Link href="/admin/staff/logs" className="owner-task"><strong>직원 기록</strong>
      <span>추출 {shots.isPending ? "…" : shotError ? "조회 실패" : (shots.data ?? []).filter(r=>r.logDate===today).length+"건"}
        {bakery.isPending ? " · 생산·폐기 확인 중" : cakeError ? " · 생산·폐기 조회 실패" :
          " · 생산 " + made + "종 · 폐기 " + discarded + "종"}
      </span></Link>
    <p>생산·폐기는 오늘 일지에 남아 있는 품목 수입니다.</p>
    {(shotError || cakeError) && <button className="review-retry" type="button" onClick={()=>{
      if (shotError) void shots.refetch();
      if (cakeError) void bakery.refetch();
    }}>직원 기록 다시 조회</button>}
  </>;
}

function stockLabel(row: StockLevel) {
  return row.name + " " + ((row.minimumGrams! - row.grams!) / 1000).toLocaleString("ko-KR") + "kg 부족";
}
export default function OwnerBrief({userId,today,data,failed,refresh,jump}:Props) {
  const [view,setView]=useState("일일 리포트");
  const attendance = useQuery<{rows:Attendance[]; from:string; to:string}>({
    enabled:view==="일일 리포트" || view==="직원별 업무",
    queryKey:["/api/admin/staff/attendance", "owner-today",userId,today],
    queryFn:({signal}) => read("/api/admin/staff/attendance?from=" + today + "&to=" + today, signal),
    gcTime:0, staleTime:30000, refetchInterval:60000, refetchOnWindowFocus:true,
  });
  const list = attendance.data;
  const timed = !!data && data.today === today && !failed;
  const present = !attendance.isError && list?.from === today && list.to === today && Array.isArray(list.rows);
  const logs = present ? list.rows.filter(r => r.workDate === today && r.clockInAt) : [];
  const active = new Set(logs.filter(r => !r.clockOutAt).map(r => r.staffId));
  const ended = new Set(logs.filter(r => r.clockOutAt && !active.has(r.staffId)).map(r => r.staffId));
  const clocked = new Set(logs.map(r => r.staffId));
  const missing = new Set((timed ? data.team : []).filter(r =>
    !clocked.has(r.staffId) && kstStamp(today,r.startTime) <= Date.now()).map(r => r.staffId));
  const low = timed ? data.stock.filter(belowMinimum) : [];
  const notCounted = timed ? data.stock.filter(r => r.grams === null) : [];
  const late = timed ? data.supply.filter(r => arrival(r,today) === "late") : [];
  const needed = timed ? data.supply.filter(r => r.status === "needed") : [];
  return <>
    <div className="store-nav" role="group" aria-label="대표 현황 보기">
      {["일일 리포트","직원별 업무","생산 제안","인건비 추이"].map(label=>
        <button key={label} type="button" aria-pressed={view===label} onClick={()=>setView(label)}>{label}</button>)}
    </div>
    <div className="owner-review">
    {view==="직원별 업무" ? <StaffReview today={today} userId={userId} data={timed?data:undefined}
      attendance={present ? list.rows : undefined} waiting={attendance.isPending || (!data && !failed)}
      retry={()=>{if(!present) void attendance.refetch(); if(!timed) refresh();}}/> :
     view==="생산 제안" ? <BakePlan today={today} userId={userId}/> :
     view==="인건비 추이" ? <LaborTrend today={today} userId={userId}/> :
     <>
    <DayReport today={today} userId={userId} data={timed?data:undefined}/>
    <StoreCosts today={today} userId={userId}/>
    <section className="owner-now">
      <h3>오늘 매장 상황</h3>
      {attendance.isPending ? <p role="status">근무 기록 확인 중…</p> : !present ?
        <button className="review-retry" type="button" onClick={() => attendance.refetch()}>근무 기록 다시 조회</button> :
        <Link href="/admin/staff/attendance" className="owner-task"><strong>출퇴근</strong>
          <span>근무 중 {active.size}명 · 퇴근 {ended.size}명
            {timed && missing.size > 0 && <small>시작 시각이 지난 근무 중 출근 기록 없음 {missing.size}명</small>}</span></Link>}
      {!timed ? <button className="review-retry" onClick={refresh} type="button">발주와 재고 다시 조회</button> : <>
        <button type="button" className="owner-task" onClick={() => jump("stock")}><strong>원두</strong>
          <span>기준 미만 {low.length}종 · 미입력 {notCounted.length}종
            {!!low.length && <small>{low.slice(0,2).map(stockLabel).join(" · ")}{low.length > 2 && " 외 " + (low.length-2) + "종"}</small>}</span></button>
        <button type="button" className="owner-task" onClick={() => jump("supply")}><strong>발주</strong>
          <span>발주 필요 {needed.length}건 · 입고 지연 {late.length}건</span></button>
      </>}
      <DailyRecords today={today} userId={userId}/>
      <button type="button" className="owner-task" onClick={() => jump("tasks")}><strong>할 일</strong><span>직원 요청과 미처리 업무 ↓</span></button>
    </section>
    </>}
    </div>
  </>;
}
