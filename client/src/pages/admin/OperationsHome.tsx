import TodayTasks from './TodayTasks';
import { LateCustomers, TalkStats } from './WholesaleToday';
import { BeanStockList, type BeanStock } from './AdminBeanStock';
import { Plus } from 'lucide-react';
import { useState, useEffect, useRef, lazy, Suspense, useMemo } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { AdminLayout } from '@/components/AdminLayout';
import { useShiftTypes } from '@/components/ShiftTypesEditor';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '@/lib/auth';
import { site } from '@/lib/site';
import { useToast } from '@/hooks/use-toast';
import { won, fmtDate } from '@/lib/format';
import type { Order } from '@shared/schema';
import { adminOrderState, emptyOrderView, kstOrderDate, orderItems, orderShop, orderViewHref } from '@/lib/admin-order-view';
import './admin-order-ux.css';

import "./operations-review.css";
const OwnerBrief = lazy(() => import("./OwnerBrief"));
export type Operations = {today:string;team:{id:number;staffId:number;name:string;startTime:string;endTime:string;position:string}[];stock:BeanStock[];supply:{id:number;vendor:string;body:string;orderDate:string;status:import("@shared/supply-workflow").SupplyState;expectedDate:string}[]};
const statusName:Record<string,string>={needed:'발주 필요',ordered:'입고 대기',partial:'일부 입고',refund_pending:'환불 대기'};

function QueryState({query,children}:{query:{isError:boolean;isPending:boolean;refetch:()=>unknown};children:React.ReactNode}){return query.isError?<div className="erp-error" role="alert">데이터를 불러오지 못했습니다.<button onClick={()=>query.refetch()}>다시 시도</button></div>:query.isPending?<p className="erp-empty">불러오는 중…</p>:<>{children}</>;}
function Panel({title,href,children,id}:{id?:string;title:string;href?:string;children:React.ReactNode}){return <section className="erp-panel" id={id} tabIndex={id ? -1 : undefined}><div className="erp-panel-head"><h2>{title}</h2>{href&&<Link href={href}>전체 보기 →</Link>}</div>{children}</section>;}
export default function OperationsHome(){
 // 도매사이트에서는 주문과 출고만 본다. 발주, 재고, 근무는 본사 화면에 있다.
 const sales=site==='wholesale';
 const {user}=useAuth();const {toast}=useToast();const enabled=user?.role==='admin';
 const oq=useQuery<Order[]>({queryKey:['/api/admin/orders'],enabled,staleTime:0,refetchOnWindowFocus:true,refetchInterval:30000});
 const ops=useQuery<Operations>({queryKey:['/api/admin/operations'],enabled:enabled&&!sales,staleTime:0,refetchOnWindowFocus:true,refetchInterval:60000});
 const [briefOpen,setBriefOpen]=useState(false);
 const [selected,setSelected]=useState<Order|null>(null);
 const [today,setToday]=useState(()=>kstOrderDate(Date.now()));
 useEffect(()=>{const timer=window.setInterval(()=>setToday(kstOrderDate(Date.now())),30000);return()=>clearInterval(timer);},[]);
 const seen=useRef<Set<number>|null>(null);
 useEffect(()=>{if(!oq.data)return;if(seen.current){const fresh=oq.data.filter(o=>!seen.current!.has(o.id));if(fresh.length){toast({title:'신규 주문',description:`${fresh.length}건의 새 주문이 접수되었습니다.`});if(typeof Notification!=='undefined'&&Notification.permission==='granted'){try{new Notification('니트커피 · 신규 주문',{body:`${fresh.length}건의 새 주문이 접수되었습니다.`});}catch{}}}}seen.current=new Set(oq.data.map(o=>o.id));},[oq.data,toast]);
 const [supplyFilter, setSupplyFilter] = useState("all");
 const [orderFilter, setOrderFilter] = useState("all");
 const jump = (id:string) => {
   const target = document.getElementById("operations-" + id);
   target?.scrollIntoView({block:"start"});
   target?.focus({preventScroll:true});
 };
 const scrollToSupply = () => { setSupplyFilter("receipts"); jump("supply"); };
 const {orders,pending,todayCount}=useMemo(()=>{
   const orders=[...(oq.data||[])].sort((a,b)=>b.createdAt-a.createdAt);
   const pending=orders.filter(o=>o.status==='pending');
   const todayCount=orders.filter(o=>o.status!=='cancelled'&&kstOrderDate(o.createdAt)===today).length;
   return {orders,pending,todayCount};
 },[oq.data,today]);
 const data=ops.data;
 const receipts=data?.supply.filter(s=>s.status==='ordered'||s.status==='partial')||[];
 const visibleSupply = supplyFilter === "receipts" ? receipts :
   (data?.supply ?? []).filter(row => supplyFilter === "all" || row.status === supplyFilter);
 const recent = (orderFilter === "pending" ? pending : orders).slice(0,6);
 const team=data?.today===today?data.team:[];
 const {label: shiftLabel}=useShiftTypes(true, [], enabled && team.length > 0);
 const todayHref=orderViewHref({...emptyOrderView,range:"received",from:today});
 const pendingHref=orderViewHref({...emptyOrderView,status:"pending"});
 const count=(error:boolean,loading:boolean,value:number)=>error?'확인 필요':loading?'—':String(value);
 const dateLabel = new Date(today + 'T00:00:00+09:00').toLocaleDateString('ko-KR', {
   timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
 });
 return <AdminLayout><div className="flow-page erp-page admin-today">
 <div className="erp-page-heading">
   <div><h1>오늘</h1><time dateTime={today}>{dateLabel}</time></div>
   <Link href="/admin/orders/new"><Plus size={17} aria-hidden="true" /> 주문 등록</Link>
 </div>
 <div className="erp-stats">
 <a href={todayHref}><small>오늘 접수 주문</small><strong>{count(oq.isError,oq.isPending,todayCount)}</strong><em>취소 제외 · 한국 시간</em></a>
 <a href={pendingHref} data-attention={!oq.isError && pending.length > 0}><small>접수 확정 대기</small><strong>{count(oq.isError,oq.isPending,pending.length)}</strong><em>전체 기간</em></a>
 {sales ? <TalkStats /> : <><button type="button" onClick={scrollToSupply}><small>입고 대기</small><strong>{count(ops.isError,ops.isPending,receipts.length)}</strong><em>직원 발주 · 일부 입고 포함</em></button>
 <Link href="/admin/staff/schedule"><small>오늘 근무</small><strong>{count(ops.isError,ops.isPending||data?.today!==today,new Set(team.map(t=>t.staffId)).size)}</strong><em>근무표 기준 · 명</em></Link></>}
 </div>
 {!sales && enabled && user.adminRole === 'owner' && <details className="owner-brief" onToggle={e=>setBriefOpen(e.currentTarget.open)}>
   <summary>대표 현황 <span>일일 리포트 · 업무 · 생산 · 인건비</span></summary>
   {briefOpen && <Suspense fallback={<p role="status">대표 현황을 불러오는 중…</p>}>
     <OwnerBrief key={user.id} userId={user.id} today={today} data={data} failed={ops.isError}
       refresh={()=>void ops.refetch()} jump={id=>{if(id==="supply")setSupplyFilter("all");jump(id)}}/>
   </Suspense>}
 </details>}
 <nav className="ops-jump" aria-label="오늘 화면 바로가기">
   {[["tasks","할 일"],["orders","주문"],["supply","발주"],["stock","재고"],["team","근무"]].filter(([id]) => !sales || id==="tasks" || id==="orders").map(([id,label]) =>
     <button key={id} type="button" onClick={() => jump(id)}>{label}</button>)}
   <Link href="/admin/roastery-shipping/manage">출고 ↗</Link>
 </nav>
 <section aria-label="운영 작업함" className="admin-operations-inbox">
 {user&&<TodayTasks key={user.id} userId={user.id} owner={user.adminRole==='owner'} only={sales?['orders','invoices']:undefined}/>}
 <nav className="admin-operations-jumps" aria-label="출고 빠른 확인">
   <a href="#/admin/roastery-shipping/manage">출고할 주문 <span aria-hidden="true">↗</span></a>
   <a href="#/admin/roastery-shipping/partial">부분출고 <span aria-hidden="true">↗</span></a>
   <a href="#/admin/roastery-shipping/review">송장 검토 대기 <span aria-hidden="true">↗</span></a><a href="#/admin/roastery-shipping/notice">출고 알림 확인 <span aria-hidden="true">↗</span></a></nav>
 </section>
 <div className="erp-columns"><div>
 <Panel id="operations-orders" title="최근 주문" href="/admin/orders">
   <QueryState query={oq}>
     <div className="ops-filters" role="group" aria-label="최근 주문 범위">
       <button type="button" aria-pressed={orderFilter === "all"} onClick={() => setOrderFilter("all")}>전체</button>
       <button type="button" aria-pressed={orderFilter === "pending"} onClick={() => setOrderFilter("pending")}>확정 대기 {pending.length}건</button>
       <small aria-live="polite">{orderFilter === "pending" ? pending.length : orders.length}건 중 최근 {recent.length}건</small>
     </div>
     {recent.length?<div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>거래처 / 주문</th><th className="erp-optional">접수일</th><th>상태</th><th>금액</th></tr></thead><tbody>{recent.map(o=><tr key={o.id}><td><button onClick={()=>setSelected(o)}>{orderShop(o)||'거래처 정보 없음'}</button><small>{o.orderNo}</small></td><td className="erp-optional">{fmtDate(o.createdAt)}</td><td><span className={'erp-pill '+(o.status==='pending'?'warning':'')}>{adminOrderState(o)}</span></td><td>{won(o.totalAmount)}</td></tr>)}</tbody></table></div>:<p className="erp-empty">{orderFilter === "pending" ? "확정 대기 중인 주문이 없습니다." : "등록된 주문이 없습니다."}</p>}</QueryState></Panel>
 {!sales && <Panel id="operations-supply" title="직원 발주 진행 현황" href="/admin/staff/supply">
   <QueryState query={ops}>
     <div className="ops-filters" role="group" aria-label="직원 발주 상태">
       {[["all","전체"],["needed","발주 필요"],["receipts","입고 대기"],["refund_pending","환불 대기"]].map(([key,label]) =>
         <button key={key} type="button" aria-pressed={supplyFilter === key} onClick={() => setSupplyFilter(key)}>{label}</button>)}
     </div>
     {visibleSupply.length ? visibleSupply.map(row => (
       <div className="erp-task" key={row.id}>
         <div><strong>{row.vendor || "구매처 미입력"} · {row.body}</strong>
           <p>{row.orderDate} 기록{row.expectedDate ? ` · 입고 예정 ${row.expectedDate}` : ""}</p>
         </div>
         <span className="erp-pill">{statusName[row.status] || row.status}</span>
       </div>
     )) : <p className="erp-empty" role="status">{supplyFilter === "all" ? "진행 중인 발주가 없습니다." : "이 상태의 발주가 없습니다."}</p>}
   </QueryState>
 </Panel>}
 <Link className="erp-text-link" href="/admin/order-summary">도매 매출 · 거래처별 주문 요약 보기 →</Link>
 </div><aside className="erp-right">
 {sales ? <Panel title="주문할 때가 지난 거래처" href="/admin/customer-activity"><LateCustomers /></Panel> : <>
 <Panel id="operations-stock" title="원두 재고"><QueryState query={ops}><BeanStockList stock={data?.stock ?? []} /></QueryState></Panel>
 <Panel id="operations-team" title="오늘 함께 일하는 사람" href="/admin/staff/schedule">
  <QueryState query={ops}>{data?.today !== today ? <p className="erp-empty" role="status">오늘 근무표를 확인 중입니다.</p> : team.length ? team.map(t=>(
   <div className="erp-worker" key={t.id}>
    <div className="min-w-0">
     <strong>{t.name}</strong>
     <p className="[overflow-wrap:anywhere]">{t.position ? shiftLabel(t.position) : '담당 미지정'}</p>
    </div>
    <span>{t.startTime}–{t.endTime}</span>
   </div>
  )) : <p className="erp-empty">오늘 등록된 근무가 없습니다.</p>}</QueryState>
 </Panel></>}

 </aside></div></div>
 <Sheet open={!!selected} onOpenChange={open=>{if(!open)setSelected(null);}}><SheetContent className="erp-admin erp-drawer" aria-describedby={undefined}><SheetTitle>주문 상세</SheetTitle>{selected&&<><h2>{orderShop(selected)||'거래처 정보 없음'}</h2><p>{selected.orderNo}</p><div className="erp-detail-row"><span>상태</span>{adminOrderState(selected)}</div><div className="erp-detail-row"><span>희망 납품일</span>{selected.desiredDate||'미지정'}</div>{orderItems(selected).map((i,index)=><div className="erp-detail-row" key={index}><strong>{i.name} × {i.qty}</strong>{won(i.amount)}</div>)}<div className="erp-detail-row"><span>합계 · 부가세 포함</span><strong>{won(selected.totalAmount)}</strong></div>{selected.note&&<p className="erp-detail-note">{selected.note}</p>}<Link href={`/admin/orders/${selected.id}`} className="erp-detail-action">주문 관리 화면에서 열기 →</Link></>}</SheetContent></Sheet>
 </AdminLayout>;
}
