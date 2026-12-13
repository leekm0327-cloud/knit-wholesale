import { focusQuantity } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import {useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import StaffQueryError from '@/components/StaffQueryError';

const endpoint='/api/staff/bean-orders';
type Item={productId:number;qty:number};
type Product={id:number;name:string;minQty:number};
type Result={configured:boolean;products:Product[];recent:{orderNo:string;status:string;createdAt:number;stage?:string}[]};
const statusLabels:Record<string,string>={
  awaiting_approval:'관리자 확인 대기',pending:'관리자 확인 대기',
  approved:'관리자 확인 완료',done:'관리자 확인 완료',
  partial_registered:'일부 출고 등록',shipping_registered:'출고 정보 등록',
  shipping_review:'출고 정보 확인 중',cancelled:'취소됨',
};
const koreaDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});

type Pending={requestId:string;items:Item[]};
function restored(key:string):Pending|null{
  try{const value=JSON.parse(sessionStorage.getItem(key)||'null');return value?.requestId&&Array.isArray(value.items)?value:null;}catch{return null;}
}
export default function StaffBeanOrders({staffId}:{staffId:number}){
  const retryKey='knit.staff.bean-order.'+staffId;
  const [initialPending]=useState(()=>restored(retryKey));
  const q=useQuery<Result>({queryKey:[endpoint]});
  const [term,setTerm]=useState("");
  const [scope,setScope]=useState("all");
  const [amounts,setAmounts]=useState<Record<number,string>>(()=>Object.fromEntries((initialPending?.items??[]).map(i=>[i.productId,String(i.qty)])));
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [awaitingRetry,setAwaitingRetry]=useState(!!initialPending);
  const [review,setReview]=useState(false);
  const [stage,setStage]=useState("");
  const stageLabel=(o: Result["recent"][number]) => statusLabels[o.stage ?? o.status] ?? "관리자 확인 필요";
  const recent=q.data?.recent ?? [];
  const stages=Array.from(new Set(recent.map(stageLabel)));
  const activeStage=stages.includes(stage) ? stage : "";
  const reviewHeading=useRef<HTMLHeadingElement>(null);
  const reviewTrigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(review) reviewHeading.current?.focus();},[review]);
  const editReview=()=>{setReview(false);requestAnimationFrame(()=>reviewTrigger.current?.focus());};
  function editProduct(id: number) {
    if (busy || awaitingRetry) return;
    setReview(false);
    setTerm("");
    setScope("all");
    focusQuantity("bean-order-qty-" + id);
  }
  const lock=useRef(false);
  const pending=useRef<Pending|null>(initialPending);
  const clearPending=()=>{pending.current=null;setAwaitingRetry(false);try{sessionStorage.removeItem(retryKey);}catch{/* unavailable */}};
  const available=q.data?.products??[];
  const items=available.filter(p=>amounts[p.id]&&Number(amounts[p.id])!==0).map(p=>({productId:p.id,qty:Number(amounts[p.id])}));
  // Only narrow the displayed rows. Validation, review and submission use all quantities.
  const chosen=new Set(items.map(item=>item.productId));
  const visible=available.filter(p=>(scope==="all"||chosen.has(p.id))&&matchesSearch(term,[p.name]));
  const hiddenCount=items.length-visible.filter(p=>chosen.has(p.id)).length;
  const adjust=(productId:number,delta:number)=>setAmounts(old=>{
    const current=Number(old[productId]);
    const next=Math.max(0,Math.min(1000,(Number.isSafeInteger(current)?current:0)+delta));
    return {...old,[productId]:next===0?'':String(next)};
  });
  const minimum=(id: number)=>Math.max(1,available.find(p=>p.id===id)?.minQty??1);
  const invalid=items.filter(i=>!Number.isSafeInteger(i.qty)||i.qty<minimum(i.productId)||i.qty>1000);
  const valid=invalid.length===0;
  const qty=items.reduce((sum,item)=>sum+item.qty,0);
  async function send(){
    if(lock.current||(!pending.current&&(!valid||qty<5||!q.data?.configured)))return;
    if(!pending.current&&!review){setReview(true);return;}
    lock.current=true;
    setReview(false);setBusy(true);setError('');setNotice('');
    try{
      pending.current??={requestId:crypto.randomUUID(),items};
      try{sessionStorage.setItem(retryKey,JSON.stringify(pending.current));}catch{/* unavailable */}
      const r=await apiRequest('POST',endpoint,pending.current);
      const order=await r.json();
      clearPending();setAmounts({});setNotice(order.orderNo+' 요청을 접수했어요. 아래 최근 요청에서 진행 상태를 확인할 수 있어요.');
      void q.refetch();
    }catch(e){
      const msg=e instanceof Error?e.message:'주문 결과를 확인하지 못했습니다.';
      if(/^(400|409):/.test(msg)){
        clearPending();
        setError(staffFeedback(e));
        void q.refetch();
      }else{
        setAwaitingRetry(!!pending.current);
        setError('접수 여부를 확인하지 못했습니다. 새 주문을 넣기 전에 ‘같은 요청 결과 확인’을 눌러 주세요.');
      }
    }finally{lock.current=false;setBusy(false);}
  }
  return <section className="s-card staff-order-sheet"><h2 className="staff-section-title">매장 원두 주문</h2>
    <p className="s-label mt-2">매장 내부 계정으로 접수합니다. 관리자가 확인한 뒤 일반 도매 주문과 같은 출고 절차를 진행합니다.</p>
    {q.isError?<StaffQueryError subject="매장 원두 주문" error={q.error} loading={q.isFetching} retry={q.refetch}/>:q.isLoading?<p>불러오는 중…</p>:(!q.data?.configured&&!awaitingRetry)?<p role="status">관리자가 배송지와 연락처가 있는 매장 내부 계정 한 곳을 설정하면 주문할 수 있습니다.</p>:<form onSubmit={e=>{e.preventDefault();void send();}}>
      <p className="s-label mt-3">품목별 포장 단위 기준 · 합계 최소 5개</p>
      {available.length===0&&<p>현재 주문 가능한 원두가 없습니다.</p>}
      {available.length>0 && <>
        <Choices label="주문 품목 보기" value={scope} change={value=>{setScope(value);setTerm("")}}
          choices={[["all","전체",available.length],["selected","수량 입력",items.length]]}/>
        <FindRow label="주문 원두 검색" value={term} change={setTerm} count={visible.length}/>
        {!visible.length && <p role="status" className="shift-hint">{scope==="selected"&&!items.length ?
          "전체에서 주문할 원두의 수량을 입력해 주세요." : "검색 결과가 없습니다."}</p>}
        {hiddenCount>0 && <p role="status" className="shift-hint">
          검색에서 빠진 {hiddenCount}개 품목도 주문에 포함됩니다.{" "}
          <button type="button" onClick={()=>{setTerm("");setScope("selected")}}>입력 품목 확인</button>
        </p>}
      </>}
      {visible.map(p=><div key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center py-2 border-b border-[var(--s-hair)]">
        <label className="break-words" htmlFor={`bean-order-qty-${p.id}`}>{p.name}{p.minQty>1&&<small className="block">최소 {p.minQty}개</small>}</label>
        <div className="staff-qty-controls flex items-center gap-1" data-chosen={Number(amounts[p.id]) > 0}>
          <button className="s-pill line !px-0 w-11 h-11" type="button" aria-label={p.name+' 수량 줄이기'} onClick={()=>adjust(p.id,-1)} disabled={busy||review||awaitingRetry||!(Number(amounts[p.id])>0)}>−</button>
          <input id={`bean-order-qty-${p.id}`} aria-invalid={invalid.some(i=>i.productId===p.id)} className="s-input !px-1 !w-[50px] min-w-0 h-11 text-center" type="number" min={0} max={1000} step={1} inputMode="numeric" aria-label={p.name+' 수량'} placeholder="0" value={amounts[p.id]??''} disabled={busy||review||awaitingRetry} onChange={e=>{const value=e.target.value;setAmounts(old=>({...old,[p.id]:value}));}}/>
          <button className="s-pill line !px-0 w-11 h-11" type="button" aria-label={p.name+' 수량 늘리기'} onClick={()=>adjust(p.id,1)} disabled={busy||review||awaitingRetry||Number(amounts[p.id])>=1000}>+</button>
        </div>
      </div>)}
      <div className="flex flex-wrap items-center justify-between gap-2 my-3 staff-order-totals" aria-live="polite"><span>합계 <strong className="staff-total-number">{Number.isFinite(qty)?qty:0}개</strong></span><small className={qty > 0 && (qty < 5 || !valid) ? "knit-attention" : undefined}>
        {qty >= 5 && valid ? "주문 가능" : qty > 0 && qty < 5 && valid ? (5 - qty) + "개 더 필요" : "합계 5개와 품목별 최소 수량을 확인해 주세요."}
      </small></div>
      {!busy && !awaitingRetry && invalid.map(i=>
        <button type="button" key={i.productId} className="sr-row sr-warn" onClick={()=>editProduct(i.productId)}>
          <span>{available.find(p=>p.id===i.productId)?.name} · {minimum(i.productId)}~1,000개 정수로 입력</span>
          <strong>수정 ›</strong>
        </button>)}
      {error&&<p role="alert" className="work-order-error">{error}</p>}
      {notice&&<p role="status" className="text-sm my-2">{notice}</p>}
      {review ? <section aria-labelledby="staff-bean-review" className="mb-3 rounded-xl border p-3">
        <h3 ref={reviewHeading} className="font-semibold" id="staff-bean-review" tabIndex={-1}>관리자에게 보낼 요청</h3>
        <ul className="my-2 text-sm">{items.map(i=><li key={i.productId}>
          <button type="button" className="sr-row" disabled={busy||awaitingRetry} onClick={()=>editProduct(i.productId)}>
            <span>{available.find(p=>p.id===i.productId)?.name}</span><strong className="staff-qty-number">{i.qty}개 · 수정 ›</strong>
          </button>
        </li>)}</ul>
        <p className="text-sm mb-3">요청을 보낸 뒤 관리자가 확인해야 출고 절차가 진행돼요.</p>
        <div className="flex flex-wrap gap-2"><button className="s-pill line" type="button" onClick={editReview} disabled={busy||awaitingRetry}>수량 수정</button><button className="s-pill staff-primary" type="submit" disabled={busy||!valid||qty<5}>요청 보내기</button></div>
      </section> : <button ref={reviewTrigger} className="s-pill staff-primary" type="submit" disabled={busy||(!awaitingRetry&&(!valid||qty<5))}>{busy?'접수 중…':awaitingRetry?'같은 요청 결과 확인':`관리자에게 요청 (${qty}개)`}</button>}
    </form>}
    {!!q.data?.recent.length&&<div className="mt-4"><h3 className="font-semibold">내 최근 원두 요청</h3>
      {stages.length > 1 && <select aria-label="원두 요청 상태" className="s-input mt-2" value={activeStage} onChange={e=>setStage(e.target.value)}>
        <option value="">전체 상태 · {recent.length}건</option>
        {stages.map(label=><option key={label} value={label}>{label} · {recent.filter(o=>stageLabel(o)===label).length}건</option>)}
      </select>}
      <ul className="staff-bean-history">{recent.filter(o=>!activeStage||stageLabel(o)===activeStage).map(o=><li key={o.orderNo} className="text-sm"><span className="tabular-nums">{o.orderNo}<time dateTime={new Date(o.createdAt).toISOString()}>{koreaDate.format(o.createdAt)}</time></span><strong>{stageLabel(o)}</strong></li>)}</ul><p className="s-label mt-2">출고 정보 등록은 택배 집하나 매장 입고 확인과 달라요.</p></div>}
  </section>;
}
