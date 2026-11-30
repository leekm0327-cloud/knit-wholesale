import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import express from 'express';
import {registerTaxInvoices} from '../../server/tax-invoices';
import {orderInvoiceLines} from '../../server/order-invoices';
const db:any=new DatabaseSync(':memory:');db.exec('CREATE TABLE payments(id INTEGER); CREATE TABLE expenses(id INTEGER);');
const app=express();app.use(express.json());const creds={key:'fixture-no-secret',corp:'1111111111',id:'fixture'};
registerTaxInvoices(app,db,(req,res,next)=>{
 if(req.headers['x-role']!=='owner'){res.sendStatus(403);return;}
 (req as any).session={userId:101};
 next();
},()=>{credentialReads++;if(!credentialsAvailable)throw new Error('not configured');return creds;});
let credentialReads=0,credentialsAvailable=true;
const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
const base=`http://127.0.0.1:${(server.address() as any).port}/api/admin/tax-invoices`;
const original=globalThis.fetch;let calls:string[]=[],mode='success',lastIssuedXml='';
globalThis.fetch=(async(input:any,options:any)=>{
 if(String(input).startsWith(base))return original(input,options);
 const method=String(options.headers.SOAPAction).split('/').pop()!.replaceAll('"','');calls.push(method);let value='1';
 if(method==='RegistAndIssueTaxInvoice'){
  lastIssuedXml=String(options.body);
  assert(String(options.body).includes('<SendSMS>false</SendSMS>'));assert(String(options.body).includes('<ForceIssue>false</ForceIssue>'));assert(String(options.body).includes('A &amp; B'));
  if(mode==='timeout')throw new Error('timeout');if(mode==='reject')value='-123';
 }
 if(method==='GetTaxInvoiceStateEX')value='<BarobillState>3011</BarobillState><NTSSendState>4</NTSSendState><NTSSendKey>fixture</NTSSendKey>';
 if(method.startsWith('GetPeriod'))value=mode==='malformed'?'<foo/>':'<CurrentPage>1</CurrentPage><MaxPageNum>2</MaxPageNum><MaxIndex>101</MaxIndex><SimpleTaxInvoiceEx2List><SimpleTaxInvoiceEx2><NTSSendKey>fixture</NTSSendKey><TotalAmount>-1100</TotalAmount></SimpleTaxInvoiceEx2></SimpleTaxInvoiceEx2List>';
 if(method==='GetCertificateRegistURL')value='https://www.barobill.co.kr/fixture';if(method==='GetTaxInvoiceScrapRequestURL')value='https://evil.invalid/';
 return new Response(`<Envelope><Body><${method}Response><${method}Result>${value}</${method}Result></${method}Response></Body></Envelope>`);
}) as typeof fetch;
async function call(path:string,body?:any,role='owner',verb=body?'POST':'GET'){
 const r=await fetch(base+path,{method:verb,headers:{'Content-Type':'application/json','x-role':role},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json().catch(()=>null)};
}
const party={corpNum:creds.corp,name:'A & B',ceo:'Fixture',address:'Fixture address',bizType:'',bizClass:'',contact:'Fixture',email:'fixture@example.invalid'};
const draft={supplier:party,buyer:{...party,corpNum:'2222222222'},date:'2026-09-01',purpose:'2',item:'Fixture',amount:1000,tax:100,remark:''};
db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY,is_store INTEGER,business_name TEXT,biz_reg_no TEXT,tax_email TEXT,email TEXT,manager_name TEXT,default_address TEXT);
 INSERT INTO customers VALUES(1,0,'Buyer','2222222222','buyer@example.invalid','','Buyer','Address'),(2,0,'Other','3333333333','other@example.invalid','','Other','Address');
 CREATE TABLE orders(id INTEGER PRIMARY KEY,order_no TEXT,customer_id INTEGER,customer_snapshot TEXT,items TEXT,discount_amount INTEGER,supply_amount INTEGER,vat INTEGER,total_amount INTEGER,status TEXT,is_store_order INTEGER,is_sample INTEGER,ecount_date TEXT,created_at INTEGER,ecount_sent_at INTEGER);`);
db.transaction=(fn:any)=>()=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
for(let i=1;i<=8;i++)db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(i,'ORDER'+i,i===8?2:1,'{}',JSON.stringify([{name:'A & B',unitPrice:1000,qty:2,amount:2000}]),100,1900,190,2090,i===7?'cancelled':'done',0,0,'2026-09-01',1,null);
const request=(ids:number[])=>({supplier:party,date:'2026-09-01',purpose:'2',groups:[{ids,buyer:draft.buyer}]});
try{
 assert.equal((await call('/production/orders')).data.rows.length,7);
 assert((await call('/production/orders')).data.rows.every((r:any)=>r.needsAttention));
 assert.equal((await call('/production/order-drafts',request([7]))).status,400);
 assert.equal((await call('/production/order-drafts',request([1,8]))).status,400);
 assert.equal((await call('/production/order-drafts',request([1,1]))).status,400);
 const a=(await call('/production/order-drafts',request([1,2]))).data.rows[0];
 assert.equal(a.payload.amount,3800);assert.equal(a.payload.tax,380);assert.equal(a.payload.lines.length,4);assert.equal(a.payload.lines[1].amount,-100);assert.equal(a.payload.lines[0].qty,'2');
 assert.equal((await call('/production/order-drafts',request([2,3]))).status,400);
 assert.equal(db.prepare('SELECT count(*) n FROM tax_invoice_order_links WHERE order_id=3').get().n,0);
 assert.equal((await call(`/production/drafts/${a.id}/discard`,{})).status,200);
 const again=(await call('/production/order-drafts',request([1,2]))).data.rows[0];assert.notEqual(a.id,again.id);
 db.exec("UPDATE orders SET items='[]' WHERE id=1");
 assert.equal((await call(`/production/drafts/${again.id}/issue`,{confirm:again.id,duplicateChecked:true})).status,400);
 assert.equal(calls.filter(c=>c==='RegistAndIssueTaxInvoice').length,0);
 assert.equal((await call('/production/orders')).data.rows.find((r:any)=>r.id===1).state,'changed');
 const pair=(await call('/production/order-drafts',{...request([3]),groups:[{ids:[3],buyer:draft.buyer},{ids:[4],buyer:draft.buyer}]})).data.rows;
 for(const d of pair)assert.equal((await call(`/production/drafts/${d.id}/issue`,{confirm:d.id,duplicateChecked:true})).data.state,'issued');
 assert.equal(calls.filter(c=>c==='RegistAndIssueTaxInvoice').length,2);
 assert.equal((await call(`/production/drafts/${pair[0].id}/discard`,{})).status,400);
 assert.equal((await call('/production/orders/external',{ids:[5],approval:'123456789012345678901234',confirmed:true})).status,200);
 assert.equal((await call('/production/orders')).data.rows.find((r:any)=>r.id===5).state,'external');
 const attentionRows=(await call('/production/orders')).data.rows;
 assert(!attentionRows.find((r:any)=>r.id===3).needsAttention);
 assert(!attentionRows.find((r:any)=>r.id===5).needsAttention);
 assert(attentionRows.find((r:any)=>r.id===1).needsAttention);
 assert.equal((await call('/production/order-drafts',request([5]))).status,400);
 assert.equal((await call('/test/order-drafts',request([5]))).status,200);

 // Unissued sales can include a partial return at its original positive unit price.
 const sale={name:'A & B',unitPrice:30000,qty:4,amount:120000};
 const refund={name:'Silk refund',unitPrice:30000,qty:-1,amount:-30000};
 function addOrder(id:number,items:any[],discount=0){
  const supply=items.reduce((s,i)=>s+i.amount,0)-discount,vat=Math.round(supply/10);
  db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,'ORDER'+id,1,'{}',JSON.stringify(items),discount,supply,vat,supply+vat,'done',0,0,'2026-09-01',1,null);
 }
 addOrder(9,[sale,refund]);addOrder(10,[sale,refund],1000);addOrder(11,[sale]);
 addOrder(12,[refund]);addOrder(13,[{...sale,qty:1,amount:30000},refund]);
 addOrder(14,[sale,{...refund,qty:1}]); // A negative amount must match its quantity and price.
 const refundResult=await call('/production/order-drafts',request([9]));
 assert.equal(refundResult.status,200);
 const refundDoc=refundResult.data.rows[0];
 assert.equal(refundDoc.payload.amount,90000);assert.equal(refundDoc.payload.tax,9000);
 assert.deepEqual(refundDoc.payload.lines[1],{name:'Silk refund',qty:'-1',unitPrice:'30000',amount:-30000,tax:-3000,description:'ORDER9'});
 assert.equal((await call(`/production/drafts/${refundDoc.id}/issue`,{confirm:refundDoc.id,duplicateChecked:true})).data.state,'issued');
 assert(lastIssuedXml.includes('<ChargeableUnit>-1</ChargeableUnit>'));
 assert(lastIssuedXml.includes('<Amount>-30000</Amount><Tax>-3000</Tax>'));
 assert(lastIssuedXml.includes('<AmountTotal>90000</AmountTotal><TaxTotal>9000</TaxTotal><TotalAmount>99000</TotalAmount>'));
 assert.equal((await call('/production/order-drafts',request([9]))).status,400);
 const grouped=(await call('/production/order-drafts',request([10,11]))).data.rows[0].payload;
 assert.equal(grouped.amount,209000);assert.equal(grouped.tax,20900);
 assert.deepEqual(grouped.lines.map((l:any)=>l.amount),[120000,-30000,-1000,120000]);
 assert.equal(grouped.lines.reduce((s:number,l:any)=>s+l.tax,0),grouped.tax);
 for(const id of [12,13,14])assert.equal((await call('/production/order-drafts',request([id]))).status,400);
 addOrder(15,[sale,refund]);
 assert.equal((await call('/production/order-drafts',{...request([15]),groups:[{ids:[15],buyer:draft.buyer},{ids:[14],buyer:draft.buyer}]})).status,400);
 assert.equal(db.prepare('SELECT count(*) n FROM tax_invoice_order_links WHERE order_id=15').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM tax_invoice_order_links WHERE order_id=14').get().n,0);

 // Per-line rounding must keep a tiny return's tax non-positive and preserve total VAT.
 const tinyItems=[...Array.from({length:10},()=>({name:'Tiny sale',qty:1,unitPrice:1,amount:1})),{name:'Tiny return',qty:-1,unitPrice:1,amount:-1}];
 const tinyOrder={items:JSON.stringify(tinyItems),discount_amount:0,supply_amount:9,vat:1,total_amount:10,order_no:'TINY'};
 const tinyLines=orderInvoiceLines([tinyOrder]);
 assert.equal(tinyLines.reduce((s,l)=>s+l.tax,0),1);assert(tinyLines.at(-1).tax<=0);
 for(const invalid of [{...refund,qty:0},{...refund,unitPrice:-30000},{...refund,amount:-29999},{...refund,qty:null}]){
  assert.throws(()=>orderInvoiceLines([{...tinyOrder,items:JSON.stringify([sale,invalid])}]),/수량·단가/);
 }
 assert.throws(()=>orderInvoiceLines([{...tinyOrder,items:JSON.stringify([sale,refund])}]),/합계/);

 // The order detail summary reads only the active local link in the requested environment.
 const summary=(id:number,env='production',role='owner')=>call(`/${env}/orders/${id}/summary`,undefined,role);
 for(const [id,state] of [[1,'changed'],[2,'draft'],[3,'issued'],[5,'external'],[6,'unissued']] as const){
  const r=await summary(id);assert.equal(r.status,200);assert.equal(r.data.state,state);
  assert.equal(r.data.orderId,id);assert.equal(r.data.eligible,true);
  if(id===2)assert.equal(r.data.draftId,again.id); // inactive discarded draft is ignored
 }
 const testDraft=(await summary(5,'test')).data;
 assert.equal(testDraft.state,'draft');assert.notEqual(testDraft.draftId,(await summary(5)).data.draftId);
 for(const [id,change,reason] of [
  [16,"status='pending'",'pending'],[17,'is_sample=1','sample'],
  [18,'is_store_order=1','internal'],[19,'total_amount=0','nonpositive'],
  [20,'total_amount=-100','nonpositive'],[21,"status='cancelled'",'cancelled'],
 ] as const){
  addOrder(id,[sale]);db.exec(`UPDATE orders SET ${change} WHERE id=${id}`);
  const r=(await summary(id)).data;
  assert.equal(r.state,'not_applicable');assert.equal(r.reason,reason);assert.equal(r.eligible,false);assert.equal(r.draftId,null);
 }
 addOrder(22,[sale]);db.exec('UPDATE customers SET is_store=1 WHERE id=2; UPDATE orders SET customer_id=2,is_store_order=-1 WHERE id=22');
 assert.equal((await summary(22)).data.reason,'internal');
 db.exec('UPDATE orders SET is_store_order=0 WHERE id=22');
 assert.equal((await summary(22)).data.eligible,true); // explicit external order on an internal account
 const beforeReadCalls=calls.length,beforeCredentialReads=credentialReads;
 const beforeChanges=db.prepare('SELECT total_changes() n').get().n;
 credentialsAvailable=false;
 assert.equal((await summary(3)).data.state,'issued'); // no API key needed to read a saved record
 assert.equal((await summary(999)).status,404);
 for(const invalid of [0,-1,1.5])assert.equal((await summary(invalid)).status,400);
 assert.equal((await summary(1,'invalid')).status,400);
 for(const role of ['manager','customer',''])assert.equal((await summary(3,'production',role)).status,403);
 assert.equal(credentialReads,beforeCredentialReads);assert.equal(calls.length,beforeReadCalls);
 assert.equal(db.prepare('SELECT total_changes() n').get().n,beforeChanges);
 credentialsAvailable=true;
 const setExcluded=(id:number,excluded:boolean,env='production',role='owner')=>call(`/${env}/orders/${id}/exclusion`,{excluded},role);
 for(const role of ['manager','customer',''])assert.equal((await setExcluded(6,true,'production',role)).status,403);
 assert.equal((await setExcluded(999,true)).status,404);
 assert.equal((await call('/production/orders/6/exclusion',{excluded:'false'})).status,400);
 for(const id of [2,3,5,7])assert.equal((await setExcluded(id,true)).status,400);
 const invoiceCount=()=>db.prepare('SELECT count(*) n FROM tax_invoice_drafts').get().n;
 const excludeEvents=()=>db.prepare("SELECT * FROM tax_invoice_order_exclusions WHERE environment='production' AND order_id=6").get();
 const beforeDocs=invoiceCount(),beforeRemote=calls.length,originalOrder=db.prepare('SELECT * FROM orders WHERE id=6').get();
 credentialsAvailable=false;
 assert.equal((await setExcluded(6,true)).data.state,'excluded');
 const firstExclusion=excludeEvents();
 assert.equal(firstExclusion.excluded_by,101);assert.equal(firstExclusion.active,1);
 assert.equal((await setExcluded(6,true)).data.state,'excluded');
 assert.deepEqual(excludeEvents(),firstExclusion);
 assert.equal((await summary(6)).data.state,'excluded');assert.equal((await summary(6,'test')).data.state,'unissued');
 let orderRows=(await call('/production/orders')).data.rows;
 assert.equal(orderRows.find((r:any)=>r.id===6).state,'excluded');
 assert.equal(orderRows.find((r:any)=>r.id===6).needsAttention,false);
 assert.equal(orderRows.find((r:any)=>r.id===4).state,'issued');
 credentialsAvailable=true;
 assert.equal((await call('/production/order-drafts',request([15,6]))).status,400);
 assert.equal((await call('/production/orders/external',{ids:[15,6],approval:'222222222222222222222222',confirmed:true})).status,400);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM tax_invoice_order_links WHERE order_id IN (6,15)').get().n,0);
 assert.equal(invoiceCount(),beforeDocs);assert.equal(calls.length,beforeRemote);
 assert.deepEqual(db.prepare('SELECT * FROM orders WHERE id=6').get(),originalOrder);
 assert.equal((await setExcluded(6,false)).data.state,'unissued');
 const restoration=excludeEvents();assert.equal(restoration.active,0);assert.equal(restoration.restored_by,101);
 assert.equal((await setExcluded(6,false)).data.state,'unissued');assert.deepEqual(excludeEvents(),restoration);
 orderRows=(await call('/production/orders')).data.rows;
 assert.equal(orderRows.find((r:any)=>r.id===6).needsAttention,true);
 assert.equal((await summary(6)).data.state,'unissued');
 const race=await Promise.all([setExcluded(6,true),call('/production/order-drafts',request([6]))]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,400]);
 const stateAfterRace=(await summary(6)).data.state;
 assert.equal(stateAfterRace,race[0].status===200?'excluded':'draft');
 if(stateAfterRace==='excluded'){
  await setExcluded(6,false);
  assert.equal((await call('/production/order-drafts',request([6]))).status,200);
 }
 assert.equal((await setExcluded(6,true)).status,400);
 console.log('PASS owner-only order invoice exclusions, restoration, local audit, environment isolation and atomic conflict handling');
 // A linked invoice whose order changed must not silently look issued.
 db.exec("UPDATE orders SET status='cancelled' WHERE id=3");
 assert.equal((await summary(3)).data.state,'changed');
 console.log('PASS read-only order summary: owner permission, input validation, eligibility, active link, changed orders, environment isolation, no credentials or remote calls');
 assert.equal(db.prepare('SELECT count(*) n FROM payments').get().n,0);
 console.log('PASS full order lines and discounts, partial returns through mocked issuance, signed quantities and VAT rounding, aggregate totals, non-positive order rejection, mixed buyer and duplicate rejection, atomic reservation rollback, discard and rebuild, changed-order block, equal-value distinct orders, external linkage, environment isolation');
}finally{globalThis.fetch=original;server.close();db.close();}
