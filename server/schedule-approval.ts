import {assertShiftType} from './shift-types';
import type { Express, RequestHandler } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(v+'T00:00:00Z'); return Number.isFinite(+d) && d.toISOString().slice(0,10) === v; }, '날짜를 확인해 주세요.');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const proposal = z.object({shiftId:z.number().int().positive(),workDate:day,position:z.string().min(1).max(50),startTime:time,endTime:time,reason:z.string().trim().min(1).max(1000)}).refine(p=>p.startTime<p.endTime,'종료 시간은 시작 시간 이후여야 합니다.');
const today = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10);
export function initScheduleApproval(db:Database.Database) {
 db.exec(`CREATE TABLE IF NOT EXISTS schedule_change_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,staff_id INTEGER NOT NULL,staff_name TEXT NOT NULL,shift_id INTEGER NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',decided_by TEXT NOT NULL DEFAULT '',admin_memo TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,decided_at INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS schedule_pending_shift ON schedule_change_requests(shift_id) WHERE status='pending';
 CREATE TABLE IF NOT EXISTS leave_schedule_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,leave_id INTEGER NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,created_at INTEGER NOT NULL);`);
 db.transaction(()=>{
  const columns = new Set((db.prepare('PRAGMA table_info(schedule_change_requests)').all() as {name:string}[]).map(c=>c.name));
  if(!columns.has('swap_shift_id')) db.exec('ALTER TABLE schedule_change_requests ADD COLUMN swap_shift_id INTEGER');
  if(!columns.has('swap_staff_id')) db.exec('ALTER TABLE schedule_change_requests ADD COLUMN swap_staff_id INTEGER');
  if(!columns.has('swap_confirmed_at')) db.exec('ALTER TABLE schedule_change_requests ADD COLUMN swap_confirmed_at INTEGER');
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS schedule_pending_swap_target ON schedule_change_requests(swap_shift_id) WHERE status='pending' AND swap_shift_id IS NOT NULL");
 })();
}
export function assertNoLeave(db:Database.Database,staffId:number,date:string) {
 if(db.prepare("SELECT id FROM leave_requests WHERE staff_id=? AND status='approved' AND half_day=0 AND start_date<=? AND end_date>=?").get(staffId,date,date)) throw Error('승인된 종일 연차가 있는 날에는 근무를 배정할 수 없습니다.');
}
type ShiftRow={id:number;staff_id:number;work_date:string;position:string;start_time:string;end_time:string;memo:string};
const shiftView=z.object({staffId:z.number().int().positive(),workDate:day,position:z.string().min(1).max(50),startTime:time,endTime:time});
type ShiftView=z.infer<typeof shiftView>;
const sameView=(row:ShiftRow,view:ShiftView)=>row.staff_id===view.staffId&&row.work_date===view.workDate&&row.position===view.position&&row.start_time===view.startTime&&row.end_time===view.endTime;
const swapProposal=z.object({kind:z.literal('swap'),shiftId:z.number().int().positive(),partnerShiftId:z.number().int().positive(),expectedMine:shiftView,expectedPartner:shiftView,reason:z.string().trim().max(1000).default('')});
function shiftById(db:Database.Database,id:number){
 return db.prepare('SELECT * FROM shifts WHERE id=?').get(id) as ShiftRow|undefined;
}
function activePerson(db:Database.Database,id:number){
 return db.prepare('SELECT id,name FROM staff WHERE id=? AND active=1').get(id) as {id:number;name:string}|undefined;
}
function pendingForShift(db:Database.Database,id:number){
 return db.prepare("SELECT id FROM schedule_change_requests WHERE status='pending' AND (shift_id=? OR swap_shift_id=?)").get(id,id);
}
function validateSwap(db:Database.Database,first:ShiftRow,second:ShiftRow){
 if(first.id===second.id || first.staff_id===second.staff_id) throw Error('서로 다른 두 직원의 근무를 선택해 주세요.');
 if(!activePerson(db,first.staff_id)||!activePerson(db,second.staff_id)) throw Error('현재 근무 중인 직원끼리만 신청할 수 있습니다.');
 if(first.work_date<today() || second.work_date<today()) throw Error('오늘 이후의 근무만 맞교대할 수 있습니다.');
 assertShiftType(db,first.position); assertShiftType(db,second.position);
 if(db.prepare('SELECT id FROM attendance WHERE staff_id IN (?,?) AND work_date IN (?,?) AND clock_in_at IS NOT NULL').get(first.staff_id,second.staff_id,first.work_date,second.work_date))
  throw Error('두 직원 중 이미 출근한 날의 근무는 맞교대할 수 없습니다.');
 for(const [person, destination] of [[first.staff_id,second],[second.staff_id,first]] as const){
  assertNoLeave(db,person,destination.work_date);
  if(db.prepare("SELECT id FROM leave_requests WHERE staff_id=? AND status='approved' AND half_day=1 AND start_date<=? AND end_date>=?").get(person,destination.work_date,destination.work_date))
   throw Error('반차 승인일은 소유자가 근무시간을 직접 조정해 주세요.');
  if(db.prepare('SELECT id FROM shifts WHERE id NOT IN (?,?) AND work_date=? AND (position=? OR staff_id=?)').get(first.id,second.id,destination.work_date,destination.position,person))
   throw Error('교대 후 같은 날의 다른 근무 또는 같은 조 배정과 겹칩니다.');
 }
}
export function requestSwap(db:Database.Database,requester:number,shiftId:number,partnerShiftId:number,reason:string,expected?:{mine:ShiftView,partner:ShiftView}){
 return db.transaction(()=>{
  const first=shiftById(db,shiftId),second=shiftById(db,partnerShiftId),me=activePerson(db,requester);
  if(!me||!first||first.staff_id!==me.id) throw Error('본인에게 배정된 근무만 맞교대 신청할 수 있습니다.');
  if(!second || (expected&&(!sameView(first,expected.mine)||!sameView(second,expected.partner))))
   throw Error('표시된 근무가 바뀌었습니다. 근무표를 새로고침한 뒤 다시 신청해 주세요.');
  if(pendingForShift(db,shiftId)||pendingForShift(db,partnerShiftId)) throw Error('두 근무 중 이미 처리 대기 중인 신청이 있습니다.');
  validateSwap(db,first,second);
  const partner=activePerson(db,second.staff_id)!;
  // Do not serialize a legacy move payload for swaps: a rolled-back server must fail closed.
  const after={kind:'swap',partnerName:partner.name,partnerBefore:second};
  return Number(db.prepare('INSERT INTO schedule_change_requests(staff_id,staff_name,shift_id,before_json,after_json,reason,created_at,swap_shift_id,swap_staff_id) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(me.id,me.name,first.id,JSON.stringify(first),JSON.stringify(after),reason,Date.now(),second.id,partner.id).lastInsertRowid);
 })();
}
export function respondToSwap(db:Database.Database,id:number,partner:number,accept:boolean){
 return db.transaction(()=>{
  const r=db.prepare("SELECT * FROM schedule_change_requests WHERE id=? AND status='pending' AND swap_staff_id=? AND swap_confirmed_at IS NULL").get(id,partner) as any;
  if(!r||!activePerson(db,partner)) throw Error('본인에게 온 대기 중인 맞교대만 응답할 수 있습니다.');
  if(accept){
   const first=shiftById(db,r.shift_id),second=shiftById(db,r.swap_shift_id);
   if(!first||!second||JSON.stringify(first)!==r.before_json||JSON.stringify(second)!==JSON.stringify(JSON.parse(r.after_json).partnerBefore))
    throw Error('신청 후 근무표가 바뀌었습니다. 새로 신청해 주세요.');
   validateSwap(db,first,second);
   db.prepare('UPDATE schedule_change_requests SET swap_confirmed_at=? WHERE id=?').run(Date.now(),id);
  }else{
   db.prepare("UPDATE schedule_change_requests SET status='rejected',decided_by=?,admin_memo=?,decided_at=? WHERE id=?").run(`staff:${partner}`,'상대 직원이 거절함',Date.now(),id);
  }
  return r;
 })();
}
function applySwap(db:Database.Database,r:any){
 if(!r.swap_confirmed_at) throw Error('상대 직원이 동의한 뒤 승인할 수 있습니다.');
 const first=shiftById(db,r.shift_id),second=shiftById(db,r.swap_shift_id);
 if(!first||!second||JSON.stringify(first)!==r.before_json||JSON.stringify(second)!==JSON.stringify(JSON.parse(r.after_json).partnerBefore))
  throw Error('신청 후 근무표가 바뀌었습니다. 새로 신청해 주세요.');
 validateSwap(db,first,second);
 const updated=db.prepare('UPDATE shifts SET staff_id=CASE id WHEN ? THEN ? WHEN ? THEN ? END WHERE id IN (?,?)')
  .run(first.id,second.staff_id,second.id,first.staff_id,first.id,second.id);
 if(updated.changes!==2) throw Error('두 사람의 근무를 모두 확인할 수 없어 반영하지 않았습니다.');
}
export function decideSchedule(db:Database.Database,id:number,status:'approved'|'rejected',actor:string,memo:string) {
 return db.transaction(()=>{
  const r:any=db.prepare('SELECT * FROM schedule_change_requests WHERE id=?').get(id);
  if(!r || r.status!=='pending') throw Error('대기 중인 신청이 아닙니다. 새로고침해 주세요.');
  if(status==='approved' && r.swap_shift_id) applySwap(db,r);
  else if(status==='approved') {
   const old=JSON.parse(r.before_json), p=JSON.parse(r.after_json);assertShiftType(db,p.position);
   const current:any=db.prepare('SELECT * FROM shifts WHERE id=?').get(r.shift_id);
   if(!current || JSON.stringify(current)!==JSON.stringify(old)) throw Error('신청 후 근무표가 변경됐습니다. 직원에게 다시 신청하도록 안내해 주세요.');
   if(current.work_date<today() || p.workDate<today()) throw Error('지난 근무는 변경 신청으로 수정할 수 없습니다.');
   if(db.prepare('SELECT id FROM attendance WHERE staff_id=? AND work_date IN (?,?) AND clock_in_at IS NOT NULL').get(r.staff_id,current.work_date,p.workDate)) throw Error('이미 출근한 날의 근무는 변경할 수 없습니다.');
   assertNoLeave(db,r.staff_id,p.workDate);
   if(db.prepare("SELECT id FROM leave_requests WHERE staff_id=? AND status='approved' AND half_day=1 AND start_date<=? AND end_date>=?").get(r.staff_id,p.workDate,p.workDate)) throw Error('반차 승인일은 소유자가 근무시간을 직접 조정해 주세요.');
   if(db.prepare('SELECT id FROM shifts WHERE id<>? AND work_date=? AND (position=? OR staff_id=?)').get(r.shift_id,p.workDate,p.position,r.staff_id)) throw Error('해당 조에 다른 직원이 배정되어 있거나 본인의 다른 근무와 겹칩니다. 근무표를 먼저 조정해 주세요.');
   db.prepare('UPDATE shifts SET work_date=?,position=?,start_time=?,end_time=? WHERE id=?').run(p.workDate,p.position,p.startTime,p.endTime,r.shift_id);
  }
  db.prepare('UPDATE schedule_change_requests SET status=?,decided_by=?,admin_memo=?,decided_at=? WHERE id=?').run(status,actor,memo,Date.now(),id);
  return db.prepare('SELECT * FROM schedule_change_requests WHERE id=?').get(id);
 })();
}
export function applyLeaveDecision(db:Database.Database,id:number,status:'approved'|'rejected',actor:string,memo:string,remaining?:{startTime:string,endTime:string}) {
 return db.transaction(()=>{
  const r:any=db.prepare('SELECT * FROM leave_requests WHERE id=?').get(id);
  if(!r || r.status!=='pending') throw Error('이미 처리됐거나 없는 신청입니다.');
  if(status==='approved') {
   if(db.prepare("SELECT id FROM leave_requests WHERE id<>? AND staff_id=? AND status='approved' AND start_date<=? AND end_date>=?").get(id,r.staff_id,r.end_date,r.start_date)) throw Error('이미 승인된 연차와 기간이 겹칩니다.');
   const rows:any[]=db.prepare('SELECT * FROM shifts WHERE staff_id=? AND work_date BETWEEN ? AND ?').all(r.staff_id,r.start_date,r.end_date);
   if(r.half_day && (r.start_date!==r.end_date || rows.length!==1 || !remaining || !time.safeParse(remaining.startTime).success || !time.safeParse(remaining.endTime).success || remaining.startTime>=remaining.endTime)) throw Error('반차는 해당 날짜에 근무 한 건을 배정하고, 남은 근무 시작·종료 시간을 입력해 주세요.');
   if(rows.some(s=>s.work_date<today()) || db.prepare('SELECT id FROM attendance WHERE staff_id=? AND work_date BETWEEN ? AND ? AND clock_in_at IS NOT NULL').get(r.staff_id,r.start_date,r.end_date)) throw Error('이미 근무했거나 출근한 날짜가 포함되어 있습니다. 근태를 먼저 확인해 주세요.');
   for(const s of rows) {
    if(r.half_day) db.prepare('UPDATE shifts SET start_time=?,end_time=? WHERE id=?').run(remaining!.startTime,remaining!.endTime,s.id);
    else db.prepare('DELETE FROM shifts WHERE id=?').run(s.id);
   }
   db.prepare('INSERT INTO leave_schedule_audit(leave_id,before_json,after_json,created_at) VALUES(?,?,?,?)').run(id,JSON.stringify(rows),JSON.stringify(r.half_day?remaining:[]),Date.now());
  }
  db.prepare('UPDATE leave_requests SET status=?,decided_by_name=?,decided_at=?,admin_memo=? WHERE id=?').run(status,actor,Date.now(),memo,id);
 })();
}
export function registerScheduleApproval(app:Express,db:Database.Database,staffAuth:RequestHandler,ownerAuth:RequestHandler,notify:(r:any)=>Promise<any>) {
 initScheduleApproval(db);
 app.get('/api/staff/schedule-requests',staffAuth,(req,res)=>res.json(db.prepare('SELECT * FROM schedule_change_requests WHERE staff_id=? OR swap_staff_id=? ORDER BY id DESC LIMIT 100').all(req.session.staffId,req.session.staffId)));
 app.post('/api/staff/schedule-requests',staffAuth,async(req,res)=>{try{
  if(req.body?.kind==='swap'){
   const p=swapProposal.parse(req.body);
   return res.json({id:requestSwap(db,req.session.staffId!,p.shiftId,p.partnerShiftId,p.reason,{mine:p.expectedMine,partner:p.expectedPartner})});
  }
  const p=proposal.parse(req.body);assertShiftType(db,p.position);
  const me:any=db.prepare('SELECT id,name FROM staff WHERE id=? AND active=1').get(req.session.staffId);
  const shift:any=db.prepare('SELECT * FROM shifts WHERE id=? AND staff_id=?').get(p.shiftId,me?.id||0);
  if(!shift) throw Error('본인에게 배정된 근무만 변경 신청할 수 있습니다.');
  if(shift.work_date<today()||p.workDate<today()) throw Error('오늘 이후의 근무를 선택해 주세요.');
  if(pendingForShift(db,p.shiftId)) throw Error('이 근무는 이미 변경 신청 중입니다.');
  const id=db.prepare('INSERT INTO schedule_change_requests(staff_id,staff_name,shift_id,before_json,after_json,reason,created_at) VALUES(?,?,?,?,?,?,?)').run(me.id,me.name,p.shiftId,JSON.stringify(shift),JSON.stringify(p),p.reason,Date.now()).lastInsertRowid;
  await notify({type:'staff_leave',title:`스케줄 변경 신청 · ${me.name}`,body:`${shift.work_date} ${shift.position} → ${p.workDate} ${p.position} ${p.startTime}–${p.endTime}`,link:'/admin/staff/schedule'}).catch(()=>{});
  res.json({id});
 }catch(e){res.status(400).json({message:e instanceof z.ZodError?'입력한 날짜·시간·사유를 확인해 주세요.':(e as Error).message});}});
 app.patch('/api/staff/schedule-requests/:id/swap-response',staffAuth,async(req,res)=>{try{
  const p=z.object({accept:z.boolean()}).parse(req.body);
  const r=respondToSwap(db,Number(req.params.id),req.session.staffId!,p.accept);
  if(p.accept) await notify({type:'staff_leave',title:`근무 맞교대 승인 대기 · ${r.staff_name}`,body:'두 직원이 동의했습니다. 근무표에서 두 근무를 확인해 주세요.',link:'/admin/staff/schedule'}).catch(()=>{});
  res.json({ok:true});
 }catch(e){res.status(409).json({message:e instanceof z.ZodError?'응답 내용을 확인해 주세요.':(e as Error).message});}});
 app.delete('/api/staff/schedule-requests/:id',staffAuth,(req,res)=>{
  const result=db.prepare("UPDATE schedule_change_requests SET status='cancelled',decided_at=? WHERE id=? AND staff_id=? AND status='pending'").run(Date.now(),Number(req.params.id),req.session.staffId);
  res.status(result.changes?200:409).json({message:result.changes?'취소했습니다.':'대기 중인 본인 신청만 취소할 수 있습니다.'});
 });
 app.get('/api/admin/staff/schedule-requests',ownerAuth,(_req,res)=>res.json(db.prepare("SELECT * FROM schedule_change_requests WHERE status='pending' OR id IN (SELECT id FROM schedule_change_requests WHERE status<>'pending' ORDER BY id DESC LIMIT 200) ORDER BY id DESC").all()));
 app.patch('/api/admin/staff/schedule-requests/:id',ownerAuth,(req,res)=>{try{
  const p=z.object({status:z.enum(['approved','rejected']),memo:z.string().max(1000).default('')}).parse(req.body);
  res.json(decideSchedule(db,Number(req.params.id),p.status,`owner:${req.session.userId}`,p.memo));
 }catch(e){res.status(409).json({message:e instanceof z.ZodError?'입력값을 확인해 주세요.':(e as Error).message});}});
}
