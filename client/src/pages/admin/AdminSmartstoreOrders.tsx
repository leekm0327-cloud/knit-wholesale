import { OrderActions } from "@/components/orders/OrderActions";
import { kstDay, pickedOrder, saveCsv } from "@/components/orders/order-tools";
import { OnlineHeading, OrderRange, OnlineOrders, OnlineError, localTime } from "@/components/orders/OnlineOrderView";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { API_BASE } from "@/lib/queryClient";
import {smartstoreStatusNames,type SmartstoreConnection,type SmartstoreDetail,type SmartstoreOrder,type SmartstoreRangePage} from '@shared/smartstore';
function time(v:string){return v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'—';}
function money(v:number|null){return v===null?'금액 확인 필요':new Intl.NumberFormat('ko-KR',{style:'currency',currency:'KRW'}).format(v);}
async function getJson<T>(path:string):Promise<T>{const r=await fetch(API_BASE+path,{credentials:'include',cache:'no-store'});if(!r.ok){const b=await r.json().catch(()=>null);throw new Error(b?.message||'조회에 실패했습니다.');}return r.json();}
export default function AdminSmartstoreOrders(){
 const {user}=useAuth();const isAdmin=user?.role==='admin';
 const [progress, setProgress] = useState("");
 const [number, setNumber] = useState("");
 const [formError, setFormError] = useState("");
 const [selected, setSelected] = useState(pickedOrder);
 const [filter, setFilter] = useState(() => ({ start: kstDay(-29), end: kstDay() }));
 const connection=useQuery<SmartstoreConnection>({queryKey:['/api/admin/smartstore/status'],queryFn:()=>getJson('/api/admin/smartstore/status'),enabled:isAdmin,retry:false,staleTime:0});
 // Configuration is not represented as a successful live connection. First query verifies it.
 const canQuery=!!connection.data&&connection.data.state!=='not_configured';
 const list=useQuery<{orders:SmartstoreOrder[];fetchedAt:string}>({queryKey:['smartstore-orders',filter.start,filter.end],queryFn:async({signal})=>{
  let cursor:{date:string;page:number}|null=null;const orders=new Map<string,SmartstoreOrder>();let fetchedAt='';
  for(let batch=0;batch<500;batch++){
   const params=new URLSearchParams({start:filter.start,end:filter.end,...(cursor?{date:cursor.date,page:String(cursor.page)}:{})});
   const r=await fetch(API_BASE+'/api/admin/smartstore/range?'+params,{credentials:'include',cache:'no-store',signal});const b=await r.json();if(!r.ok)throw Error(b.message||'기간 조회 실패');const part=b as SmartstoreRangePage;
   part.orders.forEach(o=>orders.set(o.id,o));fetchedAt=part.fetchedAt;cursor=part.next;
   setProgress(`${cursor?.date||filter.start}까지 확인 · ${orders.size}건 불러옴`);
   if(!cursor)return {orders:Array.from(orders.values()).sort((a,b)=>b.paidAt.localeCompare(a.paidAt)||b.id.localeCompare(a.id)),fetchedAt};
  }
  throw Error('주문이 많아 조회 한도에 도달했습니다. 기간을 줄여서 다시 조회해 주세요.');
 },enabled:isAdmin&&canQuery,retry:false,staleTime:0,gcTime:0});
 const detail=useQuery<SmartstoreDetail>({queryKey:['smartstore-detail',selected],queryFn:()=>getJson('/api/admin/smartstore/orders/'+encodeURIComponent(selected)),enabled:isAdmin&&canQuery&&!!selected,retry:false,staleTime:0,gcTime:0});
 function apply(start: string, end: string) {
   setProgress("");
   setFormError("");
   if (start === filter.start && end === filter.end) void list.refetch();
   else setFilter({ start, end });
 }
 function inQueue(o:SmartstoreOrder,key:string){if(key==='new')return o.status==='PAYED'&&o.placeStatus==='NOT_YET'&&!o.claimStatus;if(key==='ready')return o.status==='PAYED'&&o.placeStatus==='OK'&&!o.claimStatus;if(key==='shipping')return o.status==='DELIVERING';if(key==='claim')return !!o.claimStatus||['CANCELED','RETURNED','EXCHANGED'].includes(o.status);if(key==='late')return o.status==='PAYED'&&!!o.shippingDueDate&&Date.parse(o.shippingDueDate)<Date.now();return true;}
 function exportOrders(selectedOrders: SmartstoreOrder[]){saveCsv(`스마트스토어-준비목록-${filter.start}-${filter.end}.csv`,[['상품주문번호','주문번호','구매자','상품','옵션','잔여수량','상태','발송기한'],...selectedOrders.map(o=>[o.id,o.orderId,o.buyerName,o.name,o.option,o.remainingQuantity??o.quantity,smartstoreStatusNames[o.status]||o.status,o.shippingDueDate])]);}
 function find(e:React.FormEvent){e.preventDefault();if(!/^\d{8,25}$/.test(number.trim())){setFormError('8~25자리 숫자로 된 상품주문번호를 입력해 주세요.');return;}setFormError('');setSelected(number.trim());}

 return <AdminLayout><div className="erp-page online-page work-list">
   <OnlineHeading channel="Naver" title="스마트스토어 주문" busy={connection.isFetching || list.isFetching}
     refresh={() => { void connection.refetch(); if (canQuery) void list.refetch(); }} />
   {connection.isError ? <OnlineError message={connection.error.message} retry={() => void connection.refetch()} />
     : connection.isLoading ? <p role="status">연결 상태를 확인하고 있습니다.</p>
     : connection.data?.state === "not_configured" ? (
       <section className="on-setup">
         <h2>네이버 주문 조회 연결 필요</h2>
         <p>{connection.data.message}</p>
         <ol>
           <li>네이버 커머스API센터에서 내 스토어 애플리케이션을 등록합니다.</li>
           <li>고정 발신 IP와 주문 조회 권한을 설정합니다.</li>
           <li>서버에 앱 ID와 시크릿을 저장한 후 주문 조회를 확인합니다.</li>
         </ol>
       </section>
     ) : (
       <p className="on-note on-stamp" data-alert={list.isError}>
         {list.isError ? "네이버 주문 조회 실패" : list.data ? "네이버 조회 " + localTime(list.data.fetchedAt, true) : connection.data?.message}
       </p>
     )}
   {canQuery && <>
     <OrderRange basis="결제일" applied={filter} busy={list.isFetching}
       preset={days => apply(kstDay(1 - days), kstDay())} submit={apply}
       extra={<>
         <form onSubmit={find} className="on-find">
           <label>상품주문번호로 상세 찾기
             <Input inputMode="numeric" placeholder="네이버 상품주문번호" value={number}
               onChange={e => { setNumber(e.target.value); setFormError(""); }} />
           </label>
           <Button variant="outline" type="submit">상세 찾기</Button>
         </form>
         {formError && <OnlineError message={formError} />}
         <p className="on-note">결제일 기준으로 최대 90일까지 조회합니다. 미결제 주문은 제외됩니다.</p>
       </>} />
     {list.isFetching && <p className="on-note" role="status">네이버 주문을 불러오는 중입니다. {progress}</p>}
     {list.isError && <OnlineError message={list.error.message} retry={() => void list.refetch()} />}
     {list.data && <div hidden={list.isFetching || list.isError}>
       <OnlineOrders orders={list.data.orders} select={setSelected} download={exportOrders}
         queues={[
           { title: "신규 주문", short: "신규", match: o => inQueue(o, "new") },
           { title: "발송 대기", match: o => inQueue(o, "ready") },
           { title: "배송 중", match: o => inQueue(o, "shipping") },
           { title: "발송 기한 초과", short: "기한 초과", match: o => inQueue(o, "late"), alert: true },
           { title: "취소·반품·교환", short: "취소 등", match: o => inQueue(o, "claim"), alert: true },
         ]}
         searchText={o => [o.orderId, o.name, o.option, localTime(o.paidAt), o.amount, money(o.amount)].join(" ")}
         summary={o => [o.name, o.option, `${o.quantity ?? "—"}개`, money(o.amount)].filter(Boolean).join(" · ")}
         status={{ labels: smartstoreStatusNames, value: o => o.status }}
         render={o => <>
           <span className="on-meta">
             <strong data-alert={inQueue(o, "claim")} data-action={inQueue(o, "new") || inQueue(o, "ready")}>
               {inQueue(o, "new") ? "신규 주문" : inQueue(o, "ready") ? "발송 대기" : smartstoreStatusNames[o.status] || o.status || "상태 확인 필요"}
             </strong>
             <span>{localTime(o.paidAt)} · {o.buyerName || "주문자 정보 없음"}</span>
           </span>
           <span className="on-items">
             <strong>{o.name || "상품명 확인 필요"} · {o.quantity ?? "—"}개</strong>
             {o.option && <span>{o.option}</span>}
             {o.remainingQuantity !== null && o.remainingQuantity !== o.quantity &&
               <span>잔여 {o.remainingQuantity}개 · 잔여 결제액 {money(o.remainingAmount)}</span>}
             {o.status === "PAYED" && o.shippingDueDate && (
               <span data-alert={inQueue(o, "late")}>발송 기한{inQueue(o, "late") && " 초과"} · {localTime(o.shippingDueDate)}</span>
             )}
             {o.claimStatus && <span data-alert="true">취소·반품·교환 내역 확인</span>}
           </span>
           <span className="on-amount"><strong>{money(o.amount)}</strong>
             {(inQueue(o, "new") || inQueue(o, "ready")) && <span>{smartstoreStatusNames[o.status]}</span>}
           </span>
           <span className="on-id">상품주문 {o.id}</span>
         </>} />
     </div>}
   </>}
  <Dialog open={!!selected} onOpenChange={open=>{if(!open)setSelected('');}}><DialogContent className="admin-panel on-dialog"><DialogHeader className="panel-head"><DialogTitle className="break-all pr-5">상품주문 {selected}</DialogTitle><DialogDescription>네이버에 등록된 주문·배송정보입니다.</DialogDescription></DialogHeader>
   {detail.isFetching&&<p role="status">배송정보를 불러오는 중이에요.</p>}{detail.isError&&<OnlineError message={detail.error.message} retry={()=>void detail.refetch()}/>}
   {detail.data&&!detail.isError&&<div className="space-y-4 text-sm"><div className="on-detail-block"><p className="font-medium">{detail.data.order.name}</p><p>{detail.data.order.option}</p><p className="mt-2">최초 수량 {detail.data.order.quantity??'—'}개 · 최초 결제액 {money(detail.data.order.amount)}</p>{detail.data.order.remainingQuantity!==null&&<p>잔여 수량 {detail.data.order.remainingQuantity}개 · 잔여 결제액 {money(detail.data.order.remainingAmount)}</p>}<p className="mt-2">{smartstoreStatusNames[detail.data.order.status]||detail.data.order.status}</p><p className="mt-2 break-all text-xs text-muted-foreground">주문번호 {detail.data.order.orderId||'—'} · 상품주문번호 {detail.data.order.id}</p>{detail.data.order.shippingDueDate&&<p className="mt-2">발송 기한 {time(detail.data.order.shippingDueDate)}</p>}</div>
    <div><h3 className="mb-2 font-semibold">배송받는 분</h3><div className="on-delivery"><p>{detail.data.recipient.name||'수령인 정보 없음'}</p><p>{detail.data.recipient.phones.join(' / ')||'연락처 정보 없음'}</p><p className="break-words">{detail.data.recipient.zipcode&&`(${detail.data.recipient.zipcode}) `}{detail.data.recipient.address||'주소 정보 없음'}</p><p>배송 요청: {detail.data.recipient.message||'없음'}</p></div></div>
    <div><h3 className="mb-2 font-semibold">배송·송장 정보</h3><div className="on-delivery"><p>택배사 코드: {detail.data.delivery.carrier||'미등록'}</p><p className="break-all">송장번호: {detail.data.delivery.trackingNo||'미등록'}</p><p>배송 상태: {detail.data.delivery.status||'정보 없음'}</p>{detail.data.delivery.sentAt&&<p>발송 {time(detail.data.delivery.sentAt)}</p>}{detail.data.delivery.wrongTracking&&<p className="text-red-700">네이버에서 송장 오류로 표시한 주문입니다.</p>}</div></div>
    {(detail.data.hasClaims||detail.data.order.claimStatus)&&<p className="on-error">취소·반품·교환 정보가 있는 주문입니다. 상세 처리 내역과 환불 금액은 스마트스토어센터에서 확인해 주세요.</p>}
    <OrderActions key={selected} channel="smartstore" id={selected} canConfirm={detail.data.order.status==='PAYED'&&detail.data.order.placeStatus==='NOT_YET'&&!detail.data.hasClaims&&!detail.data.order.claimStatus} canDispatch={detail.data.order.status==='PAYED'&&detail.data.order.placeStatus==='OK'&&!detail.data.hasClaims&&!detail.data.order.claimStatus&&!detail.data.delivery.trackingNo} refresh={()=>{void detail.refetch();void list.refetch();}}/>
    <p className="text-xs text-muted-foreground">개인정보 제공 기간이나 가림 처리에 따라 일부 정보가 표시되지 않을 수 있어요. 조회 {time(detail.data.fetchedAt)}</p>
   </div>}
  </DialogContent></Dialog>
 </div></AdminLayout>;
}
