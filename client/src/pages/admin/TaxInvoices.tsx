import { ReviewSelect, ReviewTools, orderRows } from "./FinanceReview";
import { matchesSearch } from "@/components/AdminListTools";
import "./admin-finance.css";
import {isTaxInvoiceVisible} from '@shared/tax-invoice-visibility';
import OrderInvoiceQueue from './OrderInvoiceQueue';
import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminLayout } from '@/components/AdminLayout';
import { AdminFold } from '@/components/AdminFold';
import { apiRequest } from '@/lib/queryClient';
import { useAuth } from '@/lib/auth';
import './admin-order-ux.css';
import { blankParty, updateBuyerParty, type InvoiceDraft } from '@shared/tax-invoices';
const money=(v:unknown)=>Number(v||0).toLocaleString('ko-KR');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
const uncertain = (state:string) => state === 'unknown' || state === 'sending';
const ntsStates:Record<string,string>={'1':'전송 전','2':'전송 대기','3':'전송 중','4':'전송 완료','5':'전송 실패'};
const states:Record<string,string>={draft:'발행 전',sending:'요청 중 · 상태 확인',unknown:'응답 확인 필요',rejected:'발행 실패',issued:'발행 완료',cancelled:'취소됨',external:'기존 발행 기록',discarded:'작성 취소'};
const partyLabels:Record<string,string>={corpNum:'사업자번호',name:'상호',ceo:'대표자명',address:'사업장 주소',bizType:'업태',bizClass:'종목',contact:'담당자',email:'이메일'};
type Party=typeof blankParty;
function PartyFields({value,onChange,prefix}:{value:Party;onChange:(p:Party)=>void;prefix:string}){
 return <div className="grid sm:grid-cols-2 gap-3 my-3">{Object.entries(partyLabels).map(([k,label])=><label className="text-sm" key={k}>{label}{!['bizType','bizClass'].includes(k)&&' *'}<input className="block border rounded p-2 w-full mt-1" aria-label={`${prefix} ${label}`} type={k==='email'?'email':'text'} maxLength={k==='address'?300:k==='name'?200:100} value={(value as any)[k]} onChange={e=>onChange({...value,[k]:k==='corpNum'?e.target.value.replace(/\D/g,'').slice(0,10):e.target.value})}/></label>)}</div>;
}
export default function TaxInvoices(){const [env,setEnv]=useState<'test'|'production'>('production');return <AdminLayout><div className="flow-page erp-page fin-page fin-tax"><div className="erp-page-heading"><h1>세금계산서</h1><details className="text-sm"><summary>{env==='production'?'운영 · 환경 설정':'테스트 모드 · 환경 설정'}</summary><label className="block py-2">환경 <select aria-label="세금계산서 환경" value={env} onChange={e=>setEnv(e.target.value as any)}><option value="test">테스트</option><option value="production">운영</option></select></label></details></div><TaxPage key={env} env={env}/></div></AdminLayout>;}
function TaxPage({env}:{env:'test'|'production'}){
 const cache=useQueryClient();
 const {user}=useAuth(),owner=(user as any)?.adminRole==='owner',base=`/api/admin/tax-invoices/${env}`;
 const q=useQuery<any>({queryKey:[base],enabled:owner});
 const customers=useQuery<any[]>({queryKey:['/api/admin/customers'],enabled:owner});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[certificate,setCertificate]=useState('미확인');
 const [profile,setProfile]=useState<Party|null>(null),[buyer,setBuyer]=useState<Party>({...blankParty}),[customer,setCustomer]=useState(''),[compose,setCompose]=useState(false);
 const [date,setDate]=useState(today()),[item,setItem]=useState('원두'),[amount,setAmount]=useState(''),[tax,setTax]=useState(''),[purpose,setPurpose]=useState<'1'|'2'>('1'),[remark,setRemark]=useState('');
 const [selected,setSelected]=useState<any>(null),[confirmed,setConfirmed]=useState(false);
 const [onlyNeedsReview,setOnlyNeedsReview]=useState(false);
 const [documentId]=useState(()=>new URLSearchParams(window.location.search).get('document'));
 const openedDocument=useRef(false);
 const linkedDocument=useQuery<any>({queryKey:[base+'/drafts/'+encodeURIComponent(documentId||'')],enabled:owner&&env==='production'&&!!documentId&&!openedDocument.current,staleTime:0,refetchOnWindowFocus:false});
 useEffect(()=>{if(linkedDocument.data&&!linkedDocument.isFetching&&!linkedDocument.isError&&!openedDocument.current){openedDocument.current=true;setSelected(linkedDocument.data);setConfirmed(false);}},[linkedDocument.data,linkedDocument.isFetching,linkedDocument.isError]);
 useEffect(()=>{if(selected)document.getElementById('tax-invoice-preview')?.scrollIntoView({behavior:'smooth',block:'start'});},[selected?.id]);
 useEffect(()=>{if(q.data?.buyerRepresentatives)setBuyer(current=>current.ceo?current:{...current,ceo:q.data.buyerRepresentatives[current.corpNum]||''});},[q.data?.buyerRepresentatives]);
 const visibleDocuments=(q.data?.rows||[]).filter((r:any)=>isTaxInvoiceVisible(r.payload?.date,env));
 const needsReview=(r:any)=>uncertain(r.state)||String(r.remote_state?.NTSSendState)==='5';
 const reviewCount=visibleDocuments.filter(needsReview).length;
 const [documentSearch,setDocumentSearch]=useState("");
 const [documentState,setDocumentState]=useState("");
 const [documentOrder,setDocumentOrder]=useState("default");
 const listing=orderRows((onlyNeedsReview?visibleDocuments.filter(needsReview):visibleDocuments).filter((r:any)=>
   (!documentState || documentState===r.state) &&
   matchesSearch(documentSearch, [r.payload?.date,r.payload?.buyer?.name,r.payload?.item,states[r.state],
     money(r.payload?.amount+r.payload?.tax)+"원",ntsStates[r.remote_state?.NTSSendState]])
 ),documentOrder,(r:any)=>r.payload?.date,(r:any)=>r.payload?.amount+r.payload?.tax);
 const supplier:Party=profile||q.data?.profile||{...blankParty,corpNum:q.data?.corp||''};
 const act=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();await q.refetch();await cache.invalidateQueries({queryKey:[base+'/orders']});}catch(e:any){setMessage(e.message||'처리하지 못했습니다.');}finally{setBusy(false);}};
 const post=async(path:string,body:any={})=>(await apiRequest('POST',base+path,body)).json();
 const setup=(kind:string)=>{const w=window.open('about:blank','_blank');if(w)w.opener=null;void act(async()=>{try{const r=await post('/setup',{kind});if(w)w.location.href=r.url;else setMessage('팝업을 허용한 뒤 다시 눌러 주세요.');}catch(e){w?.close();throw e;}});};
 if(!owner)return <p>대표 계정에서 사용할 수 있어요.</p>;
 return <>
 <div className={`admin-finance-mode ${env==='production'?'is-live':'is-test'}`} role="status"><strong>{env==='production'?'운영 발행':'테스트 발행'}</strong><span>{env==='production'?'실제 세금계산서가 발행되고 상대에게 이메일이 전송될 수 있습니다.':'테스트 환경으로만 요청하며 실제 세금계산서를 발행하지 않습니다.'}</span></div>
 {q.isError&&<p role="alert">설정을 불러오지 못했습니다. <button onClick={()=>q.refetch()}>다시 시도</button></p>}
 {linkedDocument.isError&&<p role="alert" className="my-3">연결된 문서를 불러오지 못했습니다. <button className="underline" onClick={()=>linkedDocument.refetch()}>다시 시도</button></p>}
 {message&&<p role="status" className="border rounded p-3 my-3 whitespace-pre-wrap">{message}</p>}
 {q.data&&!q.data.configured&&<p>통장 내역의 연결 설정에서 바로빌 {env==='test'?'테스트':'운영'} 정보를 먼저 저장해 주세요.</p>}
 <AdminFold id={`tax-${env}-setup`} title="공급자 정보 · 인증서">
 <p className="text-sm my-2">은행 조회와 같은 바로빌 연결을 사용합니다. 공급자 정보와 공동인증서를 확인한 뒤 발행할 수 있습니다.</p>
 <div className="flex gap-3 flex-wrap my-3"><button disabled={busy||!q.data?.configured} onClick={()=>act(async()=>{const r=await post('/certificate');setCertificate(r.valid?'유효함':'확인 필요');})}>인증서 상태 확인</button><span>{certificate}</span><button disabled={busy||!q.data?.configured} onClick={()=>setup('certificate')}>바로빌 인증서 등록</button></div>
 <h2 className="font-semibold mt-4">공급자 사업자등록 정보</h2><PartyFields prefix="공급자" value={supplier} onChange={setProfile}/><button className="border rounded px-4 py-2" disabled={busy||!q.data?.configured} onClick={()=>act(async()=>{await apiRequest('PUT',base+'/profile',supplier);setMessage('공급자 정보를 저장했습니다.');})}>공급자 정보 저장</button>
 <p className="text-sm mt-3">조회·발행은 기존 매출·비용·미수금에 금액을 추가하지 않습니다. 다른 서비스에서 이미 발행한 건은 중복 발행하지 마세요. 수정·취소는 바로빌에서 원본 상태를 확인하고 진행해 주세요.</p>
 </AdminFold>
 <OrderInvoiceQueue key={env} env={env} supplier={supplier} PartyFields={PartyFields} onDocument={r=>{setSelected(r);setConfirmed(false);}}/>
 <p className="text-sm my-4">이 화면에서 작성하고 바로빌로 발행 요청한 문서의 내용·발행 상태·국세청 전송 상태를 확인합니다.</p>
 <div className="flex gap-3 my-4"><button className="border rounded px-4 py-2" disabled={busy||!q.data?.configured} onClick={()=>setCompose(!compose)}>{compose?'작성 접기':'새 세금계산서 작성'}</button><button onClick={()=>q.refetch()}>목록 새로고침</button></div>
 {compose&&<section className="border rounded p-5 my-4"><h2 className="font-semibold">일반 과세 세금계산서 작성</h2><p className="text-sm my-2">대표자명은 같은 사업자번호로 저장한 최근 문서에서 가져옵니다. 한 번 입력하고 문서를 저장하면 다음에도 자동으로 채워져요. 사업자등록증 기준으로 확인하고 수정할 수 있습니다.</p>
 <label>거래처 <select aria-label="발행 거래처" value={customer} onChange={e=>{setCustomer(e.target.value);const c=customers.data?.find(c=>String(c.id)===e.target.value);setBuyer(c?{...blankParty,corpNum:(c.bizRegNo||'').replace(/\D/g,''),name:c.businessName||'',ceo:q.data?.buyerRepresentatives?.[(c.bizRegNo||'').replace(/\D/g,'')]||'',address:c.defaultAddress||'',contact:c.managerName||'',email:c.taxEmail||c.email||''}:{...blankParty});}}><option value="">직접 입력</option>{(customers.data||[]).filter(c=>c.role==='customer'&&!c.isStore).map(c=><option value={c.id} key={c.id}>{c.businessName}</option>)}</select></label>
 {customers.isError&&<p>거래처를 불러오지 못했습니다. 직접 입력하거나 새로고침해 주세요.</p>}
 <PartyFields prefix="공급받는자" value={buyer} onChange={next=>setBuyer(current=>updateBuyerParty(current,next,q.data?.buyerRepresentatives))}/>
 <div className="flex gap-3 flex-wrap my-3"><label>작성일 <input aria-label="작성일" type="date" value={date} max={today()} onChange={e=>setDate(e.target.value)}/></label><label>구분 <select aria-label="청구·영수 구분" value={purpose} onChange={e=>setPurpose(e.target.value as any)}><option value="1">영수 · 대금 받음</option><option value="2">청구 · 대금 받기 전</option></select></label></div>
 <div className="grid sm:grid-cols-3 gap-3"><label>품목 <input className="border p-2 w-full" aria-label="품목" value={item} maxLength={100} onChange={e=>setItem(e.target.value)}/></label><label>공급가액 <input className="border p-2 w-full" aria-label="공급가액" type="number" min="1" step="1" value={amount} onChange={e=>{setAmount(e.target.value);setTax(String(Math.floor(Number(e.target.value)/10)));}}/></label><label>세액 <input className="border p-2 w-full" aria-label="세액" type="number" min="0" step="1" value={tax} onChange={e=>setTax(e.target.value)}/></label></div>
 <p className="font-semibold my-3">합계 {money(Number(amount)+Number(tax))}원</p><input className="border rounded p-2 w-full" aria-label="비고" placeholder="비고 (선택)" value={remark} maxLength={150} onChange={e=>setRemark(e.target.value)}/>
 <button className="border rounded px-4 py-2 my-3" disabled={busy} onClick={()=>act(async()=>{const d:InvoiceDraft={supplier,buyer,date,item,amount:Number(amount),tax:Number(tax),purpose,remark};const r=await post('/drafts',d);setSelected(r);setConfirmed(false);setCompose(false);})}>저장하고 발행 내용 확인</button></section>}
 {selected?.state==='external'?<section id="tax-invoice-preview" className="border rounded p-4"><p>기존 발행 기록 · 승인번호 {selected.payload.approval}</p><p>사용자가 확인하여 연결한 기록입니다.</p><button onClick={()=>setSelected(null)}>닫기</button></section>:selected&&<section id="tax-invoice-preview" className="border-2 rounded p-5 my-5"><button className="float-right" onClick={()=>setSelected(null)}>닫기</button><h2 className="font-semibold">{env==='production'?'운영 발행':'테스트 발행'} · {states[selected.state]}</h2><p className="my-2">{selected.payload.date} · {selected.payload.purpose==='1'?'영수':'청구'} · {selected.payload.item}</p>
 <div className="grid sm:grid-cols-2 gap-4 my-4">{[['공급자',selected.payload.supplier],['공급받는자',selected.payload.buyer]].map(([label,p]:any)=><div key={label}><h3 className="font-semibold">{label}</h3>{Object.entries(partyLabels).map(([k,l])=><p key={k} className="text-sm">{l}: {p[k]||'—'}</p>)}</div>)}</div>
 <p>공급가액 {money(selected.payload.amount)}원 + 세액 {money(selected.payload.tax)}원 = <strong>{money(selected.payload.amount+selected.payload.tax)}원</strong></p><p>{selected.payload.remark}</p>{selected.payload.lines&&<table className="w-full text-sm my-3"><thead><tr>{['품목','수량','단가','공급가액','세액'].map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{selected.payload.lines.map((l:any,i:number)=><tr key={i}><td>{l.name}<small className="block">{l.description}</small></td><td>{l.qty}</td><td>{l.unitPrice}</td><td>{money(l.amount)}</td><td>{money(l.tax)}</td></tr>)}</tbody></table>}<p className="text-sm my-2">관리번호 {selected.id}</p>
 {selected.error&&<p role="alert">{selected.error}</p>}
 {selected.remote_state&&<p className="my-2">국세청 전송: {ntsStates[selected.remote_state.NTSSendState]||'확인 필요'} · 승인번호 {selected.remote_state.NTSSendKey||'미발급'}</p>}
 {needsReview(selected)&&<div className="admin-finance-review" role="status"><strong>{uncertain(selected.state)?'이 문서의 발행 결과를 먼저 확인하세요.':'발행과 국세청 전송은 별개입니다.'}</strong><p>같은 문서를 다시 만들지 말고 기존 관리번호로 발행·전송 상태를 조회하세요.</p></div>}
 {['draft','rejected'].includes(selected.state)?<><label className="block my-4"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> 공급자·받는 분·금액을 확인했고, 다른 서비스·홈택스 등에 이미 발행한 건이 아닙니다.</label><p className="text-sm my-2">{env==='production'?'발행하면 실제 세금계산서가 생성되고 받는 분에게 이메일이 전송됩니다. 바로빌 이용료가 적용됩니다.':'테스트 환경으로만 발행을 요청합니다.'}</p><button className="bg-slate-800 text-white rounded px-4 py-2" disabled={busy||!confirmed} onClick={()=>act(async()=>{setSelected(await post(`/drafts/${selected.id}/issue`,{confirm:selected.id,duplicateChecked:confirmed}));setConfirmed(false);})}>{busy?'요청 중…':env==='production'?'확인한 내용으로 실제 발행':'테스트 발행'}</button></>:null}
 {selected.state==='draft'&&<button className="border rounded px-3 py-2 ml-3" disabled={busy} onClick={()=>act(async()=>{await post(`/drafts/${selected.id}/discard`);setSelected(null);setMessage('작성을 취소했습니다. 주문 목록을 새로고침하면 다시 선택할 수 있습니다.');})}>발행 전 작성 취소</button>}
 <button className={`border rounded px-4 py-2 mt-3 ${needsReview(selected)?'bg-slate-800 text-white':''}`} disabled={busy} onClick={()=>act(async()=>setSelected(await post(`/drafts/${selected.id}/status`)))}>기존 문서 상태 조회</button></section>}
 <div className="admin-order-results fin-bar"><h2>발행 기록</h2>
 <button className="border rounded px-3 py-2" aria-pressed={onlyNeedsReview} disabled={q.isPending||q.isError} onClick={()=>setOnlyNeedsReview(v=>!v)}>{onlyNeedsReview?"전체 기록 보기":q.isPending||q.isError?"확인 필요만 보기":`확인 필요만 보기 · ${reviewCount}건`}</button>
 </div>
 <ReviewTools active={!!documentSearch || onlyNeedsReview || !!documentState || documentOrder!=="default"}
   info={q.isSuccess ? `전체 ${visibleDocuments.length}건 중 ${listing.length}건 표시` : undefined}
   reset={()=>{setDocumentSearch("");setOnlyNeedsReview(false);setDocumentOrder("default");setDocumentState("")}}>
   <input type="search" aria-label="발행 기록 검색" placeholder="작성일·거래처·품목·금액·상태" value={documentSearch} onChange={e=>setDocumentSearch(e.target.value)}/>
   <ReviewSelect label="발행 기록 상태" value={documentState} change={setDocumentState}
     options={[["","전체 상태"],...Object.entries(states)]}/>
   <ReviewSelect label="발행 기록 정렬" value={documentOrder} change={setDocumentOrder}/>
 </ReviewTools>
 {q.isPending&&<p role="status" className="p-4">발행 기록을 불러오는 중…</p>}<div className="overflow-x-auto"><table className="fin-stack finance-documents w-full text-sm" aria-label="발행 기록"><thead><tr>{['작성일','거래처','품목','합계','상태',''].map((l,i)=><th className="text-left border-b p-3" key={i}>{l}</th>)}</tr></thead><tbody>{listing.map((r:any)=><tr key={r.id}><td data-label="작성일" className="p-3 border-b">{r.payload.date}</td><td data-label="거래처" className="p-3 border-b">{r.payload.buyer.name}</td><td data-label="품목" className="p-3 border-b">{r.payload.item}</td><td data-label="합계" className="p-3 border-b">{money(r.payload.amount+r.payload.tax)}원</td><td data-label="상태" className="p-3 border-b">{states[r.state]}{r.remote_state?.NTSSendState&&<small className="block text-muted-foreground">국세청 · {ntsStates[r.remote_state.NTSSendState]||'확인 필요'}</small>}</td><td data-label="관리" className="p-3 border-b"><button onClick={()=>{setSelected(r);setConfirmed(false);}}>{needsReview(r)?'상태 확인':'내용 보기'}</button></td></tr>)}</tbody></table>{q.data&&listing.length===0&&<p className="p-4">{documentSearch.trim()?'검색 조건에 맞는 문서가 없습니다.':onlyNeedsReview?'확인이 필요한 문서가 없습니다.':'이 환경에서 작성한 문서가 없습니다.'}</p>}</div>
 </>;
}
