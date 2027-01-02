import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {once} from 'node:events';
import {request} from 'node:http';
import {completionResponse,completionHistory,previousSmsResult} from '../../server/completion-sms';
import {app,sqlite,flow,owner,remote,customer,order,sms,soap} from './fixtures/bean-flow';

process.env.SOLAPI_API_HOST='https://example.invalid';
process.env.SOLAPI_API_KEY='fixture';
process.env.SOLAPI_API_SECRET='fixture';
const {sendCompletionSms,sendOrderAlertSms,checkCompletionSms}=await import('../../server/alimtalk');
const to='010-0000-0000'.replaceAll('-',''),from='0200000000';
const text='주문 확정 · 클라리멘토 전송 확인\n세금계산서 발행 · 예시\nDEMO';
const attempt={to,from,text,at:Date.now()};
const row={to,from,text,type:'LMS',dateCreated:new Date(attempt.at).toISOString(),
  messageId:'M4VtestOfReceipt',statusCode:'4000'};
const history=(item:typeof row)=>({messageList:{[item.messageId]:item}});
const original=globalThis.fetch;
after(()=>{globalThis.fetch=original;sqlite.close();});

test('single recipient, carrier, delivered, failure and contradictory responses stay distinct',()=>{
  const parse=(result:unknown)=>completionResponse(result,attempt).kind;
  for(const statusCode of [2000,'2000',3000,'3000',4000,'4000']){
    const item={...row,statusCode};
    const expected=Number(statusCode)===4000?'delivered':'accepted';
    assert.equal(parse({messageList:[item]}),expected);
    assert.equal(parse({failedMessageList:[],groupInfo:{count:{registeredSuccess:1,total:1,registeredFailed:0}},
      messageList:{[row.messageId]:item}}),expected);
  }
  assert.equal(parse({failedMessageList:[{statusCode:'3010'}]}),'rejected');
  for(const reply of [{},null,{groupInfo:{count:{registeredSuccess:1}}},{messageList:[row,row]},
    {messageList:[{...row,to:from}]},{messageList:[{...row,messageId:'G4VnotAnSms'}]},
    {messageList:[{...row,statusCode:'3014'}]},{messageList:[{...row,statusCode:null}]},
    {messageList:[row],groupInfo:{count:{registeredSuccess:0}}},{messageList:[row],failedMessageList:[{statusCode:3010}]},
    {failedMessageList:[{statusCode:'3000'}]},{messageList:{M4VotherMessage:row}}])assert.equal(parse(reply),'unknown');
});

test('history requires exactly one matching completion, not just the right order number',()=>{
  const check=(data:unknown,id?:string)=>completionHistory(data,attempt,id).kind;
  assert.equal(check(history(row)),'delivered');
  assert.equal(check(history({...row,statusCode:'3000'})),'accepted');
  assert.equal(check(history({...row,statusCode:'2062'})),'rejected');
  const rejected={...row,statusCode:'1010'};
  const receipt=completionHistory(history({...rejected,subject:null} as typeof row),attempt);
  assert.equal(receipt.kind,'rejected');
  assert.equal(receipt.missingSubject,true);
  assert.equal(completionHistory(history(rejected),attempt).missingSubject,undefined);
  assert.equal(completionHistory(history({...rejected,type:'SMS'}),attempt).missingSubject,undefined);
  assert.equal(check(history(row),'M4VdifferentId'),'unknown');
  assert.equal(check({messageList:[{...row,text:'접수 DEMO'},row]}),'delivered');
  assert.equal(check({messageList:[row,row]}),'unknown');
  assert.equal(check({...history(row),nextKey:'anotherPage'}),'unknown');
  for(const patch of [{to:from},{from:to},{type:'ATA'},{text:'접수 DEMO'},{dateCreated:'invalid'},
    {statusCode:'9999'},{dateCreated:new Date(attempt.at-120000).toISOString()}])
    assert.equal(check(history({...row,...patch})),'unknown');
});

test('an inconclusive POST leads to a single GET, with no retry and no raw payload in diagnostics',async()=>{
  sqlite.prepare('UPDATE alimtalk_settings SET sender=?,alert_on=1,alert_phone=?').run(from,to);
  const calls:string[]=[];
  let timeout=false;
  globalThis.fetch=async(url,init)=>{
    calls.push(String(init?.method));
    if(timeout)throw Error('private');
    if(init?.method==='POST')return Response.json({groupInfo:{count:{registeredSuccess:1}}});
    const query=new URL(String(url));
    assert.equal(query.pathname,'/messages/v4/list');
    assert.equal(query.searchParams.get('to'),to);
    assert.equal(query.searchParams.get('from'),from);
    return Response.json(history({...row,dateCreated:new Date().toISOString()}));
  };
  try{
    assert.equal(await sendCompletionSms(to,text,'DEMO'),'delivered');
    timeout=true;
    assert.equal(await sendCompletionSms(to,text,'TIMEOUT'),'unknown');
    assert.deepEqual(calls,['POST','GET','POST','GET']);
    const log=sqlite.prepare("SELECT status,detail FROM alimtalk_logs WHERE ref='TIMEOUT'").get() as any;
    assert.equal(log.status,'unknown');
    assert.doesNotMatch(log.detail,/private|DEMO|클라리멘토/);
  }finally{globalThis.fetch=original;}
});

test('new-order alerts no longer treat an empty provider response as success',async()=>{
  sqlite.prepare('UPDATE alimtalk_settings SET sender=?,alert_on=1,alert_phone=?').run(from,to+','+to);
  const calls:string[]=[];
  let submitted:any;
  globalThis.fetch=async(_url,init)=>{
    calls.push(String(init?.method));
    if(init?.method==='POST')submitted=JSON.parse(String(init.body));
    return Response.json({});
  };
  try{
    await sendOrderAlertSms({businessName:'예시',orderNo:'EXAMPLE',totalAmount:1000});
    assert.deepEqual(calls,['POST','GET']);
    assert.equal(submitted.strict,false);
    assert.equal(submitted.messages[0].autoTypeDetect,true);
    assert.equal(submitted.messages[0].subject,undefined);
    assert.equal((sqlite.prepare("SELECT status FROM alimtalk_logs WHERE ref='EXAMPLE'").get() as any).status,'unknown');
  }finally{globalThis.fetch=original;}
});

test('only the owner can reconcile a legacy unknown. No repeat SMS, issue, or unrelated alert updates',async()=>{
  flow.config(true,0,owner.id);
  remote.target=to;remote.sms='unknown';
  const {id,orderNo,totalAmount}=order(customer('예시 거래처').id);
  const job=()=>flow.detail(id,true)!;
  flow.tick(job().dueAt);
  await flow.share(id,owner.id,job().revision,true);
  assert.equal(job().sms,'unknown');
  assert.equal(job().tax,'issued');
  const saved=[sms.length,soap.length];
  const at=(sqlite.prepare('SELECT sms_at FROM bean_flow_jobs WHERE order_id=?').get(id) as any).sms_at;
  const add=sqlite.prepare("INSERT INTO alimtalk_logs(created_at,kind,phone,ref,status,detail) VALUES(?,'alert',?,?,'fail',?)");
  add.run(at,to,orderNo,'새 주문 알림');
  sqlite.prepare(`INSERT INTO alimtalk_logs(created_at,kind,phone,ref,business_name,status,detail)
    VALUES(?,'alert',?,?,'예시 거래처','ok','주문 알림 문자 발송')`).run(at-3600000,to,orderNo);
  add.run(at,to,orderNo,'솔라피 접수 여부 확인 필요 · 자동 재발송 금지');
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if(!address||typeof address==='string')throw Error('fixture');
  const post=(role='owner',payload={})=>new Promise<number>((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:address.port,method:'POST',path:'/api/admin/bean-flow/'+id+'/sms-status',
      headers:{'Content-Type':'application/json','X-Test-Role':role}},res=>{res.resume();resolve(res.statusCode!);});
    req.on('error',reject);req.end(JSON.stringify(payload));
  });
  let calls=0;
  const record={...row,dateCreated:new Date(at).toISOString(),text:sms.at(-1)!};
  let firstChecks=0;
  globalThis.fetch=async(_url,init)=>{
    if(Date.parse(new URL(String(_url)).searchParams.get('startDate')!)<at-500000){
      firstChecks++;
      assert.equal(init?.method,'GET');
      return Response.json(history({...row,messageId:'M4VfirstAlert',statusCode:'3054',
        dateCreated:new Date(at-3600000).toISOString(),text:'[니트커피] 새 주문\n예시 거래처 '+totalAmount.toLocaleString('ko-KR')+'원\n'+orderNo}));
    }
    calls++;
    assert.equal(init?.method,'GET');
    return Response.json(calls===1?history({...record,text:'신규 주문 '+orderNo}):history(record));
  };
  try {
    assert.equal(await post('manager'),403);
    assert.equal(await post('customer'),403);
    assert.equal(await post('owner',{to}),409);
    remote.target=null;
    assert.equal(await post(),409);
    remote.target=to;
    assert.equal(calls,0);
    assert.equal(await post(),200);
    assert.equal(job().sms,'unknown');
    assert.equal(await post(),200);
    assert.equal(job().sms,'delivered');
    assert.equal(job().stage,'complete');
    assert.equal(job().problem,'');
    assert.equal(job().tax,'issued');
    assert.equal(await post(),200);
    flow.tick(Date.now()+300000);
    assert.equal(calls,3);
    assert.deepEqual([sms.length,soap.length],saved);
    const logs=sqlite.prepare('SELECT status,message_id FROM alimtalk_logs WHERE ref=? ORDER BY id').all(orderNo);
    assert.equal(firstChecks,3);
    assert.deepEqual(logs,[{status:'fail',message_id:''},{status:'fail',message_id:'M4VfirstAlert'},{status:'ok',message_id:row.messageId}]);
  }finally{globalThis.fetch=original;server.close();}
});

test('previous results only show known, consistent codes and never expose log text',()=>{
  assert.equal(previousSmsResult('주문 알림 문자 발송','ok'),'');
  assert.equal(previousSmsResult('example (4000)','fail'),'');
  assert.equal(previousSmsResult('example (1010)','unknown'),'');
  assert.equal(previousSmsResult('example (9000)','ok'),'');
  assert.equal(previousSmsResult('example · 이력 조회 → 수신 완료 (4000)','ok'),'솔라피 발송 완료 (4000)');
});

test('receipt and completion remain distinct on repeat reads and an empty lookup cannot authorize another send',async()=>{
  sqlite.prepare('UPDATE alimtalk_settings SET sender=?,alert_on=1,alert_phone=?').run(from,to);
  const ref='REPEAT-DEMO', firstAt=attempt.at-3600000;
  const add=sqlite.prepare("INSERT INTO alimtalk_logs(created_at,kind,phone,ref,business_name,status,detail) VALUES(?,'alert',?,?,?,?,?)");
  add.run(firstAt,to,ref,'예시','ok','주문 알림 문자 발송');
  add.run(attempt.at,to,ref,'','fail','솔라피 접수 여부 확인 필요 · 자동 재발송 금지');
  const incoming={...row,messageId:'M4VexampleAlert',type:'SMS',dateCreated:new Date(firstAt).toISOString(),
    text:'[니트커피] 새 주문\n예시 1,000원\n'+ref};
  const summary={...row,subject:null,statusCode:'1010',text:'예시 완료 '+ref};
  const read=()=>checkCompletionSms(to,summary.text,ref,attempt.at,1000);
  const results=()=>sqlite.prepare('SELECT status,detail,message_id FROM alimtalk_logs WHERE ref=? ORDER BY id').all(ref);
  let empty=false;
  const calls:string[]=[];
  globalThis.fetch=async (url,options)=>{
    calls.push(String(options?.method));
    const params=new URL(String(url)).searchParams;
    if(empty||params.has('messageIds'))return Response.json({messageList:{}});
    const start=Date.parse(params.get('startDate')!);
    return Response.json(history(start<firstAt?incoming:summary));
  };
  try{
    const first=await read();
    assert.equal(first.kind,'rejected');
    assert.equal(first.initial,'솔라피 발송 완료 (4000)');
    const second=await read();
    assert.equal(second.initial,first.initial);
    assert.equal(second.detail,first.detail);
    assert.equal(second.missingSubject,true);
    const before=results();
    empty=true;
    const unknown=await read();
    assert.equal(unknown.kind,'unknown');
    assert.match(unknown.initial!,/이전 확인 결과는 솔라피 발송 완료 \(4000\)/);
    assert.match(unknown.detail,/이전 확인 결과는 필수 입력값 누락 \(1010\)/);
    assert(!unknown.missingSubject);
    assert.deepEqual(results(),before);
    assert.deepEqual(calls,Array(6).fill('GET'));
  }finally{globalThis.fetch=original;}
});

test('verified missing LMS title can only be corrected by an owner once, never from a status check',async()=>{
  remote.target=to;remote.sms='rejected';
  const {id,orderNo}=order(customer('가상 주문자').id);
  const job=()=>flow.detail(id,true)!;
  flow.tick(job().dueAt);
  await flow.share(id,owner.id,job().revision,true);
  const at=(sqlite.prepare('SELECT sms_at FROM bean_flow_jobs WHERE order_id=?').get(id) as any).sms_at;
  const sent=sms.length,issued=soap.length;
  const record={...row,statusCode:'1010',subject:null,dateCreated:new Date(at).toISOString(),text:sms.at(-1)!};
  sqlite.prepare("INSERT INTO alimtalk_logs(created_at,kind,phone,ref,status,detail,message_id) VALUES(?,'alert',?,?,'fail',?,?)")
    .run(at,to,orderNo,'주문 완료 문자 · 접수 거절 (1010)',row.messageId);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if(!address||typeof address==='string')throw Error('fixture');
  const post=(path:string,payload:object={},role='owner')=>new Promise<{status:number;data:any}>((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:address.port,method:'POST',path:'/api/admin/bean-flow/'+id+'/'+path,
      headers:{'Content-Type':'application/json','X-Test-Role':role}},res=>{
      let response='';
      res.on('data',c=>response+=c);
      res.on('end',()=>resolve({status:res.statusCode!,data:response.startsWith('{')?JSON.parse(response):{}}));
    });
    req.on('error',reject);req.end(JSON.stringify(payload));
  });
  let ambiguous=false;
  let differentId=false;
  globalThis.fetch=async(_url,init)=>{
    assert.equal(init?.method,'GET');
    const params=new URL(String(_url)).searchParams;
    if(params.has('messageIds'))return Response.json({messageList:{}});
    assert.equal(params.get('to'),to);
    assert.equal(params.get('from'),from);
    assert.equal(Date.parse(params.get('startDate')!),at-90000);
    assert.equal(Date.parse(params.get('endDate')!),at+90000);
    return Response.json(ambiguous?{}:history(differentId?{...record,messageId:'M4VunrelatedReceipt'}:record));
  };
  try {
    const status=await post('sms-status');
    assert.equal(status.status,200);
    assert.match(status.data.result,/제목 누락/);
    assert.equal(status.data.correction.length,64);
    assert.deepEqual((await post('sms-status')).data,status.data);
    differentId=true;
    const unrelated=await post('sms-status');
    assert.match(unrelated.data.result,/ID 불일치/);
    assert.equal(unrelated.data.correction,null);
    differentId=false;
    const payload={correction:status.data.correction,confirmed:true};
    assert.equal((await post('sms-correction',payload,'manager')).status,403);
    assert.equal((await post('sms-correction',{...payload,to})).status,409);
    assert.equal((await post('sms-correction',{...payload,confirmed:false})).status,409);
    assert.equal((await post('sms-correction',{...payload,correction:'0'.repeat(64)})).status,409);
    ambiguous=true;
    assert.equal((await post('sms-correction',payload)).status,409);
    assert.equal(sms.length,sent);
    ambiguous=false;
    remote.sms='accepted';
    const attempts=await Promise.all([post('sms-correction',payload),post('sms-correction',payload)]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    assert.equal(job().stage,'complete');
    assert.equal(job().sms,'accepted');
    assert.equal((await post('sms-correction',payload)).status,409);
    assert.equal(sms.length,sent+1);
    assert.equal(sms.at(-1),record.text);
    assert.equal(soap.length,issued);
    assert.equal(job().tax,'issued');
  }finally{globalThis.fetch=original;server.close();}
});

test('문자 없이 완료: 소유자만, 완료 문자가 실패한 주문만, 아무것도 보내지 않고 기록만 남긴다',async()=>{
  const buyer=customer('완료 예시').id;
  const open=async(result:typeof remote.sms,target:string|null=to)=>{
    remote.target=to;remote.sms=result;
    const {id}=order(buyer);
    flow.tick(flow.detail(id,true)!.dueAt);
    const revision=flow.detail(id,true)!.revision;
    remote.onIssue=()=>{remote.target=target;};
    await flow.share(id,owner.id,revision,true);
    remote.onIssue=()=>{};remote.target=to;
    return id;
  };
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if(!address||typeof address==='string')throw Error('fixture');
  const post=(id:number,role='owner',payload:object={confirmed:true})=>new Promise<number>((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:address.port,method:'POST',path:'/api/admin/bean-flow/'+id+'/finish-without-sms',
      headers:{'Content-Type':'application/json','X-Test-Role':role}},res=>{res.resume();resolve(res.statusCode!);});
    req.on('error',reject);req.end(JSON.stringify(payload));
  });
  const records=()=>['orders','tax_invoice_drafts','tax_invoice_order_links','purchases']
    .map(t=>JSON.stringify(sqlite.prepare('SELECT * FROM '+t).all()));
  const finished=(id:number)=>sqlite.prepare("SELECT actor_user_id AS actor FROM activity_logs WHERE action='bean.finish_without_sms' AND target_id=?").all(String(id));
  try {
    const rejected=await open('rejected'),unknown=await open('unknown'),blocked=await open('accepted',null),sent=await open('accepted');
    assert.deepEqual([rejected,unknown,blocked,sent].map(id=>flow.detail(id,true)!.sms),['rejected','unknown','blocked','accepted']);
    const before=records(),calls=[sms.length,soap.length];
    assert.equal(await post(rejected,'manager'),403);
    assert.equal(await post(rejected,'owner',{}),409);
    assert.equal(await post(sent),409); // already complete
    for(const id of [rejected,unknown,blocked]){
      const kept=flow.detail(id,true)!.sms;
      assert.equal(await post(id),200);
      const job=flow.detail(id,true)!;
      assert.deepEqual([job.stage,job.problem,job.sms,job.tax],['complete','',kept,'issued']);
      assert.equal(await post(id),409);
      assert.deepEqual(finished(id).map((r:any)=>r.actor),[owner.id]);
    }
    flow.tick(Date.now()+300000);
    assert.deepEqual(records(),before);
    assert.deepEqual([sms.length,soap.length],calls);
    // A review for any other reason can't be closed this way.
    const other=await open('rejected');
    sqlite.prepare("UPDATE bean_flow_jobs SET sms='none' WHERE order_id=?").run(other);
    assert.equal(await post(other),409);
    sqlite.prepare("UPDATE bean_flow_jobs SET sms='rejected' WHERE order_id=?").run(other);
    sqlite.prepare("UPDATE tax_invoice_drafts SET state='unknown' WHERE id=(SELECT draft_id FROM tax_invoice_order_links WHERE order_id=? AND active=1)").run(other);
    assert.equal(await post(other),409);
  }finally{remote.onIssue=()=>{};server.close();}
});
