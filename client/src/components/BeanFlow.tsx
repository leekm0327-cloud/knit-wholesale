import {useRef, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ArrowRight, Check, ChevronDown, Copy, Send, Settings2, Share2} from 'lucide-react';
import {useAuth} from '@/lib/auth';
import {apiRequest, queryClient} from '@/lib/queryClient';
import {errMsg, won} from '@/lib/format';
import {smsFailed, type BeanEntry, type BeanHandoff, type BeanOverview, type BeanStage} from '@shared/bean-flow';
import './bean-flow.css';

const base='/api/admin/bean-flow';
const status:Record<BeanStage,string>={
  waiting:'자동 확정 대기',ready:'카톡 전송 대기',shared:'발행 확인 중',complete:'처리 완료',review:'확인 필요',stopped:'중지',
};
const taxes:Record<string,string>={
  unissued:'미발행',draft:'발행 준비',sending:'발행 중',issued:'발행 완료',external:'기존 발행 연결',
  unknown:'발행 결과 확인 필요',rejected:'발행 실패',changed:'주문 변경 확인 필요',excluded:'발행 대상 제외',
};
const label=(job:BeanEntry)=>job.problem ? '확인 필요' : status[job.stage];
const serial=(job:BeanEntry)=>job.day.slice(5).replace('-','/')+' · '+job.sequence+'번';

export function BeanOverviewPanel() {
  const {user}=useAuth();
  const owner=user?.role==='admin' && user.adminRole==='owner';
  const {data,isError,refetch}=useQuery<BeanOverview>({
    queryKey:[base],enabled:owner,staleTime:0,refetchInterval:q=>q.state.data?.enabled?7000:false,
    refetchOnWindowFocus:'always',
  });
  const [settings,setSettings]=useState(false);
  const [more,setMore]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(!owner)return null;
  if(isError)return <button className="text-sm underline" onClick={()=>refetch()}>원두 자동 처리 상태 다시 불러오기</button>;
  if(!data)return null;
  const toggle=async()=>{
    if(!window.confirm(data.enabled
      ?'자동 처리를 중지할까요? 확정 대기 주문은 수동 처리로 전환됩니다. 이미 시작한 발행은 취소되지 않습니다.'
      :'지금부터 새로 접수되는 거래처 원두 주문을 30초 안에 확정합니다. 단톡방 전송 완료를 확인하면 계좌이체·후불 주문 전액을 건별 영수로 발행합니다. 시작할까요?'))return;
    setBusy(true);setError('');
    try {
      const result=await apiRequest('PUT',base,{enabled:!data.enabled,version:data.version,confirmed:true});
      queryClient.setQueryData([base],await result.json());
      setSettings(false);
    }catch(e){setError(errMsg(e));await refetch();}
    finally{setBusy(false);}
  };
  const pending=data.entries.filter(j=>j.stage!=='complete');
  const rows=more?data.entries:pending.slice(0,3);
  return <section className="bean-work no-print" aria-label="원두 주문 자동 처리">
    <div className="bf-head">
      <div className="bf-row"><strong>원두 주문 자동 처리</strong>
        <span className={data.enabled?'bf-ok':'bf-tag'}>{data.enabled?'사용 중':'꺼짐'}</span>
        {data.openCount>0&&<span>대기 {data.openCount}건</span>}</div>
      <button className="bf-link" type="button" onClick={()=>setSettings(v=>!v)} aria-expanded={settings}><Settings2 size={15}/> 설정</button>
    </div>
    {settings&&<div className="bf-config">
      <p>새로 들어오는 거래처 원두 주문을 접수 후 약 25초에 확정해요. 기존 주문과 샘플, 매장·직원 주문은 그대로 둬요.</p>
      <p>클라리멘토 단톡방에 직접 공유하고 전송 완료를 확인하면 계좌이체·후불 주문은 전체 금액으로 영수 세금계산서를 발행해요. 입금 상태는 그대로 유지돼요.</p>
      <p>{data.smsEnding?'완료 문자 수신 번호 끝자리 '+data.smsEnding:'완료 문자를 받으려면 대표 수신 번호 한 개와 발송 설정을 확인해 주세요.'} <a href="#/admin/alimtalk">발송 설정</a></p>
      <button className="bf-button bf-main" onClick={toggle} disabled={busy}>{data.enabled?'자동 처리 중지':'새 주문부터 시작'}</button>
      {error&&<p className="bf-warn" role="alert">{error}</p>}
    </div>}
    {rows.length>0&&<div className="bf-list">
      {rows.map(j=><a key={j.id} href={'#/admin/orders/'+j.id}>
        <span>{serial(j)}</span><strong>{j.name}</strong><span>{label(j)} <ArrowRight size={14}/></span>
      </a>)}
    </div>}
    {data.entries.length>0&&<button className="bf-link bf-more" type="button" aria-expanded={more} onClick={()=>setMore(v=>!v)}>
      {more?'접기':'처리 내역 보기'} <ChevronDown size={15}/>
    </button>}
  </section>;
}

export function useBeanHandoff(id?:string) {
  return useQuery<{job:BeanHandoff|null}>({
    queryKey:[base,id],enabled:!!id,staleTime:0,refetchOnWindowFocus:'always',
    refetchInterval:q=>{
      const stage=q.state.data?.job?.stage;
      return stage==='waiting'?1500:stage==='shared'||stage==='ready'?8000:false;
    },
  });
}

export function BeanHandoffPanel({job,copy}:{job:BeanHandoff;copy:(text:string)=>Promise<void>}) {
  const [review,setReview]=useState('');
  const [copied,setCopied]=useState('');
  const [checked,setChecked]=useState(false);
  const [smsResult,setSmsResult]=useState('');
  const [correction,setCorrection]=useState<string|null>(null);
  const [confirmSms,setConfirmSms]=useState(false);
  const [confirmFinish,setConfirmFinish]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const changed=(review && review!==job.revision)||(copied && copied!==job.text);
  const invoice=job.issue;
  const reuse=!!invoice && job.tax==='draft';
  const ready=job.stage==='ready';
  const final=job.stage==='complete';
  const taxLink='?environment=production&order='+job.id+'#/admin/tax-invoices';
  const smsAction=async(correct:boolean)=>{
    if(lock.current||(correct&&(!correction||!confirmSms||job.sms!=='rejected')))return;
    lock.current=true;setBusy(true);setError('');setSmsResult('');setCorrection(null);setConfirmSms(false);
    try {
      const path=base+'/'+job.id;
      const res=correct?await apiRequest('POST',path+'/sms-correction',{correction,confirmed:true})
        :await apiRequest('POST',path+'/sms-status',{});
      const data=await res.json();
      queryClient.setQueryData([base,String(job.id)],{job:data.job});
      setSmsResult(data.result||'');
      setCorrection(data.correction||null);
    }catch(e){setError(errMsg(e));}
    finally{
      await Promise.all([base,'/api/admin/alimtalk','/api/admin/operations/tasks']
        .map(key=>queryClient.invalidateQueries({queryKey:[key]})));
      lock.current=false;setBusy(false);
    }
  };
  const finish=async()=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setSmsResult('');setCorrection(null);
    try {
      const res=await apiRequest('POST',base+'/'+job.id+'/finish-without-sms',{confirmed:true});
      queryClient.setQueryData([base,String(job.id)],await res.json());
    }catch(e){setError(errMsg(e));}
    finally{
      setConfirmFinish(false);
      await queryClient.invalidateQueries({queryKey:[base]});
      lock.current=false;setBusy(false);
    }
  };
  const share=async()=>{
    setError('');
    try {await navigator.share({text:job.text});setCopied(job.text);}
    catch(e){if((e as Error).name!=='AbortError')setError('공유 창을 열 수 없어요. 발주문을 복사해 주세요.');}
  };
  const submit=async()=>{
    if(lock.current||!checked||changed||!job.canShare||review!==job.revision)return;
    setError('');lock.current=true;setBusy(true);
    try {
      const res=await apiRequest('POST',base+'/'+job.id+'/shared',{sent:true,issue:!!invoice,revision:review});
      queryClient.setQueryData([base,String(job.id)],await res.json());
    }catch(e){setError(errMsg(e));}
    finally{
      setReview('');setChecked(false);
      await Promise.all([base,'/api/admin/tax-invoices/production','/api/admin/tax-invoices/production/orders','/api/admin/operations/tasks']
        .map(key=>queryClient.invalidateQueries({queryKey:[key]})));
      lock.current=false;setBusy(false);
    }
  };

  return <section className="bean-work no-print" aria-label="클라리멘토 발주">
    <div className="bf-head">
      <div className="bf-row"><strong>클라리멘토 발주</strong><span>{serial(job)}</span></div>
      <span className={job.problem?'bf-warn':'bf-ok'} aria-live="polite">{label(job)}</span>
    </div>
    {job.stage==='waiting'&&<p>접수 후 약 25초에 확정돼요. 먼저 수동으로 처리하면 자동 처리가 중지돼요.</p>}
    {job.problem&&<p className="bf-warn">{job.problem}</p>}
    {ready&&job.text&&<>
      <pre className="bf-text">{job.text}</pre>
      <div className="bf-actions">
        <button type="button" className="bf-button bf-main" data-testid="button-copy-kakao" disabled={busy} onClick={()=>{
          setCopied(job.text);setReview('');setChecked(false);setError('');void copy(job.text);
        }}><Copy size={16}/> 발주문 복사</button>
        {typeof navigator.share==='function'&&<button className="bf-button" type="button" disabled={busy} onClick={share}><Share2 size={16}/> 공유</button>}
        {job.canShare&&!review&&<button className="bf-button" type="button" disabled={busy||!!changed} onClick={()=>{setReview(job.revision);setChecked(false);}}>
          <Send size={15}/> 전송 완료</button>}
      </div>
      <p>{job.canShare?'단톡방에 직접 보낸 뒤 전송 완료를 눌러 주세요.':job.problem?'확인할 항목을 먼저 처리해 주세요.':'단톡방에 보낸 뒤 소유자가 전송 완료를 확인해 주세요.'}
        {job.excludedCount>0&&' 원두 외 '+job.excludedCount+'개 품목은 발주문에서 뺐어요.'}</p>
      {changed&&<p className="bf-warn" role="alert">처리 내용이 바뀌었어요. 최신 발주문을 복사하고 보낸 내용과 대조해 주세요.</p>}
    </>}
    {job.sharedAt&&<div className="bf-row">
      <Check size={16}/> 카톡 전송 확인됨
      {job.sms==='delivered'?' · 완료 문자 발송됨(솔라피 기준)':job.sms==='accepted'?' · 완료 문자 접수됨':job.sms==='sending'?' · 문자 접수 중':final&&smsFailed(job.sms)?' · 완료 문자 없이 처리함':''}
      {job.tax&&['accepted','unknown','delivered','rejected'].includes(job.sms)&&!(final&&smsFailed(job.sms))&&
        <button type="button" className="bf-link" disabled={busy} onClick={()=>smsAction(false)}>{busy?'확인 중…':'문자 결과 조회'}</button>}
    </div>}
    {smsResult&&<p role="status" className="whitespace-pre-line">{smsResult}</p>}
    {smsResult.includes('(4000)')&&<p>발송 완료로 표시된 문자가 보이지 않으면 문자 앱과 통신사의 스팸함을 확인해 주세요.</p>}
    {job.tax&&job.sms==='rejected'&&correction&&job.smsEnding&&(
      confirmSms?<div className="bf-review">
        <p>끝자리 {job.smsEnding}로 ‘니트커피 주문 처리 완료’ 장문 문자 1건을 보내요. 문자 요금이 발생해요.
          주문 접수 문자와 세금계산서는 다시 보내지 않아요.</p>
        <div className="bf-actions">
          <button type="button" className="bf-button bf-main" disabled={busy} onClick={()=>smsAction(true)}>완료 문자 1건 발송</button>
          <button type="button" className="bf-button" disabled={busy} onClick={()=>setConfirmSms(false)}>취소</button>
        </div>
      </div>:<button type="button" className="bf-link" disabled={busy} onClick={()=>setConfirmSms(true)}>제목 보완 후 발송 검토</button>
    )}
    {['issued','external'].includes(job.tax)&&job.sharedAt&&job.stage==='review'&&smsFailed(job.sms)&&(
      confirmFinish?<div className="bf-review">
        <p>완료 문자를 보내지 않고 이 주문을 처리 완료로 끝내요. 주문, 금액, 세금계산서는 바뀌지 않고 처리 기록에 남아요.</p>
        <div className="bf-actions">
          <button type="button" className="bf-button bf-main" disabled={busy} onClick={finish}>{busy?'처리 중…':'문자 없이 완료'}</button>
          <button type="button" className="bf-button" disabled={busy} onClick={()=>setConfirmFinish(false)}>취소</button>
        </div>
      </div>:<div className="bf-actions"><button type="button" className="bf-button" disabled={busy} onClick={()=>setConfirmFinish(true)}>문자 없이 완료</button></div>
    )}
    {job.tax&&job.stage!=='waiting'&&<div className="bf-tax">
      <div className="bf-head"><strong>{reuse?'기존 영수 문서 확인':invoice?'영수 세금계산서':'세금계산서 · '+(taxes[job.tax]||job.tax)}</strong>
        <strong>{won(job.amount)}</strong></div>
      {invoice?<p>{invoice.method==='deferred'?'후불':'계좌이체'} · 전체 주문 금액, 부가세 포함 · {reuse?'바로빌 조회 후 미발행일 때만 기존 문서로 발행':'전송 확인 후 발행'}</p>
        :!final&&<p>{job.taxNote|| (job.tax==='unknown'?'발행 결과를 조회해 주세요. 자동으로 다시 발행하지 않아요.':'')} <a href={taxLink}>세금계산서 보기</a></p>}
      {job.canShare&&review&&!changed&&<div className="bf-review">
        {invoice?<><p><strong>{invoice.name}</strong> · {invoice.corpNum} · 대표 {invoice.ceo}<br/>{invoice.email} · 작성일 {invoice.date}</p>
          {invoice.lines.map((l,i)=><div className="bf-head" key={i}><span>{l.name} × {l.qty}</span><span>{won(l.amount)}</span></div>)}
          {invoice.discount>0&&<div className="bf-head"><span>주문 할인</span><span>{won(-invoice.discount)}</span></div>}
          <p>공급가액 {won(invoice.supply)} · 부가세 {won(invoice.vat)}</p>
          <p>{reuse?'이미 발행했다면 건너뛰고, 상태가 불확실하면 보류해요. ':''}발행 시 거래처에 이메일로 보내요. 입금 상태는 바뀌지 않아요.</p>
        </>:<p>전송 사실만 기록해요. 새 세금계산서는 발행하지 않아요.</p>}
        <p>{job.smsEnding?'발행 확인 후 끝자리 '+job.smsEnding+'로 완료 문자를 보내요.':'완료 문자 발송 설정을 확인해 주세요.'}</p>
        <label><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/>
          {invoice?'단톡방에 전송했고 발행 내용과 중복 여부를 확인했어요.':'단톡방에 발주문을 보냈어요.'}</label>
        <div className="bf-actions">
          <button type="button" className="bf-button bf-main" disabled={!checked||busy} onClick={submit}>
            {busy?'처리 중…':reuse?'전송 완료 · 기존 문서 발행':invoice?'전송 완료 · 영수 발행':'전송 완료만 기록'}</button>
          <button type="button" className="bf-button" disabled={busy} onClick={()=>setReview('')}>닫기</button>
        </div>
      </div>}
    </div>}
    {error&&<p className="bf-warn" role="alert">{error}</p>}
  </section>;
}
