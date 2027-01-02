import { ShiftChoice } from "./ScheduleWeek";
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useShiftTypes } from './ShiftTypesEditor';
import { useTodayTarget, useTodayScroll } from '@/lib/today-target';
import { apiRequest, queryClient } from '@/lib/queryClient';
import { useAuth } from '@/lib/auth';
import { useStaff } from '@/components/StaffLayout';
import { type Shift } from '@shared/schema';
import { errMsg } from '@/lib/format';

type Person = { id: number; name: string };
type ChangeRequest = {
  id: number; staff_id: number; staff_name: string; before_json: string; after_json: string; reason: string;
  status: 'pending'|'approved'|'rejected'|'cancelled'; admin_memo: string;
  swap_shift_id?: number|null; swap_staff_id?: number|null; swap_confirmed_at?: number|null;
};
type Before = { work_date: string; position: string; start_time: string; end_time: string };
type After = { workDate: string; position: string; startTime: string; endTime: string; partnerName?: string; partnerBefore?: Before };
const button = 'border rounded px-3 py-2';
const select = 'border rounded p-2 w-full';
const emptyForm = { shiftId:0, workDate:'', position:'Open', startTime:'', endTime:'', reason:'' };

export function ScheduleRequests({admin=false,shifts=[],staff=[]}:{admin?:boolean;shifts?:Shift[];staff?:Person[]}) {
  const shiftConfig=useShiftTypes(admin,shifts),slotLabel=shiftConfig.label;
  const todayTarget=useTodayTarget('schedule');
  const {user}=useAuth(),{data:me}=useStaff();
  const allowed=!admin||(user as any)?.adminRole==='owner';
  const url=admin?'/api/admin/staff/schedule-requests':'/api/staff/schedule-requests';
  const {data=[],isError}=useQuery<ChangeRequest[]>({queryKey:[url],enabled:allowed,refetchInterval:30000,staleTime:0});
  const [mode,setMode]=useState<'move'|'swap'|null>(null);
  const [form,setForm]=useState(emptyForm),[partner,setPartner]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [memos,setMemos]=useState<Record<number,string>>({});
  const currentDate=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const endDate=new Date(Date.now()+9*3600000+60*86400000).toISOString().slice(0,10);
  const rangeUrl=`/api/staff/shifts?from=${currentDate}&to=${endDate}`;
  const upcoming=useQuery<{shifts:Shift[];staff:Person[]}>({queryKey:[rangeUrl],enabled:!admin&&mode==='swap',staleTime:0});
  const visibleShifts=mode==='swap'?upcoming.data?.shifts??[]:shifts;
  const mine=visibleShifts.filter(s=>s.staffId===me?.id&&s.workDate>=currentDate);
  const names=new Map((upcoming.data?.staff??staff).map(p=>[p.id,p.name]));
  const other=visibleShifts.filter(s=>s.staffId!==me?.id&&s.workDate>=currentDate&&names.has(s.staffId));
  const pick=(id:number)=>{const s=mine.find(s=>s.id===id);setForm(s?{...form,shiftId:s.id,workDate:s.workDate,position:s.position,startTime:s.startTime,endTime:s.endTime}:{...form,shiftId:0});};
  const selectedOther=other.find(s=>s.id===partner);
  const myShift=mine.find(s=>s.id===form.shiftId);
  const validMine=!!myShift;
  const snapshot=(s:Shift)=>({staffId:s.staffId,workDate:s.workDate,position:s.position,startTime:s.startTime,endTime:s.endTime});
  const open=(type:'move'|'swap')=>{setMode(mode===type?null:type);setForm(emptyForm);setPartner(0);setError('');setNotice('');};
  const times = (start: string, end: string) => start && end ? `${start}–${end}` : "조별 기본 시간";
  const shortDate=(d:string)=>`${Number(d.slice(5,7))}/${Number(d.slice(8))} ${'일월화수목금토'[new Date(d+'T00:00:00Z').getUTCDay()]}`;
  const savedShift=(s:Before)=>admin?`${shortDate(s.work_date)} ${slotLabel(s.position)}${s.start_time&&s.end_time?` ${s.start_time}–${s.end_time}`:''}`:`${s.work_date} · ${slotLabel(s.position)} ${times(s.start_time,s.end_time)}`;
  const liveShift=(s:Shift)=>`${s.workDate} · ${slotLabel(s.position)} ${times(s.startTime,s.endTime)}`;
  async function act(method:string,path:string,p?:unknown,message='처리했습니다.'){
    setBusy(true);setError('');setNotice('');
    try {
      await apiRequest(method,path,p);
      setMode(null);setNotice(message);
      await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).includes('/staff/')||String(q.queryKey[0]).includes('today-tasks')});
    } catch(e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  }
  useTodayScroll(`schedule-task-${todayTarget?.id}`,admin&&!!todayTarget?.id&&data.length>0);
  if(!allowed)return null;
  const pending=data.filter(r=>r.status==='pending');
  // 지난 근무는 서버가 승인을 받지 않으므로 관리자 화면에서는 접어 두고 반려만 받는다.
  const isPast=(r:ChangeRequest)=>{
    const before=JSON.parse(r.before_json) as Before,after=JSON.parse(r.after_json) as After;
    return admin&&(before.work_date<currentDate||(after.partnerBefore?.work_date??after.workDate)<currentDate);
  };
  const past=pending.filter(isPast),open_=pending.filter(r=>!isPast(r));
  const card=(r:ChangeRequest)=>{
      const before=JSON.parse(r.before_json) as Before,after=JSON.parse(r.after_json) as After;
      const swap=!!r.swap_shift_id, incoming=r.swap_staff_id===me?.id;
      const change = (name: string | undefined, current: Before, next: Before) => admin ? (
        <p className="month-change">{name && <span>{name}</span>}{savedShift(current)} → <b>{savedShift(next)}</b></p>
      ) : (
        <div className="roster-change">
          {name && <strong>{name}</strong>}
          <p><span>현재</span>{savedShift(current)}</p>
          <p><span>변경 후</span>{savedShift(next)}</p>
        </div>
      );
      const report = swap && after.partnerBefore
        ? <>{change(r.staff_name, before, after.partnerBefore)}{change(after.partnerName, after.partnerBefore, before)}</>
        : change(undefined, before, {work_date:after.workDate, position:after.position, start_time:after.startTime, end_time:after.endTime});
      return <div key={r.id} id={`schedule-task-${r.id}`} tabIndex={-1} className={`border-t pt-3 space-y-2 [overflow-wrap:anywhere] ${todayTarget?.id===r.id?'today-target':''}`}>
        <b>{swap?`맞교대 · ${r.staff_name} ↔ ${after.partnerName}`:r.staff_name}</b>{report}
        {r.reason&&<p className="whitespace-pre-wrap">{r.reason}</p>}
        {swap&&<p className="text-sm text-muted-foreground">{r.swap_confirmed_at?'소유자 승인 대기':'상대 직원 동의 대기'}</p>}
        {admin?<>
          <input aria-label={`${r.staff_name} 처리 메모`} placeholder="승인·반려 메모" value={memos[r.id]||''} onChange={e=>setMemos({...memos,[r.id]:e.target.value})} className="border p-2 w-full"/>
          <div className="flex flex-wrap gap-2">
            {!isPast(r)&&<button disabled={busy||(swap&&!r.swap_confirmed_at)} className={`${button} month-primary disabled:opacity-50`} onClick={()=>act('PATCH',`${url}/${r.id}`,{status:'approved',memo:memos[r.id]||''},swap?'두 사람의 근무를 맞바꿨어요.':'근무표에 반영했어요.')}>승인</button>}
            <button disabled={busy} className={button} onClick={()=>act('PATCH',`${url}/${r.id}`,{status:'rejected',memo:memos[r.id]||''})}>반려</button>
          </div>
        </>:swap&&incoming&&!r.swap_confirmed_at?<div className="flex flex-wrap gap-2">
          <button disabled={busy} className={button} onClick={()=>act('PATCH',`${url}/${r.id}/swap-response`,{accept:true},'맞교대에 동의했어요. 소유자 승인을 기다립니다.')}>맞교대 동의</button>
          <button disabled={busy} className={button} onClick={()=>act('PATCH',`${url}/${r.id}/swap-response`,{accept:false},'맞교대 요청을 거절했어요.')}>거절</button>
        </div>:r.staff_id===me?.id?<button disabled={busy} className={button} onClick={()=>act('DELETE',`${url}/${r.id}`)}>신청 취소</button>:null}
      </div>;
    };
  return <section className="roster-requests my-4 space-y-3">
    <div className="roster-request-head">
      <h2 className="font-semibold">{admin?`신청 ${open_.length}건`:<>근무 변경·맞교대 {pending.length>0?`· 대기 ${pending.length}건`:''}</>}</h2>
      {!admin&&<div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={mode==='move'} className={button} onClick={()=>open('move')}>근무 변경 신청</button>
        <button type="button" aria-expanded={mode==='swap'} className={button} onClick={()=>open('swap')}>맞교대 신청</button>
      </div>}
    </div>
    {!mode && !admin && <p className="roster-hint">빈 근무로 옮기려면 근무 변경을, 두 직원이 서로 바꾸려면 맞교대를 선택해 주세요.</p>}
    {mode === 'move' && <p className="roster-hint">빈 근무로 옮길 날짜와 조, 시작·종료 시간을 입력해 주세요.</p>}
    {mode === 'swap' && <p className="roster-hint">상대 직원이 동의하고 소유자가 승인하면 두 근무가 함께 바뀝니다.</p>}
    {isError&&<p role="alert">신청 목록을 불러오지 못했습니다.</p>}
    {error&&<p role="alert" className="text-red-600">{error}</p>}
    {notice&&<p role="status" className="text-sm">{notice}</p>}
    {mode&&!admin&&<form className="roster-request-form" onSubmit={e=>{
      e.preventDefault();
      if(!myShift)return;
      if(mode==='swap'){
        if(!selectedOther)return;
        void act('POST',url,{kind:'swap',shiftId:form.shiftId,partnerShiftId:partner,expectedMine:snapshot(myShift),expectedPartner:snapshot(selectedOther),reason:form.reason},'맞교대를 신청했어요. 상대 직원의 동의를 기다립니다.');
      }else void act('POST',url,form,'변경을 신청했어요. 소유자의 승인을 기다립니다.');
    }}>
      <label>내 근무<ShiftChoice text={myShift && liveShift(myShift)}><select className={select} required value={validMine?form.shiftId:''} onChange={e=>pick(Number(e.target.value))}>
        <option value="">내 근무 선택</option>{mine.map(s=><option key={s.id} value={s.id}>{liveShift(s)}</option>)}
      </select></ShiftChoice></label>
      {mode==='swap'?<>
        <label>상대 직원의 근무<ShiftChoice text={selectedOther && `${names.get(selectedOther.staffId)} · ${liveShift(selectedOther)}`}><select className={select} required value={selectedOther?partner:''} onChange={e=>setPartner(Number(e.target.value))}>
          <option value="">상대 직원 근무 선택</option>{other.map(s=><option key={s.id} value={s.id}>{names.get(s.staffId)} · {liveShift(s)}</option>)}
        </select></ShiftChoice></label>
        {selectedOther && myShift && (
          <div className="roster-change roster-swap-preview" aria-live="polite">
            <b>승인 후 근무</b>
            <p><span>나</span>{liveShift(selectedOther)}</p>
            <p><span>{names.get(selectedOther.staffId)}</span>{liveShift(myShift)}</p>
          </div>
        )}
        {upcoming.isLoading?<p role="status" className="text-sm">예정 근무를 불러오는 중이에요.</p>:upcoming.isError?<p role="alert">예정 근무를 불러오지 못했어요.</p>:!other.length&&<p className="text-sm">오늘부터 60일 동안 선택할 상대 근무가 없어요.</p>}
      </>:<>
        <div className="roster-pair roster-date">
          <label>변경할 날짜<input type="date" min={currentDate} required value={form.workDate} onChange={e=>setForm({...form,workDate:e.target.value})} className="border p-2 block"/></label>
          <label>변경할 조<ShiftChoice text={shiftConfig.types.find(t => t.enabled && t.id === form.position)?.label}><select value={form.position} onChange={e=>setForm({...form,position:e.target.value})} className="border p-2 ml-2">{shiftConfig.types.filter(t=>t.enabled).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></ShiftChoice></label>
        </div>
        <div className="roster-pair"><label>시작<input type="time" required value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})} className="border p-2 block"/></label><label>종료<input type="time" required value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})} className="border p-2 block"/></label></div>
      </>}
      <label>{mode==='swap'?'상대 직원과 소유자에게 남길 메모 (선택)':'신청 사유'}<textarea required={mode==='move'} maxLength={1000} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})} className={select}/></label>
      <button disabled={busy||!validMine||(mode==='swap'&&!selectedOther)} className="roster-submit disabled:opacity-50">{mode==='swap'?'맞교대 요청':'승인 요청'}</button>
    </form>}
    {!mode && !open_.length && <p className="roster-hint">대기 중인 신청이 없습니다.</p>}
    {open_.map(card)}
    {past.length>0&&<details className="roster-past" open={past.some(r=>r.id===todayTarget?.id)||undefined}>
      <summary>지난 날짜 신청 {past.length}건</summary>
      <p className="roster-hint">근무일이 지나 승인할 수 없습니다. 반려하면 목록에서 사라집니다.</p>
      {past.map(card)}
    </details>}
    <details><summary>처리 이력</summary>{!data.some(r=>r.status!=='pending') && !isError && <p className="roster-hint">처리된 신청이 없습니다.</p>}{data.filter(r=>r.status!=='pending').map(r=>{
      const after=JSON.parse(r.after_json) as After;
      return <p key={r.id} className="py-2">{r.staff_name}{r.swap_shift_id?` ↔ ${after.partnerName} · 맞교대`:' · 근무 변경'} · {after.partnerBefore?.work_date??after.workDate} · {({approved:'승인',rejected:'반려',cancelled:'취소'} as const)[r.status as 'approved'|'rejected'|'cancelled']} {r.admin_memo}</p>;
    })}</details>
  </section>;
}


export function ScheduleLeaveNotice({admin=false,from,to,staff}:{admin?:boolean;from:string;to:string;staff:{id:number;name:string}[]}) {
 const {data=[]}=useQuery<{staffId:number;date:string;halfDay:boolean}[]>({queryKey:[`/api/${admin?'admin/':''}staff/leave/days?from=${from}&to=${to}`],refetchInterval:30000});
 if(!data.length)return null;
 return <section className="roster-leave"><h2 className="font-semibold">승인된 연차 · 반차</h2><div className="flex flex-wrap gap-2 mt-2">{data.map(r=><span className="rounded bg-amber-50 p-2 text-sm" key={`${r.staffId}-${r.date}`}>{r.date} · {staff.find(s=>s.id===r.staffId)?.name||'직원'} · {r.halfDay?'반차':'연차'}</span>)}</div></section>;
}
