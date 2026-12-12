import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/lib/auth';
import {apiRequest} from '@/lib/queryClient';
import {errMsg} from '@/lib/format';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {defaultShiftTypes,visibleShiftTypes,type ShiftType} from '@shared/shift-types';
export function useShiftTypes(admin=true,shifts:{position:string}[]=[],enabled=true){
 const q=useQuery<{types:ShiftType[];version:number}>({
   queryKey:[admin?'/api/admin/staff/shift-types':'/api/staff/shift-types'],
   enabled, staleTime: 60_000, refetchOnWindowFocus: true,
 });
 const types = q.data?.types ?? defaultShiftTypes;
 function label(id: string) {
   const name = types.find(t => t.id === id)?.label;
   // Disabled shifts can still have assignments. Keep the original ID for edits only.
   if (name && name !== id) return name;
   return !id || /^Shift_/i.test(id) ? "근무" : id;
 }
 // Calendar rows and stored change alerts contain times and IDs in one string.
 // Only use this for structured shift text, never for a person's name or message.
 function formatShiftText(text: string) {
   return text.replace(/(^|\s)([A-Za-z][A-Za-z0-9_-]{0,49})(?=\s|$)/g,
     (_, prefix: string, id: string) => prefix + label(id));
 }
 return {...q,types,visible:visibleShiftTypes(types,shifts),label,formatShiftText};
}
export default function ShiftTypesEditor(){
 const {user}=useAuth(),q=useShiftTypes(),qc=useQueryClient();
 const [draft,setDraft]=useState<ShiftType[]|null>(null),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 if(user?.adminRole!=='owner')return null;
 const edit=(id:string,patch:Partial<ShiftType>)=>setDraft(rows=>rows!.map(t=>t.id===id?{...t,...patch}:t));
 async function save(){setBusy(true);setMessage('');try{await apiRequest('PUT','/api/admin/staff/shift-types',{types:draft,version});await qc.invalidateQueries({predicate:q=>String(q.queryKey[0]).includes('/staff/')});setDraft(null);setMessage('시프트와 주중·주말 시간을 저장했습니다.');}catch(e){setMessage(errMsg(e));}finally{setBusy(false);}}
 return <details className="roster-settings roster-types"><summary className="cursor-pointer text-sm font-medium">시프트 관리 · 이름·개수·주중/주말 시간</summary><p className="my-3 text-sm">주말 시간은 토·일요일과 등록된 공휴일에 적용됩니다. 시간 변경은 오늘 이후 기본 시간에 적용되며, 날짜별로 지정한 시간은 유지합니다. 지난 근무 기록과 급여 계약은 변경하지 않습니다.</p>
 {q.isError&&<p role="alert">시프트 설정을 불러오지 못했습니다.</p>}
 {!draft?<><div className="roster-presets">
   {q.types.map(t => <div key={t.id}>
     <b>{q.label(t.id)}<small>{t.enabled ? '사용 중' : '사용 중지'}</small></b>
     <span>주중 {t.weekday.start}–{t.weekday.end}</span>
     <span>주말 {t.weekend.start}–{t.weekend.end}</span>
   </div>)}
 </div><Button className="mt-3" disabled={!q.data} onClick={()=>{setDraft(structuredClone(q.types));setVersion(q.data!.version);setMessage('');}}>시프트 설정 수정</Button></>:<fieldset disabled={busy} className="space-y-4">{draft.map((t,index)=>{
  const fieldName = t.label.trim() || (index+1)+"번 시프트";
  return <div key={t.id} className="roster-type"><div className="roster-type-main"><label>조 이름<Input aria-label={`${fieldName} 이름`} className="w-40" value={t.label} onChange={e=>edit(t.id,{label:e.target.value})}/></label><label className="text-sm"><input type="checkbox" checked={t.enabled} onChange={e=>edit(t.id,{enabled:e.target.checked})}/> 사용</label><label>알림 역할<select aria-label={`${fieldName} 알림 역할`} className="border rounded p-2" value={t.role} onChange={e=>edit(t.id,{role:e.target.value as ShiftType['role']})}><option value="none">출퇴근 알림만</option><option value="recipe">레시피 기록 확인</option><option value="production">생산량 기록 확인</option><option value="waste">폐기량 기록 확인</option></select></label></div><div className="roster-sessions">{(['weekday','weekend'] as const).map(day=><div key={day} className="roster-pair">
    <p>{day==='weekday'?'주중':'주말·공휴일'}</p>{(['start','end'] as const).map(side=><label key={side}>{side==='start'?'시작':'종료'}<Input aria-label={`${fieldName} ${day==="weekday"?"주중":"주말"} ${side==="start"?"시작":"종료"}`} className="w-28 min-w-0 sm:w-32" type="time" value={t[day][side]} onInput={e=>edit(t.id,{[day]:{...t[day],[side]:e.currentTarget.value}})} onChange={e=>edit(t.id,{[day]:{...t[day],[side]:e.target.value}})}/></label>)}</div>)}</div></div>;
 })}<p className="text-xs text-muted-foreground">‘사용’을 끄면 새 배정에서 제외됩니다. 이미 배정된 근무는 남으므로 필요하면 근무표에서 비워 주세요.</p><div className="roster-actions"><Button variant="outline" disabled={draft.length>=30} onClick={()=>setDraft([...draft,{...structuredClone(defaultShiftTypes[4]),id:'Shift_'+crypto.randomUUID().replaceAll('-',''),label:'새 시프트'}])}>시프트 추가</Button><Button onClick={save}>설정 저장</Button><Button variant="ghost" onClick={()=>setDraft(null)}>취소</Button></div></fieldset>}{message&&<p role="status" className="mt-3 text-sm">{message}</p>}</details>;
}
