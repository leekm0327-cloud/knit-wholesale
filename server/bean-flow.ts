import type Database from 'better-sqlite3';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import {eq} from 'drizzle-orm';
import type {Express, RequestHandler} from 'express';
import type {Server} from 'node:http';
import {z} from 'zod';
import {customers, orders, type OrderItem, type Order, type Customer} from '../shared/schema';
import {orderToKakaoText} from '../shared/kakaoFormat';
import {kstYmdFromTs} from '../shared/orderDate';
import {smsFailed, type BeanEntry, type BeanHandoff, type BeanOverview, type BeanStage, type SummaryState} from '../shared/bean-flow';
import type {BankCredentials, BankEnvironment} from './bank-connection';
import type {CompletionReceipt} from './completion-sms';
import {applyPurchasePlan, purchasePlan, unpriced} from './purchase-link';
import {createOrderDrafts} from './order-invoices';
import {issueOrderDocument} from './tax-invoices';
import {digest, signature, proposeReceipt, invoiceState, lookupReceipt, type SourceOrder} from './bean-invoicing';

type DB = Database.Database;
type SmsLookup=(to:string,text:string,ref:string,at:number,total:number)=>
  Promise<CompletionReceipt & {initial?:string;sameNumber?:boolean}>;
export interface BeanCheckout {
  eligible(mergedId?:number): boolean;
  enqueue(orderId:number, now:number): void;
}
type Services = {
  credentials:(env:BankEnvironment)=>BankCredentials;
  notifyCustomer:(order:Order,customer:Customer)=>void;
  smsTarget:()=>string|null;
  notifyOwner:(to:string,text:string,ref:string)=>Promise<CompletionReceipt['kind']|'blocked'>;
};
type Settings = {enabled:number; version:number; first_id:number; actor:number};
type Job = {
  order_id:number; day:string; sequence:number; stage:BeanStage; due_at:number;
  confirmed_at:number|null; shared_at:number|null; shared_by:number|null; reviewed:string; problem:string;
  sms:SummaryState; sms_at:number|null;
};
class Conflict extends Error {}
const stale = () => new Conflict('주문 또는 처리 상태가 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.');
const liveOwner=(db:DB,id:number)=>!!db.prepare("SELECT 1 FROM customers WHERE id=? AND role='admin' AND admin_role='owner'").get(id);

function install(db:DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS bean_flow_settings(
    id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 0, first_id INTEGER NOT NULL DEFAULT 0, actor INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO bean_flow_settings(id) VALUES(1);
    CREATE TABLE IF NOT EXISTS bean_flow_jobs(
      order_id INTEGER PRIMARY KEY, day TEXT NOT NULL, sequence INTEGER NOT NULL, due_at INTEGER NOT NULL,
      stage TEXT NOT NULL DEFAULT 'waiting', confirmed_at INTEGER, shared_at INTEGER, shared_by INTEGER,
      reviewed TEXT NOT NULL DEFAULT '', problem TEXT NOT NULL DEFAULT '',
      sms TEXT NOT NULL DEFAULT 'none', sms_at INTEGER, UNIQUE(day,sequence));
    CREATE INDEX IF NOT EXISTS bean_flow_due ON bean_flow_jobs(stage,due_at);
    CREATE TRIGGER IF NOT EXISTS bean_flow_on_status AFTER UPDATE OF status ON orders
    WHEN NEW.status<>OLD.status BEGIN
      UPDATE bean_flow_jobs SET stage='stopped', problem='수동 처리 또는 취소'
        WHERE order_id=NEW.id AND stage='waiting';
      UPDATE bean_flow_jobs SET stage='stopped', problem='확정 취소 · 이미 전달한 내역은 별도 확인'
        WHERE order_id=NEW.id AND NEW.status<>'done' AND stage IN ('ready','shared','review');
    END;`);
}

export function createBeanFlow(db:DB, services:Services) {
  install(db);
  const orm=drizzle(db);
  const settings=()=>db.prepare('SELECT * FROM bean_flow_settings WHERE id=1').get() as Settings;
  const getJob=(id:number)=>db.prepare('SELECT * FROM bean_flow_jobs WHERE order_id=?').get(id) as Job|undefined;
  const getOrder=(id:number)=>db.prepare('SELECT * FROM orders WHERE id=?').get(id) as SourceOrder|undefined;
  const audit=(actor:number,id:number,action:string,summary:string)=>{
    db.prepare(`INSERT INTO activity_logs(actor_user_id,actor_email,actor_role,action,target_type,target_id,summary,created_at)
      VALUES(?,COALESCE((SELECT email FROM customers WHERE id=?),'system'),?,?,?,?,?,?)`)
      .run(actor,actor,actor?'owner':'system',action,id?'order':'system',String(id),summary,Date.now());
  };
  const alert=(id:number,title:string)=>{
    db.prepare(`INSERT INTO notifications(type,title,body,link,created_at)
      SELECT 'order_automation',?,order_no,?,? FROM orders WHERE id=?`).run(title,'/admin/orders/'+id,Date.now(),id);
  };
  function config(enabled:boolean,version:number,actor:number){
    db.transaction(()=>{
      if(!liveOwner(db,actor) || settings().version!==version) throw stale();
      db.prepare(`UPDATE bean_flow_settings SET enabled=?,version=version+1,
        first_id=COALESCE((SELECT MAX(id) FROM orders),0)+1,actor=? WHERE id=1`).run(+enabled,actor);
      if(!enabled) db.prepare("UPDATE bean_flow_jobs SET stage='stopped',problem='자동 확정 중지' WHERE stage='waiting'").run();
      audit(actor,0,'bean.settings',enabled?'신규 원두 주문 자동 확정 시작':'원두 주문 자동 확정 중지');
    }).immediate();
  }
  const isExternal=(id:number)=>!!db.prepare(`SELECT 1 FROM orders o JOIN customers c ON o.customer_id=c.id
    WHERE o.id=? AND c.role='customer' AND c.is_store=0 AND o.is_store_order=0 AND o.is_sample=0
    AND NOT EXISTS(SELECT 1 FROM staff_bean_orders WHERE order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM activity_logs WHERE target_type='order' AND target_id=CAST(o.id AS TEXT) AND action='order.admin_create')`).get(id);
  const beans=(items:OrderItem[])=>{
    const keys=(db.prepare('SELECT key FROM product_categories WHERE is_bean=1').all() as {key:string}[]).map(r=>r.key);
    const categories=new Set(keys.length?keys:['blend','single','decaf']);
    return items.filter(i=>i.qty>0 && categories.has(i.category));
  };
  function eligible(mergedId?:number){
    const cfg=settings();
    if(!cfg.enabled || !liveOwner(db,cfg.actor)) return false;
    if(!mergedId) return true;
    const job=getJob(mergedId);
    return mergedId>=cfg.first_id && isExternal(mergedId) && (!job || job.stage==='waiting');
  }
  // Called inside confirmCustomerOrder's IMMEDIATE transaction. The clock doesn't
  // restart on additional purchases and an assigned number is never reused.
  function enqueue(id:number,now:number) {
    const order=getOrder(id);
    if(!order || !eligible(id) || order.status!=='pending' || getJob(id)) return;
    const day=kstYmdFromTs(order.created_at);
    const last=db.prepare('SELECT MAX(sequence) AS n FROM bean_flow_jobs WHERE day=?').get(day) as {n:number|null};
    const start=Date.parse(day+'T00:00:00+09:00');
    const prior=db.prepare(`SELECT count(*) n FROM orders o JOIN customers c ON c.id=o.customer_id
      WHERE o.created_at>=? AND o.created_at<? AND o.id<? AND o.is_sample=0 AND o.is_store_order=0
      AND o.status!='cancelled' AND c.role='customer' AND c.is_store=0
      AND NOT EXISTS(SELECT 1 FROM activity_logs WHERE target_type='order' AND target_id=CAST(o.id AS TEXT) AND action='order.admin_create')
      AND json_valid(o.items) AND EXISTS(SELECT 1 FROM json_each(o.items) i JOIN product_categories p
        ON json_extract(i.value,'$.category')=p.key WHERE p.is_bean=1 AND json_extract(i.value,'$.qty')>0)`)
      .get(start,start+86400000,id) as {n:number};
    const sequence=Math.max(prior.n,last.n??0)+1;
    db.prepare('INSERT INTO bean_flow_jobs(order_id,day,sequence,due_at) VALUES(?,?,?,?)').run(id,day,sequence,now+25000);
  }
  const supplier=()=>{
    const rows=db.prepare("SELECT id FROM suppliers WHERE name='클라리멘토' LIMIT 2").all() as {id:number}[];
    return rows.length===1 ? rows[0].id : null;
  };
  function confirm(id:number, now:number){
    const confirmed=db.transaction(()=>{
      const job=getJob(id), o=getOrder(id);
      if(!job || job.stage!=='waiting' || job.due_at>now) return;
      const stop=(reason:string)=>db.prepare("UPDATE bean_flow_jobs SET stage='stopped',problem=? WHERE order_id=?").run(reason,id);
      if(!o || o.status!=='pending' || !eligible(id)) {stop('수동 확인');return;}
      const items:OrderItem[]=JSON.parse(o.items);
      if (!beans(items).length) {stop('원두 없음');return;}
      if(o.total_amount<=0 || o.auto_purchase_id || o.tracking_no || items.some(i=>!Number.isSafeInteger(i.qty)||i.qty<=0||!i.productId)
          || now-job.due_at>300000){
        stop('주문 상태 또는 대기 시간 확인');alert(id,'원두 주문 수동 확정 필요');return;
      }
      const customer=orm.select().from(customers).where(eq(customers.id,o.customer_id)).get()!;
      // Change the queue first so the status trigger only stops manual transitions.
      db.prepare("UPDATE bean_flow_jobs SET stage='ready',confirmed_at=? WHERE order_id=?").run(now,id);
      if(!db.prepare("UPDATE orders SET status='done' WHERE id=? AND status='pending'").run(id).changes) throw stale();
      let linked=false;
      try {
        const rid=supplier();
        if(rid) {
          const plan=applyPurchasePlan(db,id,0,undefined,true,rid);
          linked=!!plan.purchaseId;
          if(linked&&unpriced(plan.proposed.items).length) alert(id,'매입가 미정 원두 있음');
        }
      } catch { /* A failed link is handled by the normal purchase check. */ }
      if(!linked) {
        db.prepare("UPDATE bean_flow_jobs SET problem='클라리멘토 발주 연결 확인 필요' WHERE order_id=?").run(id);
        alert(id,'원두 매입 단가와 발주 연결 확인 필요');
      }
      audit(0,id,'order.status_change','원두 주문 자동 확정 · '+o.order_no);
      return {customer,order:orm.select().from(orders).where(eq(orders.id,id)).get()!};
    }).immediate();
    if(confirmed) services.notifyCustomer(confirmed.order,confirmed.customer);
  }

  function entry(j:Job,o:SourceOrder):BeanEntry {
    return {id:o.id,day:j.day,sequence:j.sequence,name:JSON.parse(o.customer_snapshot).businessName,
      orderNo:o.order_no,stage:j.stage,dueAt:j.due_at,sharedAt:j.shared_at,confirmedAt:j.confirmed_at,sms:j.sms,problem:j.problem};
  }
  function overview():BeanOverview {
    const cfg=settings();
    const open="stage IN ('waiting','ready','shared','review')";
    const jobs=db.prepare(`SELECT j.*,o.id,o.order_no,o.customer_snapshot FROM bean_flow_jobs j
      JOIN orders o ON o.id=j.order_id WHERE stage!='stopped'
      ORDER BY CASE WHEN ${open} THEN 0 ELSE 1 END,
        CASE WHEN ${open} THEN day END,CASE WHEN ${open} THEN sequence END,
        day DESC,sequence DESC LIMIT 100`).all() as (Job & SourceOrder)[];
    return {enabled:!!cfg.enabled,version:cfg.version,smsEnding:services.smsTarget()?.slice(-4)??null,
      entries:jobs.map(j=>entry(j,j)),
      openCount:(db.prepare(`SELECT count(*) n FROM bean_flow_jobs WHERE ${open}`).get() as {n:number}).n};
  }
  const production=()=>services.credentials('production');
  const purchaseOK=(o:SourceOrder)=>{
    if(!o.auto_purchase_id) return false;
    const plan=purchasePlan(db,o.id);
    return !!plan.supplierId && plan.supplierId===supplier() && plan.state==='matched' && !plan.manualChanged;
  };
  function detail(id:number,owner:boolean){
    const job=getJob(id),o=getOrder(id);
    if(!job || !o || job.stage==='stopped')return null;
    const items:OrderItem[]=JSON.parse(o.items), lines=beans(items);
    const text=lines.length && o.status==='done' && isExternal(id) ? orderToKakaoText({
      customerSnapshot:o.customer_snapshot,items:JSON.stringify(lines),note:o.note,
      packageName:(db.prepare('SELECT package_name FROM customers WHERE id=?').get(o.customer_id) as {package_name:string}|undefined)?.package_name,
    },job.sequence) : '';
    const target=owner?services.smsTarget():null;
    const tax=owner?invoiceState(db,o):'';
    const cfg=settings();
    const canShare=owner && !!text && !!cfg.enabled && job.stage==='ready';
    const hasPurchase=job.stage!=='ready'||purchaseOK(o);
    const proposal=canShare && (tax==='unissued'||tax==='draft') && hasPurchase
      ? proposeReceipt(db,o,production,tax==='draft') : null;
    const terms=proposal?.terms;
    const problem= !cfg.enabled && (job.stage==='ready'||job.stage==='shared')?'자동 처리 중지 · 주문 관리에서 설정을 확인해 주세요.'
      : job.stage==='ready' && !text ? '상품 구분과 거래처를 확인해 주세요.'
      : !hasPurchase?'클라리멘토 발주 연결을 확인해 주세요.'
      : job.stage==='ready'?'':job.problem;
    const issue=terms?{date:terms.date,name:terms.buyer.name,corpNum:terms.buyer.corpNum,ceo:terms.buyer.ceo,
      email:terms.buyer.email,supply:o.supply_amount,vat:o.vat,method:terms.method,
      lines:items.map(({name,qty,amount})=>({name,qty,amount})),discount:o.discount_amount}:null;
    const revision=digest([signature(o),text,job.stage,cfg.version,terms,tax,hasPurchase,target]);
    const data:BeanHandoff={...entry(job,o),text,problem,canShare:canShare && hasPurchase,issue,
      tax,taxNote:proposal?.note||'',revision,excludedCount:items.length-lines.length,
      amount:o.total_amount,smsEnding:target?.slice(-4)??null};
    return {data,terms};
  }

  function completionText(job:Job,o:SourceOrder,tax:string) {
    const brief=(s:string)=>s.replace(/\s+/g,' ').trim().slice(0,30);
    const name=brief(String(JSON.parse(o.customer_snapshot).businessName));
    const items:OrderItem[]=JSON.parse(o.items);
    const summary=items.slice(0,3).map(i=>brief(i.name)+' × '+i.qty).join(', ')+
      (items.length>3?' 외 '+(items.length-3)+'개 품목':'');
    return [
      `[니트커피] ${job.day.slice(5).replace('-','/')} ${job.sequence}번 · ${name}`,
      summary,
      '주문 확정 · 클라리멘토 전송 확인',
      `${tax==='issued'?'세금계산서 발행':'기존 발행 연결'} · ${o.total_amount.toLocaleString('ko-KR')}원`,
      o.order_no,
    ].join('\n');
  }

  const resultState=(sms:SummaryState)=>{
    if(sms==='accepted'||sms==='delivered')return {stage:'complete',problem:''};
    const message=sms==='rejected'?'완료 문자 발송 실패':sms==='blocked'?'완료 문자 발송 설정 확인 필요':'완료 문자 접수 확인 필요';
    return {stage:'review',problem:message+' · 자동 재발송 안 함'};
  };

  // Reserve before the network request. An ambiguous answer must never result in a second SMS.
  async function settle(id:number) {
    const sms=db.transaction(()=>{
      const job=getJob(id),o=getOrder(id);
      if(!job||!o||job.stage!=='shared'||job.sms!=='none'||!settings().enabled)return;
      const review=(problem:string)=>{
        db.prepare("UPDATE bean_flow_jobs SET stage='review',problem=? WHERE order_id=?").run(problem,id);
        alert(id,problem);
      };
      const [reviewed,recipient]=job.reviewed.split('/');
      if(o.status!=='done'||signature(o)!==reviewed || !isExternal(id)){
        review('전송 후 주문 변경 · 발주와 세금계산서 확인 필요');return;
      }
      const tax=invoiceState(db,o);
      if(!['issued','external'].includes(tax))return;
      if(!purchaseOK(o)){review('클라리멘토 발주 연결 확인 필요');return;}
      const to=services.smsTarget();
      if(!to || recipient!==digest(to) || !job.shared_by || !liveOwner(db,job.shared_by)) {
        db.prepare("UPDATE bean_flow_jobs SET sms='blocked' WHERE order_id=?").run(id);
        review('발행 완료 · 대표 문자 수신번호 한 개와 발송 설정을 확인해 주세요.');return;
      }
      const text=completionText(job,o,tax);
      const at=Date.now();
      db.prepare("UPDATE bean_flow_jobs SET sms='sending',sms_at=?,problem='' WHERE order_id=?").run(at,id);
      return {to,text,ref:o.order_no,at};
    }).immediate();
    if(sms)await sendReservedSummary(id,sms);
  }

  async function sendReservedSummary(id:number,sms:{to:string;text:string;ref:string;at:number}){
    let result:SummaryState='unknown';
    try { result=await services.notifyOwner(sms.to,sms.text,sms.ref); } catch { /* held for review */ }
    db.transaction(()=>{
      const {stage,problem}=resultState(result);
      const changed=db.prepare(`UPDATE bean_flow_jobs SET sms=?,stage=?,problem=?
        WHERE order_id=? AND stage='shared' AND sms='sending' AND sms_at=?`)
        .run(result,stage,problem,id,sms.at);
      if(changed.changes && problem)alert(id,problem);
    })();
  }

  // No checkout, invoice or send call is reachable from this path.
  async function refreshSms(id:number,actor:number,lookup:SmsLookup){
    const read=()=>{
      const job=getJob(id),o=getOrder(id),to=services.smsTarget();
      if(!liveOwner(db,actor)||!job?.sms_at||!job.shared_at||!o||o.status!=='done'||
        !((job.stage==='review'&&['unknown','rejected'].includes(job.sms))||
          (job.stage==='complete'&&['accepted','delivered'].includes(job.sms))))throw stale();
      if(!to||job.reviewed.split('/')[1]!==digest(to))throw new Conflict('발송 당시와 대표 문자 수신 설정이 달라요.');
      const tax=invoiceState(db,o);
      if(!['issued','external'].includes(tax)||job.reviewed.split('/')[0]!==signature(o)||!isExternal(id)||!purchaseOK(o))
        throw new Conflict('전송 당시와 주문 또는 발행 내역이 달라요. 기존 상태를 유지해요.');
      return {at:job.sms_at,to,text:completionText(job,o,tax),ref:o.order_no,sms:job.sms,stage:job.stage,total:o.total_amount};
    };
    const start=read();
    const receipt=await lookup(start.to,start.text,start.ref,start.at,start.total);
    return db.transaction(()=>{
      const current=read();
      if(current.at!==start.at||current.text!==start.text||current.sms!==start.sms||current.to!==start.to)throw stale();
      const message=[receipt.initial&&'접수 문자 · '+receipt.initial,'완료 문자 · '+receipt.detail,
        receipt.sameNumber&&'발신번호와 수신번호가 같아요.'].filter(Boolean).join('\n');
      if(receipt.kind==='unknown')return {result:message+'\n재발송 없이 기존 상태를 유지해요.',correction:null};
      const {stage,problem}=resultState(receipt.kind);
      if(receipt.kind!==start.sms&&start.sms!=='delivered'&&start.sms!=='rejected'){
        const changed=db.prepare(`UPDATE bean_flow_jobs SET stage=?,sms=?,problem=?
          WHERE order_id=? AND stage=? AND sms=? AND sms_at=?`).run(stage,receipt.kind,problem,id,start.stage,start.sms,start.at);
        if(!changed.changes)throw stale();
        audit(actor,id,'bean.sms_status','완료 문자 이력 확인 · '+receipt.detail);
      }
      const correction=receipt.kind==='rejected'&&receipt.missingSubject&&receipt.messageId&&
        start.sms!=='delivered'&&settings().enabled&&!wasCorrected(id)
        ?digest([id,start.at,start.to,start.text,receipt.messageId]):null;
      return {result:message,correction};
    }).immediate();
  }

  const wasCorrected=(id:number)=>!!db.prepare(`SELECT 1 FROM activity_logs WHERE action='bean.sms_title'
    AND target_type='order' AND target_id=?`).get(String(id));

  // Never retry on a timeout, unknown receipt or delivery failure. Only a verified
  // untitled LMS rejected before delivery can be corrected once by the owner.
  async function correctSubject(id:number,actor:number,lookup:SmsLookup,correction:string){
    const job=getJob(id);
    if(job?.stage!=='review'||job.sms!=='rejected'||wasCorrected(id))throw stale();
    const checked=await refreshSms(id,actor,lookup);
    if(!checked.correction||checked.correction!==correction)throw new Conflict('제목 누락으로 거절된 문자만 보완할 수 있어요. 발송 결과를 다시 확인해 주세요.');
    const sms=db.transaction(()=>{
      const o=getOrder(id),to=services.smsTarget(),current=getJob(id);
      if(!o||!to||!liveOwner(db,actor)||!settings().enabled||wasCorrected(id)||!current||
        current.sms_at!==job.sms_at||current.reviewed!==signature(o)+'/'+digest(to)||!purchaseOK(o)||!isExternal(id))throw stale();
      const tax=invoiceState(db,o);
      if(!['issued','external'].includes(tax))throw stale();
      const at=Date.now();
      const claim=db.prepare(`UPDATE bean_flow_jobs SET stage='shared',sms='sending',sms_at=?,problem=''
        WHERE order_id=? AND sms_at=? AND stage='review' AND sms='rejected'`).run(at,id,job.sms_at);
      if(!claim.changes)throw stale();
      audit(actor,id,'bean.sms_title','제목 누락으로 거절된 완료 문자 보완 요청');
      return {to,text:completionText(current,o,tax),ref:o.order_no,at};
    }).immediate();
    await sendReservedSummary(id,sms);
  }

  // Closes the job only. The failed SMS state stays as the record and nothing is sent.
  function finishWithoutSms(id:number,actor:number){
    db.transaction(()=>{
      const job=getJob(id),o=getOrder(id);
      if(!liveOwner(db,actor)||!o||o.status!=='done'||!job?.shared_at||job.stage!=='review'||!smsFailed(job.sms))throw stale();
      if(!['issued','external'].includes(invoiceState(db,o)))throw new Conflict('세금계산서 발행을 먼저 확인해 주세요.');
      db.prepare("UPDATE bean_flow_jobs SET stage='complete',problem='' WHERE order_id=?").run(id);
      audit(actor,id,'bean.finish_without_sms','완료 문자 없이 처리 완료 · '+o.order_no);
    }).immediate();
  }

  // Only an owner's explicit "sent" action can create an invoice. No timer or GET can issue.
  async function share(id:number,actor:number,revision:string,issue:boolean){
    const saved=db.transaction(()=>{
      if(!liveOwner(db,actor))throw stale();
      const preview=detail(id,true);
      if(!preview || !preview.data.canShare || revision!==preview.data.revision || issue!==!!preview.terms)throw stale();
      const reviewed=signature(getOrder(id)!);
      const change=db.prepare(`UPDATE bean_flow_jobs SET stage='shared',shared_at=?,shared_by=?,reviewed=?,problem=''
        WHERE order_id=? AND stage='ready'`).run(Date.now(),actor,reviewed+'/'+digest(services.smsTarget()),id);
      if(!change.changes)throw stale();
      audit(actor,id,'bean.shared','클라리멘토 카카오톡 전송 완료 확인');
      const terms=preview.terms;
      if (!terms) {
        if(preview.data.taxNote)
          db.prepare('UPDATE bean_flow_jobs SET problem=? WHERE order_id=?').run(preview.data.taxNote,id);
        return null;
      }
      const draftId:string=terms.draftId ?? createOrderDrafts(db,'production',terms.supplier.corpNum,{
        supplier:terms.supplier,date:terms.date,purpose:'1',groups:[{ids:[id],buyer:terms.buyer}]})[0].id;
      return {draftId,reuse:!!terms.draftId,terms:{...terms,draftId},reviewed,version:settings().version};
    }).immediate();
    if (saved) {
      let problem='발행 요청 전 확인 필요 · 세금계산서에서 문서를 확인해 주세요.';
      try {
        // Both network calls yield to other transactions. Verify the exact reviewed
        // document, order and permission again under the same lock as the write.
        const validate=()=>{
          const current=getOrder(id), job=getJob(id), cfg=settings();
          if(!current || job?.stage!=='shared' || job.shared_by!==actor || !cfg.enabled || cfg.version!==saved.version || !liveOwner(db,actor)
            || saved.reviewed!==signature(current) || !purchaseOK(current) || !isExternal(id)
            || digest(proposeReceipt(db,current,production,true).terms)!==digest(saved.terms)) throw stale();
        };
        const remote=saved.reuse ? await lookupReceipt(production(),saved.draftId) : null;
        if (remote?.kind==='uncertain') {
          problem='바로빌에서 기존 문서 상태를 확인하지 못했어요. 발행을 보류했어요.';
          throw stale();
        }
        if (remote?.kind==='issued') {
          db.transaction(()=>{
            validate();
            db.prepare(`UPDATE tax_invoice_drafts SET state='issued',remote_state=?
              WHERE id=? AND environment='production' AND state='draft'`).run(JSON.stringify(remote.result),saved.draftId);
          }).immediate();
        } else {
          const claimed=await issueOrderDocument(db,'production',saved.draftId,services.credentials,validate);
          if(!claimed)throw stale();
        }
      } catch {
        db.prepare(`UPDATE bean_flow_jobs SET problem=?
          WHERE order_id=? AND stage='shared' AND sms='none'`).run(problem,id);
      }
    }
    await settle(id);
    const row=getJob(id);
    if(row?.stage==='shared' && row.sms==='none') {
      db.prepare(`UPDATE bean_flow_jobs SET problem='세금계산서 확인 필요 · 발행 확인 전까지 완료 문자를 보류해요.'
        WHERE order_id=? AND stage='shared' AND sms='none' AND problem=''`).run(id);
      alert(id,row.problem || '카톡 전달 확인 · 세금계산서 확인 필요');
    }
  }

  let nextCheck=0;
  function tick(now=Date.now()){
    const fault=()=>console.error('[bean-flow] 처리 대기 내역 확인 필요');
    try {
      const due=db.prepare("SELECT order_id FROM bean_flow_jobs WHERE stage='waiting' AND due_at<=? ORDER BY due_at,order_id").all(now) as {order_id:number}[];
      for(const {order_id:id} of due) {
        try {confirm(id,now);} catch {
          fault();
          db.prepare("UPDATE bean_flow_jobs SET stage='review',problem='주문 확정 및 알림 확인 필요' WHERE order_id=?").run(id);
          alert(id,'주문 확정 및 알림 확인 필요');
        }
      }
      if(now<nextCheck)return;
      nextCheck=now+10000;
      // Manual issue or status reconciliation can complete an already acknowledged job.
      // Don't replay a pending invoice request or an SMS with an uncertain result.
      const resolved=db.prepare(`SELECT j.order_id FROM bean_flow_jobs j
        JOIN tax_invoice_order_links l ON j.order_id=l.order_id AND l.environment='production' AND l.active=1
        JOIN tax_invoice_drafts d ON d.id=l.draft_id AND d.environment='production'
        WHERE j.stage='shared' AND j.sms='none' AND d.state IN ('issued','external')`).all() as {order_id:number}[];
      for(const {order_id} of resolved)void settle(order_id).catch(fault);
      db.prepare(`UPDATE bean_flow_jobs SET stage='review',sms='unknown',problem='완료 문자 접수 확인 필요 · 자동 재발송 안 함'
        WHERE stage='shared' AND sms='sending' AND sms_at<?`).run(now-120000);
    } catch {fault();}
  }
  // While the external issue call is in flight the confirmed amount may not be changed.
  const issuing=(id:number)=>!!db.prepare(`SELECT 1 FROM bean_flow_jobs j
    JOIN tax_invoice_order_links l ON j.order_id=l.order_id AND l.environment='production' AND l.active=1
    JOIN tax_invoice_drafts d ON d.id=l.draft_id AND d.environment=l.environment
    WHERE j.order_id=? AND j.stage='shared' AND d.state='sending'`).get(id);
  return {eligible,enqueue,tick,config,share,refreshSms,correctSubject,finishWithoutSms,overview,issuing,detail:(id:number,owner:boolean)=>detail(id,owner)?.data??null};
}

export function startBeanTimer(server:Server, flow:{tick:()=>void}) {
  server.once('listening',()=>{
    const timer=setInterval(()=>flow.tick(),1000);
    timer.unref();
    server.once('close',()=>clearInterval(timer));
  });
}

export function registerBeanFlow(app:Express,db:DB,admin:RequestHandler,owner:RequestHandler,services:Services){
  const flow=createBeanFlow(db,services);
  const base='/api/admin/bean-flow';
  const safe=(fn:RequestHandler):RequestHandler=>async(req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET' && !req.is('application/json'))return res.sendStatus(415);
    try {await fn(req,res,next);}
    catch(e) {
      if(e instanceof Conflict || e instanceof z.ZodError){
        res.status(409).json({message:e instanceof Conflict?e.message:'처리 내용을 다시 확인해 주세요.'});return;
      }
      res.status(500).json({message:'처리 결과를 확인할 수 없어요. 다시 전송하지 말고 주문 상태를 확인해 주세요.'});
    }
  };
  const orderId=z.coerce.number().int().positive();
  app.get(base,owner,safe((req,res)=>{
    if(!liveOwner(db,req.session.userId!))return res.sendStatus(403);
    res.json(flow.overview());
  }));
  app.put(base,owner,safe((req,res)=>{
    const data=z.object({enabled:z.boolean(),version:z.number().int(),confirmed:z.literal(true)}).strict().parse(req.body);
    flow.config(data.enabled,data.version,req.session.userId!);
    res.json(flow.overview());
  }));
  app.get(base+'/:id',admin,safe((req,res)=>{
    res.json({job:flow.detail(orderId.parse(req.params.id),req.session.adminRole==='owner' && liveOwner(db,req.session.userId!))});
  }));
  app.post(base+'/:id/sms-status',owner,safe(async(req,res)=>{
    const id=orderId.parse(req.params.id);
    z.object({}).strict().parse(req.body);
    const {checkCompletionSms}=await import('./alimtalk');
    const status=await flow.refreshSms(id,req.session.userId!,checkCompletionSms);
    res.json({job:flow.detail(id,true),...status});
  }));
  app.post(base+'/:id/sms-correction',owner,safe(async(req,res)=>{
    const id=orderId.parse(req.params.id);
    const data=z.object({confirmed:z.literal(true),correction:z.string().length(64)}).strict().parse(req.body);
    const {checkCompletionSms}=await import('./alimtalk');
    await flow.correctSubject(id,req.session.userId!,checkCompletionSms,data.correction);
    res.json({job:flow.detail(id,true)});
  }));
  app.post(base+'/:id/finish-without-sms',owner,safe((req,res)=>{
    const id=orderId.parse(req.params.id);
    z.object({confirmed:z.literal(true)}).strict().parse(req.body);
    flow.finishWithoutSms(id,req.session.userId!);
    res.json({job:flow.detail(id,true)});
  }));
  app.post(base+'/:id/shared',owner,safe(async(req,res)=>{
    const id=orderId.parse(req.params.id);
    const data=z.object({sent:z.literal(true),issue:z.boolean(),revision:z.string().length(64)}).strict().parse(req.body);
    await flow.share(id,req.session.userId!,data.revision,data.issue);
    res.json({job:flow.detail(id,true)});
  }));
  return flow;
}
