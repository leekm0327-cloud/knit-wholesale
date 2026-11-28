import assert from 'node:assert/strict';
import { describeShippingNotice, groupPackingLines, readShippingSheetRows, selectShippingView, suggestShippingColumns, validateShippingDraft } from '../../shared/roastery-shipping-ui';

assert.deepEqual(groupPackingLines([{name:'Cotton',weight:'1kg',qty:2},{name:'Cotton',weight:'200g',qty:1},{name:'Cotton',weight:'1kg',qty:3}]),
  [{name:'Cotton',weight:'1kg',qty:5},{name:'Cotton',weight:'200g',qty:1}]);
const rows=readShippingSheetRows([['Order','Tracking'],['ORD1',' 00-1234-5678 '],['',''],['ORD2',123456789],['ORD3','1e12']],0,{order:0,tracking:1},'CJ');
assert.deepEqual(rows.map(r=>r.sourceLine),[2,4,5]);
assert.equal(rows[0].tracking,'0012345678');
assert.equal(rows[1].tracking,'');
assert.match(validateShippingDraft(rows[1]),/앞자리 0/);
assert.match(validateShippingDraft(rows[2]),/8~30자리/);
assert.equal(validateShippingDraft(rows[0]),'');
assert.throws(()=>readShippingSheetRows([],0,{order:0,tracking:0},'CJ'),/각각 선택/);
assert.equal(selectShippingView('notice',false),'missing');
assert.equal(selectShippingView('notice',true),'notice');
assert.equal(describeShippingNotice({state:'accepted',updatedAt:0},0).tone,'ok');
assert.match(describeShippingNotice({state:'accepted',updatedAt:0},0).detail,/고객 수신 여부는 확인되지/);
assert.equal(describeShippingNotice({state:'claimed',updatedAt:0},119_999).tone,'working');
assert.equal(describeShippingNotice({state:'claimed',updatedAt:0},120_000).tone,'warning');
assert.equal(describeShippingNotice({state:'not_accepted',updatedAt:0},1).tone,'warning');

assert.deepEqual(suggestShippingColumns(['고객명', '주문 번호', '운송장번호']),{order:1,tracking:2});
assert.deepEqual(suggestShippingColumns(['tracking', 'order_no', '송장 번호']),{order:1,tracking:-1});
console.log('roastery UX: packing, workbook row mapping and notice semantics passed');

// Synthetic orders and ledger only. No external provider request or production data.
const {fixture}=await import('./roastery-shipping.fixture');
const {app,db}=fixture();
db.exec("INSERT INTO cj_ready_notice_attempts VALUES(1,'accepted',100,101),(5,'not_accepted',100,102),(8,'claimed',100,103)");
db.exec("INSERT INTO partial_dispatch_notices VALUES(2,1,4,'private-fixture-template','unknown',100,104)");
const server=app.listen(0,'127.0.0.1');
await new Promise<void>(resolve=>server.once('listening',resolve));
try{
  const port=(server.address() as {port:number}).port;
  async function read(id:number,path='/api/roastery/orders'){
    const r=await fetch('http://127.0.0.1:'+port+path,{headers:{'x-test-user':String(id)}});
    assert.equal(r.status,200);
    return await r.json();
  }
  const a=await read(1),b=await read(2),owner=await read(3,'/api/admin/roastery-shipping');
  assert.deepEqual(a.find((o:any)=>o.id===1).notice,{state:'accepted',updatedAt:101,kind:'ready'});
  assert.equal(a.find((o:any)=>o.id===2).notice,null);
  assert.deepEqual(a.find((o:any)=>o.id===2).firstDispatchNotice,{state:'not_accepted',updatedAt:104,kind:'first_dispatch'});
  assert.ok(!JSON.stringify(a).includes('private-fixture-template'));
  assert.ok(!a.some((o:any)=>o.id===5||o.id===8));
  assert.deepEqual(b.find((o:any)=>o.id===5).notice,{state:'not_accepted',updatedAt:102,kind:'ready'});
  assert.ok(!b.some((o:any)=>o.id===1||o.id===8));
  assert.ok(!owner.some((o:any)=>o.id===8));
  assert.deepEqual(a[0].recipient,{business:a[0].recipient.business});
  assert.equal(db.prepare('SELECT count(*) count FROM cj_ready_notice_attempts').get().count,3);
  console.log('roastery UX: packing, workbook row mapping, notice semantics and read-only scoped projection passed');
}finally{server.close();db.close();}
