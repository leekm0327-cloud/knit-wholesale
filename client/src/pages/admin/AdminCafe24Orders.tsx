import { Package, Truck } from "lucide-react";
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
import { apiRequest, API_BASE } from "@/lib/queryClient";
import {cafe24StatusNames,type Cafe24Connection,type Cafe24Order,type Cafe24OrderPage,type Cafe24OrderDetail} from '@shared/cafe24';
function money(o:Cafe24Order){if(o.amount===null)return '금액 확인 필요';try{return new Intl.NumberFormat('ko-KR',{style:'currency',currency:o.currency}).format(Number(o.amount));}catch{return `${o.amount} ${o.currency}`;}}
function payment(v:string){return v==='T'?'결제 완료':v==='F'?'미결제':v==='M'?'부분 결제':'확인 필요';}
function datetime(v:string){const date=new Date(v);return Number.isFinite(date.getTime())?date.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):v||'—';}
function err(e:unknown){return e instanceof Error?e.message.replace(/^\d+:\s*/, ''):'조회에 실패했습니다.';}
async function getJson<T>(url:string):Promise<T>{const res=await fetch(API_BASE+url,{credentials:'include',cache:'no-store'});if(!res.ok){let message='조회에 실패했습니다.';try{message=(await res.json()).message||message;}catch{}throw new Error(message);}return res.json();}
export default function AdminCafe24Orders(){
 const {user}=useAuth();const isAdmin=user?.role==='admin',isOwner=(user as any)?.adminRole==='owner';
 const [orderId, setOrderId] = useState("");
 const [status, setStatus] = useState("");
 const [filter, setFilter] = useState(() => ({ start: kstDay(-29), end: kstDay(), orderId: "", status: "" }));
 const [progress, setProgress] = useState("");
 const [selected,setSelected]=useState(pickedOrder),[connecting,setConnecting]=useState(false),[connectError,setConnectError]=useState(()=>{const error=new URLSearchParams(window.location.search).get('cafe24_connection_error');return error==='invalid_scope'?'카페24가 추가 권한을 아직 허용하지 않았습니다. 개발자센터의 주문 읽기+쓰기 설정을 확인한 뒤 다시 연결해 주세요.':error?'카페24 추가 권한 연결이 완료되지 않았습니다. 기존 조회 연결은 유지됩니다.':'';});
 const connection=useQuery<Cafe24Connection>({queryKey:['/api/admin/cafe24/status'],queryFn:()=>getJson('/api/admin/cafe24/status'),enabled:isAdmin,staleTime:0,retry:false});
 const list=useQuery<Cafe24OrderPage>({queryKey:['cafe24-orders',filter.start,filter.end,filter.orderId,filter.status],queryFn:async({signal})=>{
  const orders=new Map<string,Cafe24Order>();let fetchedAt='';
  for(let page=1;page<=300;page++){
   const params=new URLSearchParams({start:filter.start,end:filter.end,page:String(page),...(filter.orderId?{orderId:filter.orderId}:{}),...(filter.status?{status:filter.status}:{})});
   const r=await fetch(API_BASE+'/api/admin/cafe24/orders?'+params,{credentials:'include',cache:'no-store',signal});const b=await r.json();if(!r.ok)throw Error(b.message||'기간 조회 실패');const part=b as Cafe24OrderPage;
   part.orders.forEach(o=>orders.set(o.id,o));fetchedAt=part.fetchedAt;setProgress(`${orders.size}건 불러옴`);
   if(!part.hasMore)return {orders:Array.from(orders.values()).sort((a,b)=>b.orderedAt.localeCompare(a.orderedAt)),page:1,pageSize:50,hasMore:false,fetchedAt};
  }
  throw Error('주문이 많아 조회 한도에 도달했습니다. 기간을 줄여 주세요.');
 },enabled:isAdmin&&connection.data?.state==='connected',staleTime:0,gcTime:0,retry:false});
 const detail=useQuery<Cafe24OrderDetail>({queryKey:['cafe24-order-detail',selected],queryFn:()=>getJson('/api/admin/cafe24/orders/'+encodeURIComponent(selected)),enabled:isAdmin&&!!selected&&connection.data?.state==='connected',staleTime:0,gcTime:0,retry:false});
 async function connect(write=false){setConnecting(true);setConnectError('');try{const res=await apiRequest('POST','/api/admin/cafe24/connect',{write});const {url}=await res.json();window.location.assign(url);}catch(e){setConnectError(err(e));setConnecting(false);}}
 function apply(start: string, end: string, id: string, state: string) {
   if (id && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) return "주문번호를 확인해 주세요.";
   setProgress("");
   if (start === filter.start && end === filter.end && id === filter.orderId && state === filter.status) {
     void list.refetch();
   } else setFilter({ start, end, orderId: id, status: state });
 }
 function clearConditions(start: string, end: string) {
   setOrderId("");
   setStatus("");
   apply(start, end, "", "");
 }
 function inQueue(o:Cafe24Order,key:string){if(key==='new')return o.items.some(i=>i.status==='N10');if(key==='ready')return o.items.some(i=>['N20','N21','N22'].includes(i.status));if(key==='shipping')return o.items.some(i=>i.status==='N30');if(key==='claim')return o.cancelled==='T'||o.items.some(i=>/^[CRE]/.test(i.status));return true;}
 function exportOrders(selectedOrders: Cafe24Order[]){saveCsv(`자사몰-준비목록-${filter.start}-${filter.end}.csv`,[['주문번호','구매자','상품','옵션','수량','상태'],...selectedOrders.flatMap(o=>o.items.map(i=>[o.id,o.buyerName,i.name,i.option,i.quantity,i.statusText||cafe24StatusNames[i.status]||i.status]))]);}

 const link = connection.data;
 const connected = link?.state === "connected";
 const access = link && (
   <div className="on-connection">
     <p>{link.message}{link.mallId && " · " + link.mallId}</p>
     {connected && <p>{link.canWrite ? "주문 상세에서 배송 준비와 발송을 처리할 수 있습니다."
       : "주문을 처리하려면 대표 계정에서 추가 권한을 승인해 주세요."}</p>}
     {isOwner && ["not_connected", "reauthorize", "connected"].includes(link.state) &&
       <Button variant="outline" disabled={connecting} onClick={() => void connect(true)}>
         {connecting ? "연결 중…" : !connected ? "카페24 연결 승인" : link.canWrite ? "연결 다시 승인" : "주문 처리 권한 추가"}
       </Button>}
   </div>
 );
 return <AdminLayout><div className="erp-page online-page work-list">
   <OnlineHeading channel="Cafe24" title="자사몰 주문" busy={connection.isFetching || list.isFetching}
     refresh={() => { void connection.refetch(); if (connected) { void list.refetch(); if (selected) void detail.refetch(); } }} />
   {connection.isPending && <p role="status">연결 상태를 확인하고 있습니다.</p>}
   {connection.isError && <OnlineError message={err(connection.error)} retry={() => void connection.refetch()} />}
   {connectError && <OnlineError message={connectError} />}
   {link && !connected && <section className="on-setup">
     <h2>{link.state === "error" ? "카페24 연결 오류" : "카페24 주문 조회 연결 필요"}</h2>
     {access}
     {link.state === "not_configured" && <ol>
       <li>카페24 개발자센터에서 니트커피용 앱을 등록합니다.</li>
       <li>주문 조회 권한과 서버 연결 설정을 완료합니다.</li>
       <li>대표 계정으로 연결을 승인합니다.</li>
     </ol>}
   </section>}
   {connected && <>
     <details className="on-access">
       <summary>
         <span>{list.isError ? "주문 조회 실패" : list.data ? "카페24 조회 " + localTime(list.data.fetchedAt, true) : "카페24 연결됨"}</span>
         <span data-alert={!link.canWrite}>{link.canWrite ? "연결 관리" : "조회 전용"}</span>
       </summary>
       {access}
     </details>
     <OrderRange basis="주문일" applied={filter} busy={list.isFetching}
       preset={days => clearConditions(kstDay(1 - days), kstDay())}
       submit={(start, end) => apply(start, end, orderId.trim(), status)}
       active={(filter.orderId || filter.status) && <>
         <strong>{[filter.orderId, cafe24StatusNames[filter.status]].filter(Boolean).join(" · ")}</strong>
         <button className="on-link" disabled={list.isFetching} onClick={() => clearConditions(filter.start, filter.end)}>
           조건 해제
         </button>
       </>}
       fields={<>
         <label>주문번호<Input value={orderId} onChange={e => setOrderId(e.target.value)} placeholder="전체 주문" /></label>
         <label>상품 처리 상태
           <select value={status} onChange={e => setStatus(e.target.value)}>
             <option value="">전체</option>
             {Object.entries(cafe24StatusNames).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
           </select>
         </label>
       </>}
       extra={<p className="on-note">최대 90일까지 조회합니다. 여러 상품이 있는 주문은 각 상품의 처리 상태에 따라 여러 항목에 표시될 수 있습니다.</p>} />
     {list.isFetching && <p className="on-note" role="status">카페24 주문을 불러오는 중입니다. {progress}</p>}
     {list.isError && <OnlineError message={err(list.error)} retry={() => void list.refetch()} />}
     {list.data && <div hidden={list.isFetching || list.isError}>
       <OnlineOrders orders={list.data.orders} select={setSelected} download={exportOrders}
         queues={[
           { title: "상품 준비", match: o => inQueue(o, "new") },
           { title: "발송 대기", match: o => inQueue(o, "ready") },
           { title: "배송 중", match: o => inQueue(o, "shipping") },
           { title: "취소·반품·교환", short: "취소 등", match: o => inQueue(o, "claim"), alert: true },
         ]}
         searchText={o => [localTime(o.orderedAt), o.amount, money(o), ...o.items.flatMap(i => [i.name, i.option])].join(" ")}
         summary={o => [...o.items.map(i => [i.name, i.option, `${i.quantity ?? "—"}개`].filter(Boolean).join(" · ")), money(o)].join(" / ")}
         render={o => <>
           <span className="on-meta">
             <strong data-alert={o.cancelled === "T" || o.paid !== "T"}>
               {payment(o.paid)}{o.cancelled === "T" && " · 취소 주문"}
             </strong>
             <span>{localTime(o.orderedAt)} · {o.buyerName || "주문자 정보 없음"}</span>
           </span>
           <span className="on-items">
             {!o.items.length && <span>상품 정보 확인 필요</span>}
             {o.items.map((item, index) => (
               <span key={item.code || index} className="on-item">
                 <strong>{item.name || "상품명 확인 필요"} · {item.quantity ?? "—"}개</strong>
                 <span>{item.option && item.option + " · "}
                   <span data-action={["N10","N20","N21"].includes(item.status)}
                     data-alert={item.status === "N22" || /^[CRE]/.test(item.status)}>
                     {item.statusText || cafe24StatusNames[item.status] || item.status || "상태 확인 필요"}
                   </span>
                 </span>
               </span>
             ))}
           </span>
           <span className="on-amount"><strong>{money(o)}</strong></span>
           <span className="on-id">주문 {o.id}</span>
         </>} />
     </div>}
  <Dialog open={!!selected} onOpenChange={open=>{if(!open)setSelected('');}}><DialogContent className="admin-panel on-dialog"><DialogHeader className="panel-head"><DialogTitle className="break-all pr-5">{selected} · 주문·배송 상세</DialogTitle><DialogDescription>카페24에 등록된 주문과 배송정보입니다.</DialogDescription></DialogHeader><div className="space-y-4">{detail.isFetching&&<p role="status">배송정보를 불러오는 중이에요.</p>}{detail.isError&&<OnlineError message={err(detail.error)} retry={()=>void detail.refetch()}/>}{detail.data&&!detail.isError&&<>
    <p className="text-sm">{payment(detail.data.order.paid)} · {money(detail.data.order)} · 조회 {datetime(detail.data.fetchedAt)}</p>
    <div><h3 className="mb-2 text-sm font-semibold">주문 상품</h3><ul className="space-y-2 text-sm">{detail.data.order.items.map((item,i)=><li key={item.code||i} className="on-product"><p>{item.name} · {item.quantity??'—'}개</p>{item.option&&<p className="text-muted-foreground">{item.option}</p>}<p className="mt-1 text-xs">{item.statusText||cafe24StatusNames[item.status]||item.status||'상태 확인 필요'}</p></li>)}</ul></div>
    <div><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Package className="h-4 w-4"/>배송받는 분</h3>{detail.data.receivers.length===0?<p className="text-sm">등록된 배송지 정보가 없습니다.</p>:detail.data.receivers.map((r,i)=><div className="on-delivery" key={r.shippingCode||i}><p className="font-semibold">{r.name||'수령인 정보 없음'}{r.shippingCode&&` · ${r.shippingCode}`}</p><p>{[r.cellphone,r.phone].filter(Boolean).join(' / ')||'연락처 정보 없음'}</p><p className="break-words">{r.zipcode&&`(${r.zipcode}) `}{r.address||'주소 정보 없음'}</p><p className="break-words text-muted-foreground">배송 요청: {r.message||'없음'}</p></div>)}</div>
    <div><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4"/>배송·송장 정보</h3>{detail.data.shipments.length===0?<p className="text-sm">등록된 송장 정보가 없습니다. 상품별 처리 상태를 함께 확인해 주세요.</p>:detail.data.shipments.map((s,i)=><div key={s.code||i} className="on-delivery"><p>배송번호: {s.code||'—'} · {{standby:'배송 대기',shipping:'배송 중',shipped:'배송 완료'}[s.status]||s.status||'상태 확인 필요'}</p><p>택배사 코드: {s.carrierCode||'미등록'}</p><p className="break-all">송장번호: {s.trackingNo||'미등록'}</p>{s.itemCodes.length>0&&<p className="break-all text-xs text-muted-foreground">품주번호: {s.itemCodes.join(', ')}</p>}</div>)}</div>
    <OrderActions key={selected} channel="cafe24" id={selected} canWrite={!!connection.data?.canWrite} canConfirm={detail.data.order.paid==='T'&&detail.data.order.items.length>0&&detail.data.order.items.every(i=>i.status==='N10')} canDispatch={detail.data.order.paid==='T'&&detail.data.receivers.length<=1&&detail.data.shipments.length===0&&detail.data.order.items.length>0&&detail.data.order.items.every(i=>['N20','N21'].includes(i.status))} itemCodes={detail.data.order.items.map(i=>i.code)} refresh={()=>{void detail.refetch();void list.refetch();}}/>
    <p className="text-xs text-muted-foreground">카페24가 제공한 정보를 표시합니다. 개인정보 보관 기간이나 가림 처리에 따라 일부 정보가 표시되지 않을 수 있어요.</p>
   </>}</div></DialogContent></Dialog>
  </>}
 </div></AdminLayout>;
}
