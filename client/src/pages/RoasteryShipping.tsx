import { DayIndex, BackToSearch } from "@/components/AdminRecords";
import { matchesSearch } from "@/components/AdminListTools";
import RoasteryDispatch, { DispatchHistory } from '@/components/RoasteryDispatch';
import { normalizeTrackingNumber, type DispatchSummary } from '@shared/roastery-dispatch';
import RoasteryAccounts from '@/components/RoasteryAccounts';
import RoasteryLogin from '@/pages/RoasteryLogin';
import RoasteryLinks from '@/components/RoasteryLinks';
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/lib/auth';
import {API_BASE} from '@/lib/queryClient';
import {useLocation} from 'wouter';
import {describeShippingNotice, groupPackingLines, readShippingSheetRows, selectShippingView, suggestShippingColumns, validateShippingDraft, type ShippingNoticeRecord} from '@shared/roastery-shipping-ui';
import { shipmentTrackingNumbers } from '@shared/shipping';
import './roastery-shipping.css';
import '@/components/admin-workflow.css';

type Order={id:number;directItems?:{name:string;qty:number}[];notice?:ShippingNoticeRecord|null;firstDispatchNotice?:ShippingNoticeRecord|null;dispatch?:DispatchSummary;confirmed:boolean;hasValidTracking:boolean;orderNo:string;roasteryId:number;createdAt:number;version:number;ready:boolean;cancelled:boolean;packing:string;instruction:string;packageName?:string;legacyTracking:boolean;legacyTrackingNo?:string;recipient:{name?:string;business:string;phone?:string;address?:string};items:{name:string;qty:number;weight:string}[];shipment:null|{carrier:string;tracking:string;state:string;version:number;reason:string;changed:boolean}};
type Draft={orderNo:string;orderId?:number;carrier:string;tracking:string;include:boolean;sourceLine?:number;importWarning?:string};
type Preview={id:string;rows:{line:number;draftIndex:number;orderId?:number;orderNo:string;carrier:string;tracking:string;error:string;duplicate:boolean;manual:boolean}[]};
const carriers=['CJ','HANJIN','LOTTE','POST','LOGEN'];
const carrierLabels:Record<string,string>={CJ:'CJ대한통운',HANJIN:'한진택배',LOTTE:'롯데택배',POST:'우체국택배',LOGEN:'로젠택배'};
const states:Record<string,string>={submitted:'송장 검토 대기',approved:'송장 승인 · 발송 전',rejected:'송장 반려',dispatch_reported:'발송 보고 · 확인 대기',dispatch_confirmed:'송장 등록 완료 · 집하 별도'};
async function request(path:string,method='GET',body?:unknown){const r=await fetch(API_BASE+path,{method,credentials:'include',headers:body instanceof FormData?undefined:body===undefined?undefined:{'Content-Type':'application/json'},body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Object.assign(Error(data.message||'요청 실패'),{status:r.status});return data;}
export default function RoasteryShipping({admin=false}:{admin?:boolean}){
 const {user,isLoading,authUnknown,logout}=useAuth();const [orders,setOrders]=useState<Order[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),lock=useRef(false);
 const [lastSavedOrder,setLastSavedOrder]=useState<string|null>(null);
 const [inline,setInline]=useState<Record<number,{tracking:string;carrier:string;message?:string;failed?:boolean;saving?:boolean;saved?:boolean;token?:string}>>({}),inlineLocks=useRef(new Set<number>());
 function updateInline(o:Order,patch:Partial<NonNullable<typeof inline[number]>>){setInline(all=>({...all,[o.id]:{...(all[o.id]??{tracking:o.shipment?.tracking||o.legacyTrackingNo||'',carrier:o.shipment?.carrier||'CJ'}),...patch}}));}
 const [locationPath,navigate]=useLocation();
 const routeView=locationPath.match(/^\/admin\/roastery-shipping\/([^/]+)\/?$/)?.[1]??null;
 const partnerPreview=admin&&routeView===null;
 const management=admin&&!partnerPreview;
 const partnerLayout=!management;
 const inlinePreviewBase=admin?'/api/admin/roastery-shipping/preview':'/api/roastery/preview';
 async function saveInline(o:Order,parcel?:{carrier:string;tracking:string}){
 if(partnerPreview||inlineLocks.current.has(o.id))return;
 const current=inline[o.id],carrier=parcel?.carrier??current?.carrier??o.shipment?.carrier??'CJ';
 const tracking=normalizeTrackingNumber(parcel?.tracking??current?.tracking??o.shipment?.tracking??o.legacyTrackingNo??'');
 if(!/^[0-9]{8,30}$/.test(tracking)){updateInline(o,{message:'송장번호 8~30자리 숫자를 입력하세요.',failed:true});return;}
 inlineLocks.current.add(o.id);updateInline(o,{tracking,carrier,saving:true,message:'저장 중…',failed:false});let token=current?.token;
 try{if(!token){const p=await request(inlinePreviewBase,'POST',{rows:[{orderId:o.id,orderNo:o.orderNo,carrier,tracking}]});if(p.rows.some((r:any)=>r.error))throw Error(p.rows.find((r:any)=>r.error).error);token=p.id;updateInline(o,{token});}
 let result;try{result=await request(inlinePreviewBase+'/'+token+'/apply','POST',{});}catch(e:any){if(e.status && e.status<500){updateInline(o,{token:undefined});token=undefined;throw e;}const status=await request(inlinePreviewBase+'/'+token);if(!status.result)throw Error('저장 결과를 확인하지 못했습니다. 입력을 다시 누르면 같은 요청을 확인합니다.');result=status.result;}
 setLastSavedOrder(o.orderNo);
 setNotice(`${o.recipient.business||o.orderNo} · ${result.submitted?'송장 저장 완료 · 집하 및 알림 상태는 별도 확인':'기등록 송장 · 중복 저장 없음'}`);
 updateInline(o,{saved:true,token:undefined,message:result.submitted?'송장 저장 완료 · 고객 주문내역 반영':'기등록 송장 · 중복 저장 없음',failed:false});try{await refresh();updateInline(o,{saved:false});}catch{updateInline(o,{message:'저장됨 · 목록 새로고침 필요'});}
 }catch(e:any){updateInline(o,{message:e.message||'저장 실패 · 다시 입력하세요.',failed:true});}finally{inlineLocks.current.delete(o.id);updateInline(o,{saving:false});}}
 const [search,setSearch]=useState(''),[partnerFilter,setPartnerFilter]=useState('missing');
 const filter=selectShippingView(management?routeView:partnerFilter,management);
 function setFilter(view:string){if(management)navigate('/admin/roastery-shipping/'+(view==='missing'?'manage':encodeURIComponent(view)));else setPartnerFilter(view);}
 const [drafts,setDrafts]=useState<Draft[]>([]),[preview,setPreview]=useState<Preview|null>(null),[confirmed,setConfirmed]=useState(false);
 const [reviewedRows,setReviewedRows]=useState<Map<number,Preview['rows'][number]>>(new Map());
 const [onlyExceptions,setOnlyExceptions]=useState(false),[applyUncertain,setApplyUncertain]=useState(false);
 const [clock,setClock]=useState(Date.now);
 const [batchResult,setBatchResult]=useState(''),[batchError,setBatchError]=useState('');
 const [editingDraft,setEditingDraft]=useState<number|null>(null);
 const [sheets,setSheets]=useState<{name:string;rows:(string|number)[][]}[]>([]),[sheet,setSheet]=useState(0),[header,setHeader]=useState(0),[map,setMap]=useState({order:-1,tracking:-1}),[carrier,setCarrier]=useState('CJ');
 const sheetRows=sheets[sheet]?.rows||[];
 const columnCount=sheetRows.reduce((width,row)=>Math.max(width,row.length),0);
 const [history,setHistory]=useState<{id:number;action:string;created_at:number}[]>([]),[historyId,setHistoryId]=useState<number|null>(null);
 const [partners,setPartners]=useState<{id:number;name:string}[]>([]),[assign,setAssign]=useState({orderNo:'',roasteryId:0,packing:'',instruction:''});
 const allowed=admin?user?.role==='admin':user?.role==='roastery';const base=partnerPreview?'/api/admin/roastery-shipping/clarimento-view':admin?'/api/admin/roastery-shipping':'/api/roastery/orders';
 const refreshSequence=useRef(0);
 const [loadedBase,setLoadedBase]=useState('');
 const currentOrders=loadedBase===base?orders:[];
 const queueLoading=loading||loadedBase!==base&&!error;
 async function refresh(){
   const sequence=++refreshSequence.current;
   setLoading(true);
   try{
     const currentOrders=await request(base);
     if(sequence!==refreshSequence.current)return;
     setOrders(currentOrders);
     setLoadedBase(base);
     setClock(Date.now());
     if(management){
       const currentPartners=await request('/api/admin/roastery-shipping/partners');
       if(sequence===refreshSequence.current)setPartners(currentPartners);
     }
   }finally{if(sequence===refreshSequence.current)setLoading(false);}
 }
 useEffect(()=>{
   if(!allowed)return;
   let active=true;
   setError('');setNotice('');setLastSavedOrder(null);setExpanded([]);setHistoryId(null);
   refresh().catch(e=>{if(active)setError(e.message);});
   return()=>{active=false;refreshSequence.current++;};
 },[allowed,base]);
 async function act(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');setLastSavedOrder(null);try{await fn();}catch(e:any){setError(e.message);}finally{lock.current=false;setBusy(false);}}
 async function actBatch(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setBatchError('');try{await fn();}catch(e){setBatchError(e instanceof Error?e.message:'등록 작업을 처리하지 못했어요.');}finally{lock.current=false;setBusy(false);}}
 const checkingNotice=currentOrders.some(o=>[o.notice,o.firstDispatchNotice].some(n=>n&&(n.state==='reserved'||n.state==='claimed')&&clock-n.updatedAt<120_000));
 useEffect(()=>{
   if(!allowed||!checkingNotice)return;
   let active=true;
   const timer=window.setInterval(()=>{
     setClock(Date.now());
     void request(base).then((updated:Order[])=>{
       if(!active)return;
       const notices=new Map(updated.map(o=>[o.id,o]));
       setOrders(current=>current.map(o=>{
         const next=notices.get(o.id);
         if(!next)return o;
         function freshest(before?:ShippingNoticeRecord|null,after?:ShippingNoticeRecord|null){
           return after&&(!before||after.updatedAt>before.updatedAt)?after:before;
         }
         return {...o,notice:freshest(o.notice,next.notice),firstDispatchNotice:freshest(o.firstDispatchNotice,next.firstDispatchNotice)};
       }));
     }).catch(()=>{});
   },6_000);
   return()=>{active=false;window.clearInterval(timer);};
 },[allowed,base,checkingNotice]);
 function invalidate(clearReview=true){setPreview(null);setConfirmed(false);setApplyUncertain(false);setError('');setNotice('');if(clearReview){setReviewedRows(new Map());setOnlyExceptions(false);setEditingDraft(null);}}
 function change(i:number,patch:Partial<Draft>){
   invalidate(false);setDrafts(ds=>ds.map((d,j)=>j===i?{...d,...patch}:d));
   setReviewedRows(previous=>{const next=new Map(previous);next.delete(i);return next;});
 }
 async function cancel(focusIndex?:number){
   if(preview)await request('/api/roastery/preview/'+preview.id,'DELETE');
   invalidate(false);
   if(focusIndex!==undefined){setOnlyExceptions(true);setEditingDraft(focusIndex);requestAnimationFrame(()=>document.getElementById('ship-draft-order-'+focusIndex)?.focus());}
 }
 function mapped(){
   const data=readShippingSheetRows(sheetRows,header,map,carrier);
   if(!data.length)throw Error('가져올 행이 없습니다.');
   invalidate();setDrafts(data);setBatchResult('');
 }
 const localErrors=new Map(drafts.flatMap((d,i)=>{const issue=d.include?validateShippingDraft(d):'';return issue?[[i,issue] as const]:[];}));
 const hasIncluded=drafts.some(d=>d.include);
 async function submitPreview(){
   if(localErrors.size){
     setOnlyExceptions(true);setEditingDraft(localErrors.keys().next().value??null);
     requestAnimationFrame(()=>document.getElementById('ship-draft-order-'+localErrors.keys().next().value)?.focus());
     return;
   }
   const included=drafts.flatMap((d,i)=>d.include?[{i,row:{orderNo:d.orderNo,orderId:d.orderId,carrier:d.carrier,tracking:d.tracking}}]:[]);
   if(!included.length)return;
   if(included.length>500)throw Error('한 번에 500행까지 등록할 수 있습니다. 나머지 행은 제외한 뒤 나누어 등록하세요.');
   const p=await request('/api/roastery/preview','POST',{rows:included.map(d=>d.row)});
   const rows=p.rows.map((row:Omit<Preview['rows'][number],'draftIndex'>)=>({...row,draftIndex:included[row.line-1].i}));
   setPreview({id:p.id,rows});setReviewedRows(new Map(rows.map((row:Preview['rows'][number])=>[row.draftIndex,row])));setConfirmed(false);setBatchResult('');setEditingDraft(null);
   requestAnimationFrame(()=>document.getElementById('ship-preview-title')?.focus());
 }
 async function apply(){
   if(!preview||!confirmed)return;
   let result;
   if(applyUncertain){
     const status=await request('/api/roastery/preview/'+preview.id);
     if(!status.result){setApplyUncertain(true);throw Error('아직 저장 결과가 확인되지 않습니다. 새로 등록하지 말고 같은 요청의 결과를 다시 조회해 주세요.');}
     result=status.result;
   }else try{
     result=await request('/api/roastery/preview/'+preview.id+'/apply','POST',{});
   }catch(e){
     if((e as {status?:number}).status&&((e as {status:number}).status<500))throw e;
     setApplyUncertain(true);
     const status=await request('/api/roastery/preview/'+preview.id);
     if(!status.result)throw Error('저장 결과 확인 중입니다. 아래의 저장 결과 확인을 이용해 주세요.');
     result=status.result;
   }
   const done=preview.rows.map(row=>row.draftIndex);
   setPreview(null);setDrafts(current=>current.filter((_,i)=>!done.includes(i)));setConfirmed(false);setReviewedRows(new Map());setOnlyExceptions(false);setApplyUncertain(false);setEditingDraft(null);
   setBatchResult(`송장 ${result.submitted}건 저장 · 기존 등록 ${result.skipped}건 건너뜀. 알림톡 접수와 택배 집하는 별도 상태입니다.`);
   try{await refresh();}catch{setNotice('송장은 저장됐습니다. 주문 목록을 다시 불러와 주세요.');}
 }
 const isComplete=(o:Order)=>!o.cancelled&&!o.shipment?.changed&&(o.dispatch?.status==='complete'||o.hasValidTracking);
 const isMissing=(o:Order)=>o.confirmed&&!o.cancelled&&!isComplete(o)&&!isPartial(o)&&(!management||!needsReview(o));
 const isPartial=(o:Order)=>!o.cancelled&&o.dispatch?.status==='partial';
 const needsReview=(o:Order)=>!o.cancelled&&(o.dispatch?.status==='review_required'||!!o.shipment?.changed||o.legacyTracking||['submitted','rejected','dispatch_reported'].includes(o.shipment?.state||''));
 const noticeNeedsReview=(o:Order)=>!o.cancelled&&[o.notice,o.firstDispatchNotice].some(n=>n&&describeShippingNotice(n,clock).tone==='warning');
 const queues = [
   {key:"missing", label:"출고할 주문", matches:isMissing},
   {key:"partial", label:"부분출고", matches:isPartial},
   {key:"complete", label:"등록 완료", matches:isComplete},
   ...(management ? [
     {key:"review", label:"검토 필요", matches:needsReview},
     {key:"notice", label:"알림톡 확인", matches:noticeNeedsReview},
     {key:"all", label:"전체", matches:(_order:Order) => true},
   ] : []),
 ];
 const term = search.trim().toLowerCase();
 const found = currentOrders.filter(o => {
   if (!term) return true;
   const numbers = [o.shipment?.tracking, o.legacyTrackingNo, ...(o.dispatch?.consignments.flatMap(shipmentTrackingNumbers) ?? [])];
   return matchesSearch(term, [o.orderNo, o.recipient.business, o.packageName && `전용 패키지 ${o.packageName}`, ...o.items.map(i => i.name), ...numbers]);
 });
 const selectedQueue = queues.find(queue => queue.key === filter) ?? queues[0];
 const visible = found.filter(selectedQueue.matches);
 const visibleIds = new Set(visible.map(o => o.id));
 // Keep locally edited dispatch forms mounted during search and status changes.
 const editing = useRef(new Set<number>());
 const retained = currentOrders.filter(o => visibleIds.has(o.id) || editing.current.has(o.id));
 const queueReady = !queueLoading && loadedBase === base;
 function dispatchStatus(o:Order){
   if(o.cancelled)return '주문 취소';
   if(o.dispatch?.consignments.length){
     if(o.dispatch.status==='review_required')return '주문 변경 · 출고 내역 확인 필요';
     return o.dispatch.status==='partial'?'부분출고 등록 · 나머지 등록 대기':o.dispatch.consignments.some(c=>c.method==='parcel')?'전량 출고 등록 · 집하 별도':'전량 출고 등록';
   }
   if(o.legacyTracking)return '기존 송장 · 관리자 확인';
   if(o.shipment?.changed)return '주문 변경 · 송장 재검토 필요';
   return o.shipment?states[o.shipment.state]:o.ready?'포장 준비 완료 · 송장 등록 전':'출고 등록 대기';
 }
 const [expanded,setExpanded]=useState<number[]>([]);
 const groups=Array.from(retained.reduce((m,o)=>{const day=new Date(o.createdAt+9*3600000).toISOString().slice(0,10);m.set(day,[...(m.get(day)||[]),o]);return m;},new Map<string,Order[]>())).sort(([a],[b])=>b.localeCompare(a));
 function parcelForm(o:Order){return <form className="ship-inline" onSubmit={e=>{e.preventDefault();saveInline(o);}}><select aria-label={`${o.orderNo} 택배사`} disabled={partnerPreview||admin&&!o.confirmed||o.cancelled||o.legacyTracking||!!o.shipment&&o.shipment.state!=='rejected'||inline[o.id]?.saving||inline[o.id]?.saved||!!inline[o.id]?.token} value={inline[o.id]?.carrier??o.shipment?.carrier??'CJ'} onChange={e=>updateInline(o,{carrier:e.target.value,message:'',failed:false})}>{carriers.map(c=><option key={c} value={c}>{management?c:carrierLabels[c]||c}</option>)}</select><input aria-label={`${o.orderNo} 송장번호`} placeholder="송장번호" inputMode="numeric" autoComplete="off" value={inline[o.id]?.tracking??o.shipment?.tracking??o.legacyTrackingNo??''} disabled={partnerPreview||admin&&!o.confirmed||o.cancelled||o.legacyTracking||!!o.shipment&&o.shipment.state!=='rejected'||inline[o.id]?.saving||inline[o.id]?.saved||!!inline[o.id]?.token} onChange={e=>updateInline(o,{tracking:normalizeTrackingNumber(e.target.value),message:'',failed:false})}/><button disabled={partnerPreview||busy||admin&&!o.confirmed||o.cancelled||o.legacyTracking||!!o.shipment&&o.shipment.state!=='rejected'||inline[o.id]?.saving||inline[o.id]?.saved}>{inline[o.id]?.saving?'저장 중':inline[o.id]?.token?'저장 결과 확인':'송장 저장'}</button><p role={inline[o.id]?.failed?'alert':'status'}>{inline[o.id]?.message|| (o.shipment&&o.shipment.state!=='rejected'?'기존 송장 · 변경은 관리자 반려 후 가능':'')}</p></form>;}
 if(isLoading||authUnknown)return <main className="roastery"><p role="status">접근 권한 확인 중…</p></main>;
 if(!user&&!admin)return <RoasteryLogin/>;
 if(!allowed)return <main className="roastery"><h1>로스터리 출고</h1><p>담당 로스터리 계정 또는 관리자 권한이 필요합니다.</p><a href="#/login">로그인으로</a></main>;
 return <main className={partnerLayout?'roastery ship-partner flow-page':'roastery ship-management flow-page'}><header className="ship-heading"><div><p className="ship-kicker">KNIT COFFEE · FULFILLMENT</p><h1>{partnerPreview?'클라리멘토 출고 작업':admin?'로스터리 출고 검토':`${user?.businessName||'로스터리'} 출고 작업`}</h1><p>송장 등록, 알림톡, 택배사 집하는 각각 다른 상태예요.</p></div><button onClick={()=>act(async()=>{await logout();location.hash=admin?'/login':'/roastery/shipping';})} disabled={busy}>로그아웃</button></header>
 {admin&&<nav className="ship-view-links" aria-label="관리자 출고 화면">
   <a className="ship-back" href="#/admin">오늘</a>
   <a className="ship-back" href="#/admin/orders">관리자 주문 목록</a>
   <a className="ship-back" href={partnerPreview?'#/admin/roastery-shipping/manage':'#/admin/roastery-shipping'}>{partnerPreview?'관리자 검토·배정':'클라리멘토 화면 보기'}</a>
 </nav>}
 {partnerPreview&&<p className="ship-muted">클라리멘토가 보는 주문과 구성이 같은 읽기 전용 화면이에요. 송장 저장이나 주문 배정은 관리자 검토에서 할 수 있어요.</p>}
 {error&&<div className="ship-error" role="alert">{error} <button disabled={busy} onClick={()=>act(refresh)}>목록 다시 불러오기</button></div>}{notice&&<div className="ship-notice"><p role="status">{notice}</p>{lastSavedOrder&&<button type="button" onClick={()=>{setFilter('complete');setSearch(lastSavedOrder);setLastSavedOrder(null);}}>저장한 주문 보기</button>}</div>}
 {management&&(filter==='missing'||filter==='all')&&user?.adminRole==='owner'&&
   (location.pathname === "/shipping-link-management"
     ? <><RoasteryAccounts/><RoasteryLinks/></>
     : <details className="ship-admin-tools"><summary>로스터리 계정·링크 관리</summary><RoasteryAccounts/><RoasteryLinks/></details>)}
 {management&&(filter==='missing'||filter==='all')&&<details className="ship-panel"><summary>주문 배정</summary><form onSubmit={e=>{e.preventDefault();act(async()=>{await request('/api/admin/roastery-shipping/assign','POST',assign);setAssign({...assign,orderNo:''});await refresh();setNotice('주문을 배정했습니다.');});}}><div className="ship-fields"><label>주문번호<input required value={assign.orderNo} onChange={e=>setAssign({...assign,orderNo:e.target.value})}/></label><label>담당 로스터리<select required value={assign.roasteryId||''} onChange={e=>setAssign({...assign,roasteryId:Number(e.target.value)})}><option value="">선택</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>포장 지시<input maxLength={500} value={assign.packing} onChange={e=>setAssign({...assign,packing:e.target.value})}/></label><label>배송 전달사항<input maxLength={500} value={assign.instruction} onChange={e=>setAssign({...assign,instruction:e.target.value})}/></label></div><p className="ship-muted">계정 권한 설정이 끝난 로스터리만 표시됩니다. 배송에 필요한 내용만 입력하세요. 이미 배정된 주문은 여기서 재배정하지 않습니다.</p><button disabled={busy||!partners.length}>담당 주문 배정</button></form></details>}
 <div className="ship-queues" role="group" aria-label="출고 상태">
   {queues.map(queue => {
     const count = found.filter(queue.matches).length;
     return <button type="button" key={queue.key} aria-pressed={filter === queue.key}
       data-attention={queueReady && count > 0 && (queue.key === "review" || queue.key === "notice")}
       onClick={() => setFilter(queue.key)}>
       {queue.label}<span>{queueReady ? count : "—"}</span>
     </button>;
   })}
 </div>
 <div className="ship-toolbar"><label>주문 검색<input id="shipping-search" type="search" placeholder="주문번호 · 거래처 · 상품명 · 송장번호" value={search} onChange={e=>setSearch(e.target.value)}/></label>{management&&<label className="ship-view-select">표시<select aria-label="표시" value={filter} onChange={e=>setFilter(e.target.value)}><option value="missing">출고할 주문</option><option value="partial">부분출고</option><option value="complete">출고 등록 완료</option><option value="review">출고 검토 필요</option><option value="notice">알림톡 결과 확인 필요</option><option value="all">전체 담당 주문</option></select></label>}<div className="ship-toolbar-actions">{search && <button type="button" onClick={() => setSearch("")}>검색 지우기</button>}<button type="button" disabled={busy} onClick={()=>act(refresh)}>새로고침</button>{partnerLayout&&<button type="button" disabled={busy} onClick={()=>document.getElementById('shipping-editor-title')?.focus()}>송장 엑셀 업로드로 이동</button>}</div></div>
 <div className="flow-links">
 <p className="ship-muted ship-queue-count" id="ship-queue-count" tabIndex={-1} role="status">{queueReady ? `${selectedQueue.label} · ${visible.length}건${term ? " 검색 결과" : ""}` : queueLoading ? "불러오는 중…" : "목록 확인 필요"}</p>
 {queueReady && management && term && filter!=="all" && found.length>visible.length &&
   <button type="button" onClick={()=>setFilter("all")}>전체 상태에서 {found.length}건 보기</button>}
 </div>
 {management && (filter==="all" || filter==="review") && <p className="ship-muted">한 주문이 출고 상태와 검토·알림톡 목록에 함께 표시될 수 있습니다.</p>}
 {admin&&filter==='notice'&&<p className="ship-muted">발송 요청이 접수됐는지 먼저 확인하세요. 이 화면에서는 재발송하지 않습니다.</p>}
 {queueReady && !error && <DayIndex prefix="ship-on-" days={groups.map(([date, list]) =>
   [date, list.filter(o => visibleIds.has(o.id)).length])} />}
 <section aria-label="담당 주문 목록" className="ship-list">{!queueLoading&&!error&&!visible.length&&<p className="ship-empty">{search?'검색 조건에 맞는 담당 주문이 없습니다.':'이 상태의 담당 주문이 없습니다.'}</p>}{groups.map(([day,dayOrders])=><section className="ship-day" key={day} hidden={!dayOrders.some(o => visibleIds.has(o.id))} aria-label={`주문일 ${day}`}><h2 tabIndex={-1} id={"ship-on-"+day}>주문일 <time dateTime={day}>{day.replaceAll('-','.')}</time><small>{dayOrders.filter(o => visibleIds.has(o.id)).length}건</small></h2>
 {dayOrders.map(o=><article key={o.id} className="ship-order"
   hidden={!visibleIds.has(o.id)}
   onChangeCapture={() => editing.current.add(o.id)}
   onClickCapture={e => {
     if ((e.target as Element).closest(".dispatch-actions, .dispatch-box")) editing.current.add(o.id);
   }}
   data-review={management && needsReview(o) ? true : undefined}
   data-complete={management && isComplete(o) ? true : undefined}><div className="ship-store"><strong>{o.recipient.business||o.recipient.name||o.orderNo}</strong><p className="ship-partner-order-no">{o.orderNo}</p>{o.packageName&&<div className="ship-package"><b>전용 패키지</b> {o.packageName}<small>기본 봉투가 아닌 이 패키지에 담아 주세요.</small></div>}</div>
 <div className="ship-brief"><span className="ship-brief-title">포장 단위별 주문 수량</span><ul>{groupPackingLines(o.items).map((item,i)=><li key={i}><span>{item.name}{item.weight&&!item.name.includes(item.weight)&&<small>{item.weight}</small>}</span><strong>{item.qty}EA</strong></li>)}</ul>{!o.items.length&&!o.directItems?.length&&<span>상품 확인 필요</span>}{!!o.directItems?.length&&<p className="ship-muted">니트커피 직접 발송: {o.directItems.map(i=>`${i.name} ${i.qty}개`).join(', ')}</p>}{isPartial(o)&&<p className="ship-muted">위 수량은 전체 주문 기준입니다. 남은 포장 수량은 분할 출고 등록 전에 확인하세요.</p>}</div>
 <div className="ship-work"><span className="ship-status">{dispatchStatus(o)}</span>{o.notice&&<ShippingNotice notice={o.notice} now={clock}/>}
 {o.firstDispatchNotice&&<ShippingNotice notice={o.firstDispatchNotice} now={clock}/>}
 {!o.notice&&!o.firstDispatchNotice&&(o.shipment?.state==='dispatch_confirmed'||!!o.dispatch?.consignments.length)&&<p className="ship-notice-label ship-neutral">출고 알림톡 접수 기록 없음</p>}{o.shipment&&o.shipment.state!=='rejected'&&<p className="ship-review-number">{carrierLabels[o.shipment.carrier]||o.shipment.carrier} · {o.shipment.tracking}</p>}{o.shipment?.reason&&<p className="ship-warning">반려 사유: {o.shipment.reason}</p>}
 {o.dispatch && o.confirmed && !o.cancelled && !o.legacyTracking &&
   (o.dispatch.status==='open'||o.dispatch.status==='partial') &&
   (!o.shipment||o.shipment.state==='rejected')
   ? <RoasteryDispatch key={o.dispatch.revision} dispatch={o.dispatch}
       orderNo={o.orderNo} disabled={!!(partnerPreview||busy||inline[o.id]?.saving||inline[o.id]?.saved)}
       noticeByDispatchDay={partnerPreview||(!admin&&user?.businessName==='클라리멘토')}
       initialTracking={o.dispatch.consignments.length?'':inline[o.id]?.tracking??o.shipment?.tracking??''}
       initialCarrier={inline[o.id]?.carrier??o.shipment?.carrier??'CJ'}
       singlePending={!!inline[o.id]?.token} singleMessage={inline[o.id]?.message} singleFailed={inline[o.id]?.failed}
       onSaveSingle={(carrier,tracking)=>saveInline(o,{carrier,tracking})}
       onSave={async input=>{
         if(partnerPreview)return;
         let result:{dispatch:DispatchSummary};
         try{result=await request(base+'/'+o.id+'/consignments','POST',input);}catch(err){
           if((err as {status?:number}).status===409){
             setError(err instanceof Error?err.message:'주문과 송장 정보를 다시 확인해 주세요.');
             try{await refresh();}catch{/* The original conflict is still shown. */}
           }
           throw err;
         }
         setOrders(current=>current.map(row=>row.id===o.id?{...row,dispatch:result.dispatch}:row));
         const label='action' in input?'출고 등록 마감':result.dispatch.status==='complete'?'전량 출고 기록 저장':'부분출고 기록 저장';
         setNotice(`${o.recipient.business||o.orderNo} · ${label}`);
         try{await refresh();}catch{setNotice(`${label} · 목록을 새로고침해 주세요.`);}
       }}/>
   : !o.cancelled && !o.legacyTracking && !o.dispatch?.consignments.length && (!o.shipment||o.shipment.state==='rejected') && (o.confirmed||partnerLayout) && parcelForm(o)}

 <div className="ship-actions">
 {management&&filter!=='notice'&&!o.cancelled&&['submitted','approved','dispatch_confirmed'].includes(o.shipment?.state||'')&&<>{o.shipment?.state==='submitted'&&!o.shipment.changed&&<button className="ship-primary" disabled={busy} onClick={()=>act(async()=>{await request('/api/admin/roastery-shipping/'+o.id+'/review','POST',{version:o.shipment!.version,action:'approve'});await refresh();})}>송장 승인</button>}<button className="ship-decline" disabled={busy} onClick={()=>{const reason=window.prompt('송장 반려 사유');if(reason)act(async()=>{await request('/api/admin/roastery-shipping/'+o.id+'/review','POST',{version:o.shipment!.version,action:'reject',reason});await refresh();});}}>송장 반려</button></>}
 {management&&filter!=='notice'&&!o.cancelled&&o.shipment?.state==='dispatch_reported'&&<button className="ship-primary" disabled={busy||o.shipment.changed} onClick={()=>{if(window.confirm('로스터리의 실제 발송 보고를 확인했습니까? 주문 처리 상태는 변경하지 않습니다.'))act(async()=>{await request('/api/admin/roastery-shipping/'+o.id+'/review','POST',{version:o.shipment!.version,action:'confirm-dispatch'});await refresh();});}}>발송 보고 확인</button>}
 </div></div><button type="button" className="ship-detail-toggle" aria-expanded={expanded.includes(o.id)} aria-controls={`shipping-detail-${o.id}`} onClick={()=>setExpanded(xs=>xs.includes(o.id)?xs.filter(id=>id!==o.id):[...xs,o.id])}>{expanded.includes(o.id)?'상세 접기':'상세 보기'}</button>{expanded.includes(o.id)&&<div className="ship-detail-body" id={`shipping-detail-${o.id}`}><p className="ship-muted">주문번호 {o.orderNo}</p><div className="ship-order-grid"><div>{o.items.map((it,i)=><div className="ship-item" key={i}><span>{it.name}<small>{it.weight}</small></span><strong>{it.qty} EA</strong></div>)}{management&&<p className="ship-muted">포장: {o.packing||'관리자 확인 필요'}</p>}</div>{management&&<div className="ship-address"><strong>{o.recipient.name}</strong><span className="ship-phone">{o.recipient.phone||'연락처 확인 필요'}</span><span>{o.recipient.address||'배송지 확인 필요'}</span>{o.instruction&&<p>{o.instruction}</p>}</div>}</div>{o.dispatch&&<DispatchHistory dispatch={o.dispatch}/>} {o.shipment&&<p className="ship-tracking">{carrierLabels[o.shipment.carrier]||o.shipment.carrier} {o.shipment.tracking} · 택배사 집하는 별도 확인</p>}<div className="ship-actions">
 {partnerLayout&&!o.cancelled&&!o.dispatch?.consignments.length&&<button disabled={partnerPreview||busy||['dispatch_reported','dispatch_confirmed'].includes(o.shipment?.state||'')} onClick={()=>{if(partnerPreview)return;return act(async()=>{await request('/api/roastery/orders/'+o.id+'/preparation','PATCH',{ready:!o.ready,version:o.version});await refresh();});}}>{o.ready?'준비 중으로':'준비 완료'}</button>}
 <button disabled={busy} onClick={()=>act(async()=>{setHistory(await request((admin?'/api/admin/roastery-shipping/':'/api/roastery/orders/')+o.id+'/history'));setHistoryId(o.id);})}>처리 이력</button></div>
 {historyId===o.id&&<div className="ship-history"><button onClick={()=>setHistoryId(null)}>이력 닫기</button>{history.length?history.map(h=><p key={h.id}>{new Date(h.created_at).toLocaleString('ko-KR')} · {({assigned:'담당 배정',preparation:'준비 상태 변경',tracking_submitted:'송장 저장',admin_tracking_submitted:'관리자 송장 저장',dispatch_reported:'발송 보고',partial_dispatched:'부분출고 등록',dispatch_completed:'전량 출고 완료',partial_dispatch_closed:'출고 마감',admin_approve:'송장 승인',admin_reject:'송장 반려','admin_confirm-dispatch':'발송 확인'} as Record<string,string>)[h.action]||h.action}</p>):<p>처리 이력이 없습니다.</p>}</div>}
 </div>}</article>)}</section>)}</section>
 <BackToSearch target="shipping-search" visible={queueReady && visible.length >= 5} />
 {partnerLayout&&<section className="ship-panel" id="shipping-editor" aria-labelledby="shipping-editor-title">
   <div className="ship-editor-head">
     <h2 id="shipping-editor-title" tabIndex={-1}>엑셀로 송장 등록</h2>
     <button type="button" onClick={()=>document.getElementById("ship-queue-count")?.focus()}>목록으로 ↑</button>
   </div>
   <p className="ship-muted">전량을 한 번에 보내는 택배 주문만 이곳에서 등록하세요. 여러 상자나 분할 출고는 주문별 입력을 이용하세요.</p>
   {batchResult&&<div className="ship-notice"><p role="status">{batchResult}</p><button type="button" onClick={()=>{setFilter('complete');setSearch('');requestAnimationFrame(()=>document.getElementById('ship-queue-count')?.focus());}}>등록 완료 목록 보기</button></div>}
   {batchError&&!preview&&<p role="alert" className="ship-error">{batchError}</p>}
   <fieldset disabled={partnerPreview||busy||!!preview}>
    <legend className="ship-stage">1. 엑셀 파일 열기 또는 직접 입력</legend>
    <label>송장 엑셀 (.xlsx, 최대 5MB)<input type="file" accept=".xlsx" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;actBatch(async()=>{const f=new FormData();f.append('file',file);const data=await request('/api/roastery/workbook','POST',f);setSheets(data.sheets);setSheet(0);setHeader(0);setMap(suggestShippingColumns(data.sheets[0]?.rows[0]||[]));invalidate();setDrafts([]);setBatchResult('');});}}/></label>
    {sheets.length>0&&<div className="ship-mapping">
      <div className="ship-fields">
       <label>시트<select value={sheet} onChange={e=>{const index=Number(e.target.value);setSheet(index);setHeader(0);setMap(suggestShippingColumns(sheets[index]?.rows[0]||[]));}}>{sheets.map((s,i)=><option value={i} key={i}>{s.name}</option>)}</select></label>
       <label>제목 행<input type="number" min={1} max={Math.max(1,sheets[sheet]?.rows.length??1)} value={header+1} onChange={e=>{const rowIndex=Math.min(Math.max(0,Number(e.target.value)-1),Math.max(0,sheetRows.length-1));setHeader(rowIndex);setMap(suggestShippingColumns(sheetRows[rowIndex]||[]));}}/></label>
       {(['order','tracking'] as const).map(k=><label key={k}>{k==='order'?'주문번호 열':'송장번호 열'}<select value={map[k]} onChange={e=>setMap({...map,[k]:Number(e.target.value)})}><option value={-1}>열 선택</option>{Array.from({length:columnCount},(_,i)=><option key={i} value={i}>{i+1}열 · {sheetRows[header]?.[i]||'제목 없음'}</option>)}</select></label>)}
       <label>택배사 (파일 전체)<select value={carrier} onChange={e=>setCarrier(e.target.value)}>{carriers.map(c=><option key={c} value={c}>{carrierLabels[c]}</option>)}</select></label>
      </div>
      <button type="button" onClick={()=>actBatch(async()=>mapped())}>선택한 열에서 가져오기</button>
      <p className="ship-muted">송장번호 열은 텍스트 형식을 사용하세요. 숫자 셀은 앞자리 0이 사라질 수 있어 해당 행만 직접 확인합니다.</p>
    </div>}
    <button type="button" onClick={()=>{invalidate(false);setOnlyExceptions(false);setDrafts(ds=>[...ds,{orderNo:'',carrier:'CJ',tracking:'',include:true}]);}}>수동 입력 행 추가</button>
    {drafts.length>0&&<div className="ship-stage-bar"><strong>2. 등록할 행 확인</strong><span>{drafts.filter(d=>d.include).length}행 선택 · {drafts.filter(d=>!d.include).length}행 제외</span><label className="ship-check"><input type="checkbox" checked={onlyExceptions} onChange={e=>setOnlyExceptions(e.target.checked)}/>확인 필요한 행만 보기</label></div>}
    {drafts.map((d,i)=>{
      const issue=localErrors.get(i)||reviewedRows.get(i)?.error;
      if(onlyExceptions&&!issue&&d.include&&editingDraft!==i)return null;
      const rowLabel=d.sourceLine?`엑셀 ${d.sourceLine}행`:`수동 ${i+1}행`;
      return <div className={`ship-draft${issue?' ship-draft-issue':''}`} key={i} onFocus={()=>setEditingDraft(i)}><label className="ship-check"><input type="checkbox" checked={d.include} onChange={e=>change(i,{include:e.target.checked})}/>{rowLabel} 등록에 포함</label>
       {issue&&<p className="ship-warning" id={`ship-draft-error-${i}`}>{issue}</p>}
       <div className="ship-fields">
        <label>주문번호<input id={`ship-draft-order-${i}`} aria-label={`${rowLabel} 주문번호`} aria-describedby={issue?`ship-draft-error-${i}`:undefined} value={d.orderNo} onChange={e=>change(i,{orderNo:e.target.value,orderId:undefined})}/></label>
        <label>연결 주문 직접 선택<select aria-label={`${rowLabel} 연결 주문 직접 선택`} value={d.orderId||''} onChange={e=>change(i,{orderId:Number(e.target.value)||undefined})}><option value="">주문번호로 연결</option>{orders.filter(o=>!o.cancelled&&!o.dispatch?.consignments.length).map(o=><option key={o.id} value={o.id}>{o.orderNo} · {o.recipient.business}</option>)}</select></label>
        <label>택배사<select aria-label={`${rowLabel} 택배사`} value={d.carrier} onChange={e=>change(i,{carrier:e.target.value})}>{carriers.map(c=><option key={c} value={c}>{carrierLabels[c]}</option>)}</select></label>
        <label>송장번호<input aria-label={`${rowLabel} 송장번호`} aria-describedby={issue?`ship-draft-error-${i}`:undefined} inputMode="numeric" autoComplete="off" value={d.tracking} onChange={e=>change(i,{tracking:normalizeTrackingNumber(e.target.value),importWarning:undefined})}/></label>
       </div>
      </div>;
    })}
    {onlyExceptions&&hasIncluded&&!localErrors.size&&!Array.from(reviewedRows.values()).some(r=>r.error)&&<p className="ship-muted">확인할 행이 없습니다. 전체 보기를 선택하면 나머지 행을 볼 수 있어요.</p>}
    <button className="ship-primary" type="button" disabled={!hasIncluded} onClick={()=>actBatch(submitPreview)}>연결 미리보기</button>
   </fieldset>
   {preview&&(()=>{
     const invalid=preview.rows.filter(r=>r.error), duplicate=preview.rows.filter(r=>!r.error&&r.duplicate),ready=preview.rows.filter(r=>!r.error&&!r.duplicate);
     function renderPreviewRows(rows:Preview['rows'], label:string){
       if(!rows.length)return null;
       return <details className="ship-preview-group" open={label==='확인 필요'||undefined}><summary>{label} · {rows.length}행</summary>
        {rows.map(r=><div key={r.line} className="ship-preview-row"><strong>{drafts[r.draftIndex]?.sourceLine?`엑셀 ${drafts[r.draftIndex].sourceLine}행`:`수동 ${r.draftIndex+1}행`} · {r.orderNo}</strong><span>{carrierLabels[r.carrier]||r.carrier} {r.tracking}</span><span>{r.error||(r.duplicate?'이미 등록된 같은 송장 · 건너뜀':r.manual?'직접 선택한 주문':'주문번호 일치')}</span>
          {r.error&&<button type="button" disabled={busy||applyUncertain} onClick={()=>actBatch(()=>cancel(r.draftIndex))}>이 행 수정</button>}</div>)}
       </details>;
     }
     return <div className="ship-preview" aria-labelledby="ship-preview-title">
       <h3 id="ship-preview-title" tabIndex={-1}>3. 연결 결과 확인</h3>
       {batchError&&<p role="alert" className="ship-error">{batchError}</p>}
       <p className="ship-preview-counts"><span>등록 가능 <strong>{ready.length}</strong></span><span>기존 등록 <strong>{duplicate.length}</strong></span><span>확인 필요 <strong>{invalid.length}</strong></span></p>
       <p className="ship-muted">미리보기는 15분 동안 유효합니다. 주문 정보가 바뀌면 다시 확인해야 해요.</p>
       {!!invalid.length&&<p className="ship-warning">확인 필요한 행을 수정하거나 제외한 뒤 다시 미리보기를 열어 주세요. 나머지 입력은 그대로 유지됩니다.</p>}
       {renderPreviewRows(invalid,'확인 필요')}{renderPreviewRows(duplicate,'기존 등록')}{renderPreviewRows(ready,'등록 가능')}
       <label className="ship-check"><input type="checkbox" checked={confirmed} disabled={busy||applyUncertain||!!invalid.length} onChange={e=>setConfirmed(e.target.checked)}/>등록할 주문과 송장번호가 일치하는 것을 확인했어요.</label>
       <div className="ship-actions"><button type="button" disabled={busy||applyUncertain} onClick={()=>actBatch(()=>cancel(invalid.length?invalid[0].draftIndex:undefined))}>입력 수정</button><button type="button" className="ship-primary" disabled={busy||!confirmed||!!invalid.length} onClick={()=>actBatch(apply)}>{applyUncertain?'저장 결과 확인':`${ready.length}건 송장 등록`}</button></div>
     </div>;
   })()}
 </section>}
 </main>;
}

function ShippingNotice({notice,now}:{notice:ShippingNoticeRecord;now:number}){
 const status=describeShippingNotice(notice,now);
 return <p className={`ship-notice-label ship-${status.tone}`} aria-live="polite"><strong>{status.text}{notice.kind==='first_dispatch'?' · 첫 출고 안내':''}</strong><span>{status.detail}</span></p>;
}
