import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {createBeanFlow} from '../../server/bean-flow';
import {sqlite,storage,flow,services,remote,sms,soap,received,owner,manager,customer,order,bean,silk,other,supplier,corp} from './fixtures/bean-flow';

const one=(sql:string,...args:any[])=>sqlite.prepare(sql).get(...args) as any;
const current=(id:number)=>one('SELECT * FROM orders WHERE id=?',id);
const job=(id:number)=>flow.detail(id,true)!;
const set=(sql:string,...args:any[])=>sqlite.prepare(sql).run(...args);
let seq=0;
const buyer=(paymentMethod='transfer')=>customer('가상 거래처 '+(++seq),{paymentMethod});
const place=(method='transfer')=>{
  const {id}=order(buyer(method).id);
  flow.tick(job(id).dueAt);
  return id;
};
const acknowledge=(id:number)=>flow.share(id,owner.id,job(id).revision,!!job(id).issue);
after(()=>sqlite.close());

test('opt-in only, live owner, no existing orders or internal/other-only orders',()=>{
  const before=buyer();
  const old=order(before.id);
  assert.equal(flow.overview().enabled,false);
  assert.equal(job(old.id),null);
  assert.throws(()=>flow.config(true,0,manager.id));
  flow.config(true,0,owner.id);
  assert.throws(()=>flow.config(true,0,owner.id));
  assert.equal(order(before.id).id,old.id);
  assert.equal(job(old.id),null);
  assert.equal(job(order(customer('매장',{isStore:1}).id).id),null);
  assert.equal(job(order(manager.id).id),null);
  assert.equal(job(order(buyer().id,[[other,2]]).id),null);
  assert.equal(flow.overview().entries.length,0);
});

test('25s once after same-day additions, real roastery trigger, mixed items, full receipt and one SMS',async()=>{
  const c=buyer('deferred');
  const first=order(c.id,[[bean,5],[other,2]]);
  const id=first.id;
  const {dueAt,sequence}=job(id);
  assert.equal(dueAt-first.createdAt,25000);
  assert.equal(sequence,2);
  assert.equal(job(id).canShare,false);
  assert.equal(job(id).text,'');
  assert.equal(order(c.id,[[silk,1]]).id,id);
  assert.equal(job(id).dueAt,dueAt);
  const pending=await storage.getOrder(id);
  flow.tick(dueAt-1);
  assert.equal(current(id).status,'pending');
  const restarted=createBeanFlow(sqlite,services);
  restarted.tick(dueAt);
  flow.tick(dueAt+1000);
  assert.equal(current(id).status,'done');
  assert.equal(await storage.updateOrder(id,{status:'cancelled'},pending!),undefined);
  assert.equal(current(id).tracking_no,'');
  assert.deepEqual(received,[id]);
  assert.equal(one('SELECT roastery_id FROM roastery_assignments WHERE order_id=?',id).roastery_id,2);
  const po=one('SELECT * FROM purchases WHERE id=?',current(id).auto_purchase_id);
  assert.equal(po.supplier_id,2);
  assert.equal(JSON.parse(po.items).length,2);
  assert.equal(one('SELECT count(*) n FROM purchases').n,1);
  const j=job(id);
  assert.match(j.text,/^2\. 가상 거래처/);
  assert.match(j.text,/코튼 블렌드 1kg \* 5/);
  assert.match(j.text,/실크 블렌드 1kg \* 1/);
  assert.match(j.text,/문 앞에 놓아주세요/);
  assert.doesNotMatch(j.text,/드립백|DEMO|196000|example.invalid/);
  assert.equal(j.excludedCount,1);
  assert.equal(j.issue?.lines.length,3);
  assert.equal(j.issue?.method,'deferred');
  assert.equal(j.issue?.ceo,'정예시');
  assert.equal(j.amount,215600);
  assert.equal(flow.detail(id,false)?.issue,null);
  assert.equal(flow.detail(id,false)?.canShare,false);
  await assert.rejects(flow.share(id,manager.id,j.revision,true));
  await assert.rejects(flow.share(id,owner.id,j.revision,false));
  assert.equal(soap.length+sms.length,0);
  const submitted=flow.share(id,owner.id,j.revision,true);
  await assert.rejects(flow.share(id,owner.id,j.revision,true));
  await submitted;
  flow.tick(dueAt+15000);
  assert.equal(soap.length,1);
  assert.match(soap[0],/<PurposeType>1<\/PurposeType>/);
  assert.match(soap[0],/<AmountTotal>196000<\/AmountTotal>/);
  assert.match(soap[0],/드립백 10개입/);
  assert.match(soap[0],/<ForceIssue>false<\/ForceIssue>/);
  assert.equal(sms.length,1);
  assert.match(sms[0],/2번.+가상 거래처/);
  assert.match(sms[0],/215,600원/);
  assert.match(sms[0],/코튼 블렌드 1kg × 5/);
  assert.doesNotMatch(sms[0],/김예시|문 앞|커피로|000-0000/);
  assert.equal(job(id).stage,'complete');
  assert.equal(job(id).tax,'issued');
  assert.equal(job(id).sms,'accepted');
  assert.equal(one('SELECT count(*) n FROM payments').n,0);
});

test('manual, cancelled, staff, sample, expired or disabled do not auto-confirm',()=>{
  const manual=order(buyer().id),cancelled=order(buyer().id),sample=order(buyer().id),staff=order(buyer().id);
  set("UPDATE orders SET status='done' WHERE id=?",manual.id);
  set("UPDATE orders SET status='cancelled' WHERE id=?",cancelled.id);
  set("UPDATE orders SET is_sample=1 WHERE id=?",sample.id);
  set("INSERT INTO staff_bean_orders VALUES(1,'sample','test',?,1)",staff.id);
  flow.tick(staff.createdAt+26000);
  for(const o of [manual,cancelled,sample,staff])assert.equal(job(o.id),null);
  const expired=order(buyer().id);
  flow.tick(expired.createdAt+360000);
  assert.equal(current(expired.id).status,'pending');
  const stopped=order(buyer().id);
  flow.config(false,1,owner.id);
  flow.config(true,2,owner.id);
  flow.tick(stopped.createdAt+30000);
  assert.equal(current(stopped.id).status,'pending');
  assert.equal(job(stopped.id),null);
  assert.equal(received.length,1);
});

test('edited preview blocks issuance, then separate transfer orders of equal value issue individually',async()=>{
  const id=place();
  const stale=job(id);
  set("UPDATE orders SET note='바뀐 메모' WHERE id=?",id);
  await assert.rejects(flow.share(id,owner.id,stale.revision,true));
  assert.equal(job(id).stage,'ready');
  assert.equal(job(id).issue?.method,'transfer');
  await acknowledge(id);
  const second=place();
  await acknowledge(second);
  assert.equal(job(second).tax,'issued');
  assert.equal(soap.length,3);
  assert.equal(sms.length,3);
  assert.notEqual(soap[1],soap[2]);
});

test('manual exclusions, card, missing CEO, duplicate draft, changed customer and missing supplier are held',async()=>{
  const count=soap.length;
  const card=place('card');
  assert.match(job(card).taxNote,/카드/);
  assert.equal(job(card).issue,null);
  await acknowledge(card);
  const ex=place();
  set("INSERT INTO tax_invoice_order_exclusions(environment,order_id,active,excluded_by,excluded_at) VALUES('production',?,1,1,1)",ex);
  assert.equal(job(ex).tax,'excluded');
  assert.equal(job(ex).issue,null);
  await acknowledge(ex);
  const missing=order(customer('신규',{bizRegNo:'0000000000'}).id);
  flow.tick(missing.createdAt+26000);
  assert.match(job(missing.id).taxNote,/사업자등록번호/);
  const id=place();
  set("UPDATE customers SET tax_email='other@example.invalid' WHERE id=?",current(id).customer_id);
  assert.match(job(id).taxNote,/바뀌/);
  const duplicate=place();
  const blob=JSON.stringify({supplier,buyer:{corpNum:corp,ceo:'예시'},date:job(duplicate).issue!.date,amount:140000,tax:14000});
  set("INSERT INTO tax_invoice_drafts(id,environment,fingerprint,payload,created_at) VALUES('ambiguous','production','ambiguous',?,?)",blob,Date.now());
  assert.match(job(duplicate).taxNote,/중복/);
  set("UPDATE tax_invoice_drafts SET state='discarded' WHERE id='ambiguous'");
  const noCeo=place();
  set("UPDATE tax_invoice_drafts SET environment='test' WHERE environment='production'");
  assert.match(job(noCeo).taxNote,/대표자명/);
  set("UPDATE tax_invoice_drafts SET environment='production' WHERE environment='test'");
  set("UPDATE suppliers SET name='변경' WHERE id=2");
  const missingSupplier=place();
  assert.equal(job(missingSupplier).canShare,false);
  assert.equal(current(missingSupplier).auto_purchase_id,null);
  set("UPDATE suppliers SET name='클라리멘토' WHERE id=2");
  assert.equal(soap.length,count);
  assert.equal(sms.length,count);
});

test('provider uncertainty, refusal, post-certificate edits and reconciliation never auto-retry',async()=>{
  const count=soap.length,alerts=sms.length;
  const id=place();
  remote.mode='timeout';
  await acknowledge(id);
  assert.equal(job(id).tax,'unknown');
  assert.equal(job(id).stage,'shared');
  await assert.rejects(acknowledge(id));
  remote.mode='reject';
  const rejected=place();
  await acknowledge(rejected);
  assert.equal(job(rejected).tax,'rejected');
  remote.mode='no-cert';
  const noCert=place();
  await acknowledge(noCert);
  assert.equal(job(noCert).tax,'draft');
  remote.mode='success';
  const edited=place();
  remote.onCertificate=()=>{set("UPDATE orders SET note='발행 전 수정' WHERE id=?",edited);};
  await acknowledge(edited);
  remote.onCertificate=()=>{};
  assert.equal(job(edited).tax,'draft');
  assert.equal(soap.length,count+2);
  assert.equal(sms.length,alerts);
  set("UPDATE tax_invoice_drafts SET state='issued' WHERE id=(SELECT draft_id FROM tax_invoice_order_links WHERE order_id=?)",id);
  const restarted=createBeanFlow(sqlite,services);
  restarted.tick();
  // Two workers might see a reconciled document at the same time.
  createBeanFlow(sqlite,services).tick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sms.length,alerts+1);
  assert.equal(job(id).stage,'complete');
  assert.equal(soap.length,count+2);
});

test('owner alert failures never broadcast, retry or mark successful',async()=>{
  const changed=place();
  let locked=false;
  const alerts=sms.length;
  remote.onIssue=()=>{
    locked=flow.issuing(changed);
    remote.target='00000000001';
  };
  await acknowledge(changed);
  remote.onIssue=()=>{};
  assert.equal(locked,true);
  assert.equal(flow.issuing(changed),false);
  assert.equal(job(changed).sms,'blocked');
  assert.equal(sms.length,alerts);
  remote.sms='unknown';
  const unknown=place();
  const count=sms.length;
  await acknowledge(unknown);
  assert.equal(job(unknown).stage,'review');
  assert.equal(job(unknown).sms,'unknown');
  remote.target=null;
  const blocked=place();
  await acknowledge(blocked);
  assert.equal(job(blocked).sms,'blocked');
  assert.equal(job(blocked).stage,'review');
  flow.tick(Date.now()+1200000);
  assert.equal(sms.length,count+1);
  assert.equal(one('SELECT count(*) n FROM payments').n,0);
});

test('Korean midnight resets order number and keeps previous day reservations',()=>{
  const original=Date.now;
  try {
    Date.now=()=>Date.parse('2025-02-01T23:59:58+09:00');
    const a=order(buyer().id),b=order(buyer().id);
    set("UPDATE orders SET status='cancelled' WHERE id=?",b.id);
    const c=order(buyer().id);
    assert.equal(job(a.id).sequence,1);
    assert.equal(job(c.id).sequence,3);
    Date.now=()=>Date.parse('2025-02-02T00:00:01+09:00');
    const d=order(buyer().id);
    flow.tick(Date.now()+26000);
    assert.equal(job(d.id).sequence,1);
    assert.equal(job(a.id).sequence,1);
    assert.equal(job(a.id).day,'2025-02-01');
    assert.equal(job(d.id).day,'2025-02-02');
  } finally {Date.now=original;}
});

test('SOLAPI owner summary requires a single configured recipient and a positive provider receipt',async()=>{
  process.env.SOLAPI_API_HOST='https://example.invalid';
  process.env.SOLAPI_API_KEY='fixture';
  process.env.SOLAPI_API_SECRET='fixture';
  const {completionSmsTarget,sendCompletionSms}=await import('../../server/alimtalk');
  const prev=globalThis.fetch;
  const messages:any[]=[];
  let reply:object={failedMessageList:[],messageList:[{messageId:'M4Vfixture1234567',statusCode:'2000'}]};
  globalThis.fetch=async(_input,opts)=>{
    messages.push(JSON.parse(String(opts?.body)));
    return Response.json(reply);
  };
  try {
    set("UPDATE alimtalk_settings SET sender='0200000000',alert_on=1,alert_phone='010-0000-0000,010-0000-0001'");
    assert.equal(completionSmsTarget(),null);
    assert.equal(await sendCompletionSms('01000000000','예시','mock'),'blocked');
    assert.equal(messages.length,0);
    set("UPDATE alimtalk_settings SET alert_phone='010-0000-0000'");
    assert.equal(completionSmsTarget(),'01000000000');
    assert.equal(await sendCompletionSms('01000000000','예시','mock'),'accepted');
    assert.equal(messages[0].strict,true);
    assert.deepEqual(messages[0].messages,[{from:'0200000000',to:'01000000000',text:'예시',
      type:'LMS',subject:'니트커피 주문 처리 완료'}]);
    assert.ok(Buffer.byteLength(messages[0].messages[0].subject)<=40);
    reply={groupInfo:{count:{registeredSuccess:1}}};
    assert.equal(await sendCompletionSms('01000000000','예시','mock'),'unknown');
    reply={failedMessageList:[{statusCode:'3010'}]};
    assert.equal(await sendCompletionSms('01000000000','예시','mock'),'rejected');
    set('UPDATE alimtalk_settings SET alert_on=0');
    assert.equal(completionSmsTarget(),null);
    assert.equal(messages.length,3);
  }finally{globalThis.fetch=prev;}
});

test('전용 패키지 거래처는 발주 문구에 패키지 이름이 나온다',()=>{
  flow.config(true,flow.overview().version,owner.id);
  const id=place();
  assert(!job(id).text.includes('전용 패키지'));
  set("UPDATE customers SET package_name='가상 전용 백' WHERE id=?",current(id).customer_id);
  assert(job(id).text.includes('★ 전용 패키지: 가상 전용 백'));
});
