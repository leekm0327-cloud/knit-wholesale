import assert from 'node:assert/strict';
import {after, afterEach, test} from 'node:test';
import {createOrderDrafts} from '../../server/order-invoices';
import {createBeanFlow} from '../../server/bean-flow';
import {sqlite,flow,services,remote,sms,soap,owner,manager,customer,order,bean,other,supplier,corp} from './fixtures/bean-flow';

const one=(sql:string,...args:any[])=>sqlite.prepare(sql).get(...args) as any;
const set=(sql:string,...args:any[])=>sqlite.prepare(sql).run(...args);
const job=(id:number)=>flow.detail(id,true)!;
const read=(id:string)=>one('SELECT * FROM tax_invoice_drafts WHERE id=?',id);
const acknowledge=(id:number)=>flow.share(id,owner.id,job(id).revision,!!job(id).issue);
flow.config(true,0,owner.id);
after(()=>sqlite.close());
afterEach(()=>{
  remote.lookup='-21002';
  remote.mode='success';
  remote.onCertificate=remote.onLookup=()=>{};
});

let seq=0;
function prepare(method='transfer'){
  const c=customer('가상 카페 '+(++seq),{paymentMethod:method});
  const o=order(c.id,[[bean,5],[other,1]]);
  flow.tick(job(o.id).dueAt);
  const date=one('SELECT day FROM bean_flow_jobs WHERE order_id=?',o.id).day;
  const [doc]=createOrderDrafts(sqlite,'production',supplier.corpNum,{
    supplier,date,purpose:'1',groups:[{ids:[o.id],buyer:{
      corpNum:corp,ceo:'정예시',name:c.businessName,address:c.defaultAddress,
      contact:c.managerName,email:c.taxEmail,
    }}],
  });
  return {id:o.id,key:doc.id as string,doc:doc.payload};
}

test('an acknowledged matching receipt uses its original key and all items exactly once',async()=>{
  for(const method of ['transfer','deferred']){
    const {id,key}=prepare(method);
    const count=one('SELECT count(*) n FROM tax_invoice_drafts').n;
    const calls=soap.length, alerts=sms.length, checks=remote.lookups.length;
    const preview=job(id);
    assert.equal(preview.tax,'draft');
    assert.equal(preview.issue?.method,method);
    assert.equal(preview.issue?.lines.length,2);
    assert.doesNotMatch(preview.text,/드립백/);
    assert.equal(flow.detail(id,false)?.issue,null);
    await assert.rejects(flow.share(id,manager.id,preview.revision,true));
    await assert.rejects(flow.share(id,owner.id,preview.revision,false));
    assert.equal(remote.lookups.length,checks);
    remote.lookup=method==='transfer'?'-21002':'<BarobillState>-21002</BarobillState>';
    const first=acknowledge(id);
    await assert.rejects(flow.share(id,owner.id,preview.revision,true));
    await first;
    assert.equal(one('SELECT count(*) n FROM tax_invoice_drafts').n,count);
    assert.equal(remote.lookups.length,checks+1);
    assert.ok(remote.lookups[checks].includes('<MgtKey>'+key+'</MgtKey>'));
    assert.equal(soap.length,calls+1);
    assert.ok(soap[calls].includes('<MgtNum>'+key+'</MgtNum>'));
    assert.match(soap[calls],/드립백/);
    assert.match(soap[calls],/<PurposeType>1<\/PurposeType>/);
    assert.equal(read(key).state,'issued');
    assert.equal(job(id).stage,'complete');
    assert.equal(sms.length,alerts+1);
    assert.equal(one('SELECT count(*) n FROM payments').n,0);
  }
});

test('a confirmed issue, an external link or an existing remote invoice never issues again',async()=>{
  const calls=soap.length,alerts=sms.length,checks=remote.lookups.length;
  for(const state of ['issued','external','remote']){
    const {id,key}=prepare();
    if(state==='remote') remote.lookup='<BarobillState>3014</BarobillState>';
    else set('UPDATE tax_invoice_drafts SET state=? WHERE id=?',state,key);
    await acknowledge(id);
    assert.equal(job(id).stage,'complete');
    assert.equal(read(key).state,state==='external'?'external':'issued');
  }
  assert.equal(soap.length,calls);
  assert.equal(remote.lookups.length,checks+1);
  assert.equal(sms.length,alerts+3);
});

test('changed amounts, recipient, date, line items, purpose or ambiguous links are held with an alert',async()=>{
  const calls=soap.length,alerts=sms.length,checks=remote.lookups.length;
  for(const variant of ['amount','buyer','date','item','purpose','email','claim','multi','changed','uncertain','excluded','card']){
    const {id,key,doc}=prepare(variant==='card'?'card':'transfer');
    if(variant==='amount'){doc.amount+=100;doc.tax+=10;doc.lines[0].amount+=100;doc.lines[0].tax+=10;}
    if(variant==='buyer')doc.buyer.corpNum='0000000000';
    if(variant==='date')doc.date='2020-01-01';
    if(variant==='item')doc.lines[0].name='다른 원두';
    if(variant==='purpose')doc.purpose='2';
    if(variant==='email')doc.buyer.email='wrong@example.invalid';
    if(variant==='claim')set("UPDATE tax_invoice_drafts SET remote_state='{}' WHERE id=?",key);
    if(variant==='multi')set("INSERT INTO tax_invoice_order_links(environment,order_id,draft_id,snapshot) VALUES('production',-1,?,'other')",key);
    if(variant==='changed')set("UPDATE tax_invoice_order_links SET snapshot='changed' WHERE draft_id=?",key);
    if(variant==='uncertain')set("UPDATE tax_invoice_drafts SET state='unknown' WHERE id=?",key);
    if(variant==='excluded')set("INSERT INTO tax_invoice_order_exclusions(environment,order_id,active,excluded_by,excluded_at) VALUES('production',?,1,1,1)",id);
    set('UPDATE tax_invoice_drafts SET payload=? WHERE id=?',JSON.stringify(doc),key);
    assert.equal(job(id).issue,null,variant);
    await acknowledge(id);
    assert.ok(job(id).problem,variant);
    assert.ok(one("SELECT 1 FROM notifications WHERE type='order_automation' AND link=?",'/admin/orders/'+id));
  }
  assert.equal(soap.length,calls);
  assert.equal(remote.lookups.length,checks);
  assert.equal(sms.length,alerts);
});

test('timeouts, unexpected states and provider errors never issue or retry on restart',async()=>{
  const calls=soap.length,alerts=sms.length;
  for(const state of ['timeout','-10002','<BarobillState>1000</BarobillState>','<BarobillState>5031</BarobillState>','invalid']){
    const {id,key}=prepare();
    remote.lookup=state;
    await acknowledge(id);
    assert.match(job(id).problem,/보류/);
    assert.equal(read(key).state,'draft');
    await assert.rejects(acknowledge(id));
    createBeanFlow(sqlite,services).tick();
  }
  assert.equal(soap.length,calls);
  assert.equal(sms.length,alerts);
});

test('a replaced document invalidates an open confirmation, and concurrent edits block submission',async()=>{
  const calls=soap.length,alerts=sms.length;
  const original=prepare();
  const preview=job(original.id);
  set("UPDATE tax_invoice_drafts SET id='changed-id' WHERE id=?",original.key);
  set("UPDATE tax_invoice_order_links SET draft_id='changed-id' WHERE draft_id=?",original.key);
  await assert.rejects(flow.share(original.id,owner.id,preview.revision,true));
  const {id,key}=prepare();
  remote.onLookup=()=>set("UPDATE tax_invoice_drafts SET payload=json_set(payload,'$.buyer.email','different@example.invalid') WHERE id=?",key);
  await acknowledge(id);
  assert.equal(read(key).state,'draft');
  remote.onLookup=()=>{};
  const second=prepare();
  remote.onCertificate=()=>set("UPDATE orders SET note='변경' WHERE id=?",second.id);
  await acknowledge(second.id);
  assert.equal(read(second.key).state,'draft');
  assert.equal(soap.length,calls);
  assert.equal(sms.length,alerts);
});
