import { useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { dayPlus } from "@shared/staff-alerts";
import type { Attendance, DashboardSummary, DessertLog, HandoverRow, PrepTask } from "@shared/schema";
import { API_BASE } from "@/lib/queryClient";
import { won } from "@/lib/format";
import { arrival, belowMinimum, payrollBreakdown } from "@/lib/storeActivity";
import { laborRatio, pastMonths, productionPlan, staffProgress } from "@/lib/storeReview";
import type { Operations } from "./OperationsHome";
import "./store-review.css";

type Context = {today:string; userId:number};
type Work = Context & {data?:Operations; attendance?:Attendance[]; waiting:boolean; retry:()=>void};
export async function read(url:string, signal:AbortSignal) {
  const res = await fetch(API_BASE+url,{credentials:"include",signal});
  if (!res.ok) throw new Error("매장 현황을 불러오지 못했습니다.");
  return res.json();
}

export function summaryQuery(userId:number,from:string,to:string) {
  return {
    queryKey:["/api/admin/dashboard/summary","owner-store",userId,from,to],
    queryFn:async ({signal}:{signal:AbortSignal}):Promise<DashboardSummary>=>{
      const d = await read("/api/admin/dashboard/summary?from="+from+"&to="+to+"&sector=store&granularity=day",signal);
      if (d?.from!==from || d.to!==to || d.sector!=="store" || !Number.isFinite(d.storeSales)
        || !Array.isArray(d.expenseByCategory) || !d.expenseByCategory.every((r:{category:string})=>typeof r?.category==="string")) {
        throw new Error("매장 집계 범위를 확인해 주세요.");
      }
      return d;
    },
    gcTime:0, staleTime:60000, refetchOnWindowFocus:true,
  };
}

function useDailyRows<T extends {workDate:string}>(userId:number,today:string,kind:"handover"|"prep-tasks") {
  const url = "/api/admin/staff/"+kind;
  return useQuery<T[]>({
    queryKey:[url,"owner-daily",userId,today],
    queryFn:async ({signal})=>{
      const d = await read(url+"?from="+today+"&to="+today,signal);
      if (d?.from!==today || d.to!==today || !Array.isArray(d.rows)
        || !d.rows.every((r:HandoverRow)=>r?.workDate===today && (kind!=="handover" || Array.isArray(r.readers)))) {
        throw new Error("오늘 기록을 확인해 주세요.");
      }
      return d.rows;
    },
    gcTime:0, staleTime:30000, refetchOnWindowFocus:true, refetchInterval:90000,
  });
}

function Retry({label,run}:{label:string;run:()=>void}) {
  return <button type="button" className="review-retry" onClick={run}>{label} 다시 조회</button>;
}

export function DayReport({today,userId,data}:{data?:Operations}&Context) {
  const sales = useQuery({...summaryQuery(userId,today,today),refetchInterval:120000});
  const prep = useDailyRows<PrepTask>(userId,today,"prep-tasks");
  const left = prep.data?.filter(t=>!t.done) ?? [];
  const late = data?.supply.filter(s=>arrival(s,today)==="late") ?? [];
  const low = data?.stock.filter(belowMinimum) ?? [];
  return <section className="store-day">
    <div className="store-head"><h3>일일 운영 리포트</h3><time dateTime={today}>{today.replaceAll("-",".")} · 매장</time></div>
    <div className="store-snapshot">
      <div><span>오늘 기록된 매출</span>
      {sales.isPending ? "확인 중" : sales.isError ? <Retry label="매출" run={sales.refetch}/> :
        <Link href="/admin/store-sales">{sales.data.storeSales===0 ? "0원 · 입력 확인" : won(sales.data.storeSales)}</Link>}
      </div>
      <div><span>준비 작업</span>
        {prep.isPending ? "확인 중" : prep.isError ? <Retry label="준비 작업" run={prep.refetch}/> :
        <Link href="/admin/staff/handover" state={{reviewTask:"prep"}}>{!prep.data.length ? "등록 없음" : (prep.data.length-left.length)+" / "+prep.data.length+" 완료"}</Link>}
      </div>
    </div>
    {!!left.length && !prep.isError && <p>남은 준비　{left.slice(0,2).map(t=>t.title).join(" · ")}{left.length>2 && " 외 "+(left.length-2)+"건"}</p>}
    {data && (late.length>0 || low.length>0) && <p className="store-warn">
      {[late.length ? "입고 지연 "+late.length+"건" : "",low.length ? "재고 기준 미만 "+low.length+"종" : ""].filter(Boolean).join(" · ")}
    </p>}
    <p>오늘 매출은 장부에 반영된 금액입니다. 마감 전에는 실제 매출과 차이가 있을 수 있습니다.</p>
  </section>;
}

export function StaffReview({userId,today,data,attendance,waiting,retry}:Work) {
  const notes=useDailyRows<HandoverRow>(userId,today,"handover");
  const prep=useDailyRows<PrepTask>(userId,today,"prep-tasks");
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const id=setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(id);
  },[]);
  if (waiting || notes.isPending || prep.isPending) return <p role="status">오늘 근무와 업무를 확인하고 있습니다.</p>;
  if (!data || !attendance || notes.isError || prep.isError) return <Retry label="직원별 업무" run={()=>{
    if (!data || !attendance) retry();
    if (notes.isError) void notes.refetch();
    if (prep.isError) void prep.refetch();
  }}/>;
  const people=staffProgress(today,now,data.team,attendance,notes.data,prep.data);
  const todo=prep.data.filter(t=>t.done!==1);
  const review=people.filter(p=>p.total>p.done);
  return <section className="store-detail">
    <div className="store-head"><h3>개인 업무 완료율</h3><span>{today.slice(5).replace("-","/")} · {review.length}명 확인 필요</span></div>
    <p>오늘 근무자별 출근과 인수인계 확인을 셉니다. 퇴근은 실제 퇴근하거나 예정 종료 시각이 지난 뒤 포함합니다.</p>
    {!people.length && <p>오늘 근무표에 등록한 직원이 없습니다.</p>}
    {people.map(p=><div className="store-line" key={p.id}>
      <div className="store-head"><strong>{p.name}</strong>
        {p.percent===null ? <span>근무 예정</span> :
        <span>{p.done} / {p.total}　<b>{p.percent}%</b></span>}
      </div>
      {p.percent!==null && <progress aria-label={p.name+" 완료율"} value={p.done} max={p.total}/>}
      {(p.missing.length>0 || p.pending.length>0) && <div className="store-warn">
        {p.missing.length>0 && <Link href="/admin/staff/attendance">{p.missing.join("·")} 기록 확인</Link>}
        {!!p.pending.length && <Link href="/admin/staff/handover" state={{reviewTask:"notes"}}>인수인계 미확인 {p.pending.length}건{p.pending.some(n=>n.important===1) && " · 중요 포함"}</Link>}
      </div>}
      {p.pending.length>0 && <details><summary>미확인 내용 보기</summary>
        {p.pending.map(n=><p key={n.id}>{n.important===1 && <strong>중요　</strong>}{n.body}</p>)}
      </details>}
      {p.prepared>0 && <p>공용 준비 작업 {p.prepared}건 완료</p>}
    </div>)}
    <p>본인이 쓴 글과 근무 종료 후 올라온 글은 제외합니다. 공용 준비·추출·생산·폐기 기록은 개인 완료율에 넣지 않습니다.</p>
    <div className="store-head store-line"><h3>공용 준비 작업</h3><Link href="/admin/staff/handover" state={{reviewTask:"prep"}}>준비 작업 열기 →</Link></div>
    {!prep.data.length ? <p>등록한 작업이 없습니다.</p> : !todo.length ? <p>모두 완료했습니다.</p> :
      <ul>{todo.map(t=><li key={t.id}>{t.title}</li>)}</ul>}
  </section>;
}

function percent(value:number) {
  return value.toLocaleString("ko-KR",{maximumFractionDigits:2})+"%";
}

export function LaborTrend({userId,today}:Context) {
  const months=pastMonths(today);
  const results=useQueries({queries:months.map(m=>summaryQuery(userId,m.from,m.to))});
  const totals=results.map(q=>{
    if (q.isError || !q.data) return null;
    const sales=q.data.storeSales;
    const labor=payrollBreakdown(q.data.expenseByCategory).amount;
    return {sales,labor,share:laborRatio(sales,labor)};
  });
  const last=totals[2]?.share, previous=totals[1]?.share;
  const change=last!=null && previous!=null ? (Math.round(last*100)-Math.round(previous*100))/100 : null;
  const max=Math.max(100,...totals.map(t=>t?.share??0));
  return <section className="store-detail">
    <div className="store-head"><h3>매출 대비 인건비</h3><span>지난 3개월 · 매장</span></div>
    {change!==null && <strong className="store-lead">
      {change===0 ? "지난달과 전월의 표시 비율이 같습니다" :
      "지난달은 전월보다 "+Math.abs(change).toLocaleString("ko-KR")+"%p "+(change>0?"높습니다":"낮습니다")}
    </strong>}
    <p>아직 끝나지 않은 이번 달은 제외합니다. 인건비를 늦게 기록하면 비율이 달라질 수 있습니다.</p>
    {months.map(({from},i)=>{
      const t=totals[i];
      const label=from.slice(0,7).replace("-",".");
      return <div key={from} className="store-line">
        <div className="store-head"><strong>{label}</strong>
          {results[i].isPending ? <span>조회 중</span> : !t ? <Retry label={label} run={results[i].refetch}/> :
          <b>{t.share!==null ? percent(t.share) : t.labor===null ? "인건비 미확인" : "매출 확인 필요"}</b>}
        </div>
        {t && <>
          {t.share!==null && t.share>=0 && <div className="store-bar" aria-hidden="true"><i style={{width:t.share/max*100+"%"}}/></div>}
          <p>매출 {won(t.sales)}　·　인건비 {t.labor===null ? "미확인" : won(t.labor)}</p>
        </>}
      </div>;
    })}
    <p>매장 장부에서 급여, 4대보험, 퇴직급여 등 인건비 항목만 합산합니다. 공통 비용과 장부에 없는 미지급액은 빠집니다.</p>
    <Link href="/admin/expenses">지출 내역 확인 →</Link>
  </section>;
}

export function BakePlan({userId,today}:Context) {
  const [next,setNext]=useState(true);
  const target=next ? dayPlus(today,1) : today;
  const q=useQuery<DessertLog[]>({
    queryKey:["/api/admin/staff/dessert-logs","owner-plan",userId,today],
    queryFn:async ({signal})=>{
      const d=await read("/api/admin/staff/dessert-logs?from="+dayPlus(today,-112)+"&to="+dayPlus(today,-1),signal);
      if (!Array.isArray(d) || !d.every(r=>typeof r?.itemName==="string" && typeof r?.unit==="string")) throw new Error("생산 일지 오류");
      return d;
    },
    staleTime:300000,gcTime:0,refetchOnWindowFocus:true,
  });
  const rows=productionPlan(q.data??[],today,target);
  const weekday="일월화수목금토"[new Date(target).getUTCDay()];
  return <section className="store-detail">
    <div className="store-head"><h3>{target.slice(5).replace("-","/")} ({weekday}) 생산 제안</h3>
      <div className="store-switch" role="group" aria-label="생산 대상일">
        <button type="button" aria-pressed={!next} onClick={()=>setNext(false)}>오늘</button>
        <button type="button" aria-pressed={next} onClick={()=>setNext(true)}>내일</button>
      </div>
    </div>
    <p>최근 8주 중 같은 요일의 생산량에서 폐기량을 뺀 값의 중앙값입니다. 과거 오차가 줄어든 품목은 최근 기록으로 보정합니다.</p>
    {q.isPending ? <p role="status">생산 일지를 확인하고 있습니다.</p> :
     q.isError ? <Retry label="생산 일지" run={q.refetch}/> :
     !rows.length ? <p>최근 8주에 생산 일지가 없습니다.</p> :
     rows.map(r=><div key={r.key} className="store-line">
       <div className="store-head"><strong>{r.name}</strong><b>{r.quantity===null ? "기록 부족" : r.quantity.toLocaleString("ko-KR")+r.unit}</b></div>
       <p>{weekday}요일 {r.count}일 기록
         {r.quantity!==null ? " · 폐기 제외 "+(r.low===r.high ? r.low : r.low+"~"+r.high)+r.unit : " · 최소 3일 필요"}</p>
       {r.quantity!==null && <details>
         <summary>{r.adjusted ? "최근 3일치로 보정 · 근거 보기" : "계산 근거 보기"}</summary>
         <p>지난 16주 일지에서 같은 요일만 골라 각 날짜보다 앞서 기록된 수량으로 그날의 폐기 제외 수량을 예측했습니다.</p>
         {r.review.usualError===null ? <p>비교 가능한 날이 {r.review.count}일입니다. 4일부터 보정 여부를 판단합니다.</p> :
           <p>과거 {r.review.count}일의 평균 오차　8주 기준 {r.review.usualError.toFixed(1)}{r.unit} · 최근 3일치 {r.review.recentError.toFixed(1)}{r.unit}</p>}
         <p>같은 요일 최근 3일치가 비교한 날의 60% 이상에서 더 정확하고 평균 오차가 15% 이상 줄면 최근 3일치의 중앙값을 사용합니다.</p>
       </details>}
     </div>)}
    <p>생산과 폐기를 모두 기록한 날만 사용합니다. 조기 품절과 이월 재고, 예약 주문은 직접 확인해 주세요.</p>
    <Link href="/admin/staff/logs?tab=dessert">생산·폐기 일지 열기 →</Link>
  </section>;
}
