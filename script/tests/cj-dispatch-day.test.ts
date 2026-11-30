import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'knit-cj-day-fixture-'));
Object.assign(process.env,{
  SOLAPI_API_HOST:'https://api.solapi.com',SOLAPI_API_KEY:'fixture',SOLAPI_API_SECRET:'fixture',
  SOLAPI_CJ_READY_TEMPLATE_ID:'fixture-template',CJ_READY_NOTICE_EXPECTED_PFID:'fixture-channel',
  CJ_READY_NOTICE_ENABLED:'true',CJ_READY_NOTICE_RECIPIENT_SCOPE:'verified_external',
  CJ_READY_NOTICE_MONTHLY_CAP:'3',CJ_READY_NOTICE_UNIT_CEILING_TENTHS_KRW:'100',CJ_READY_NOTICE_MONTHLY_BUDGET_TENTHS_KRW:'300',
});
const {fixture}=await import('./roastery-shipping.fixture');
const {sqlite}=await import('../../server/storage');
const {readDispatch}=await import('../../server/roastery-dispatch');
const {deliverCjDispatchDayNotice}=await import('../../server/cj-ready-notice');
const {dispatchDayKst}=await import('../../shared/roastery-dispatch');
sqlite.exec("UPDATE alimtalk_settings SET enabled=1,pf_id='fixture-channel',sender='01076543210' WHERE id=1");
const {app,db}=fixture(0);
db.exec(`
 ALTER TABLE customers ADD COLUMN phone TEXT DEFAULT '';
 ALTER TABLE customers ADD COLUMN is_store INTEGER DEFAULT 0;
 ALTER TABLE customers ADD COLUMN biz_verified INTEGER DEFAULT 1;
 UPDATE customers SET business_name='가상 거래처',phone='01077778888' WHERE id=4;
 UPDATE suppliers SET name='클라리멘토' WHERE id=10;
 UPDATE orders SET customer_snapshot=json_set(customer_snapshot,'$.phone','01077778888'),status='done' WHERE id!=6;
 UPDATE orders SET is_store_order=1 WHERE id=4;
`);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const address=server.address();assert(address&&typeof address!=='string');
const origin='http://127.0.0.1:'+address.port;
const originalFetch=globalThis.fetch;const originalNow=Date.now;
let now=Date.parse('2026-12-01T14:59:51Z'); // 23:59 KST. Cross midnight below, not the billing boundary.
Date.now=()=>now;
const sends:Array<Record<string,string>>=[];
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input.toString());
  if(url.origin===origin)return originalFetch(input,init);
  assert.equal(url.origin,'https://api.solapi.com','Any provider request must be intercepted');
  if(url.pathname==='/kakao/v2/templates/fixture-template')return Response.json({content:'#{주문번호} #{송장번호}'});
  assert.equal(url.pathname,'/messages/v4/send-many/detail');
  const payload=JSON.parse(String(init?.body));
  assert.equal(payload.messages.length,1);
  const message=payload.messages[0];assert.equal(message.type,'ATA');assert.equal(message.kakaoOptions.disableSms,true);
  sends.push(message.kakaoOptions.variables);
  return Response.json({failedMessageList:[],messageList:[{messageId:'M4Vfixture0000'+sends.length,statusCode:'2000'}]});
};
const post=async(id:number,body:object,user=1)=>fetch(origin+(user===3?'/api/admin/roastery-shipping/':'/api/roastery/orders/')+id+'/consignments',
 {method:'POST',headers:{'x-test-user':String(user),'content-type':'application/json'},body:JSON.stringify(body)});
const input=(id:number,numbers:string[],completion='partial',dispatchDay=dispatchDayKst())=>({
 revision:readDispatch(db,id).revision,requestKey:randomUUID(),method:'parcel',carrier:'CJ',trackings:numbers,completion,dispatchDay,
});
const ledger=()=>db.prepare('SELECT order_id,dispatch_day,state,consignment_id FROM cj_dispatch_day_notices ORDER BY dispatch_day,order_id').all();
async function settled(count:number){
  for(let i=0;i<80;i++){
    const rows=ledger();
    if(sends.length===count&&rows.length===count&&rows.every(r=>r.state==='accepted'))return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.fail(JSON.stringify({sends,ledger:ledger()}));
}
try{
  const first=input(1,['012345678901','012345678902']);
  assert.equal((await post(1,first)).status,200);await settled(1);
  assert.deepEqual(sends[0],{'#{주문번호}':'TEST-2026-0001','#{송장번호}':'012345678901'});
  assert.deepEqual(readDispatch(db,1).consignments[0].trackings,first.trackings);
  assert.equal((await post(1,first)).status,200);
  assert.equal((await post(1,input(1,['012345678903']))).status,200);
  await settled(1);
  assert.equal((await post(4,input(4,['012345678904'],'complete'))).status,200); // internal
  assert.equal((await post(3,input(3,['012345678905'],'complete'),3)).status,200); // admin
  assert.equal((await post(2,input(2,['012345678906'],'partial','2026-11-30'))).status,200); // recorded, not sent
  assert.equal((await post(7,input(7,['012345678907'],'complete','2026-12-04'))).status,400);
  await settled(1);
  now+=20_000;assert.equal(dispatchDayKst(),'2026-12-02');
  const last=input(1,['012345678908','012345678909'],'complete');
  assert.equal((await post(1,last)).status,200);await settled(2);
  assert.equal(sends[1]['#{송장번호}'],'012345678908');
  assert.deepEqual(ledger().map(r=>r.dispatch_day),['2026-12-01','2026-12-02']);
  const row=ledger()[1];await deliverCjDispatchDayNotice(db,1,row.consignment_id);
  await settled(2);
  db.prepare("INSERT INTO cj_ready_notice_attempts VALUES(999,'accepted',?,?)").run(now,now);
  assert.equal((await post(7,input(7,['012345678910'],'complete'))).status,200); // shared monthly cap saturated
  await settled(2);
  assert.equal(readDispatch(db,7).status,'complete');
  const snapshot=await fetch(origin+'/api/roastery/orders',{headers:{'x-test-user':'1'}}).then(r=>r.json());
  assert.equal(snapshot.find((r:{id:number})=>r.id===1).notice.state,'accepted');
  console.log('PASS: representative waybill, same-day/replay dedupe, KST midnight, old/admin/internal suppression, shared cap, shipment integrity and receipt, no real network');
}finally{
  globalThis.fetch=originalFetch;Date.now=originalNow;
  await new Promise<void>(resolve=>server.close(()=>resolve()));db.close();sqlite.close();
}
