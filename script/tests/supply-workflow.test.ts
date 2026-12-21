import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { initSupplyWorkflow, registerSupplyWorkflow } from '../../server/supply-workflow';
import { supplyLinkIssue } from '../../shared/supply-workflow';
import { staffFeedback } from '../../client/src/lib/staff-feedback';
const sql = new DatabaseSync(':memory:');
const db: any = { exec: (s: string) => sql.exec(s), prepare: (s: string) => sql.prepare(s), transaction: (fn: any) => (...args: any[]) => { sql.exec('BEGIN IMMEDIATE'); try {
        const v = fn(...args);
        sql.exec('COMMIT');
        return v;
    }
    catch (e) {
        sql.exec('ROLLBACK');
        throw e;
    } } };
sql.exec(`CREATE TABLE staff(id INTEGER PRIMARY KEY,name TEXT,active INTEGER); INSERT INTO staff VALUES(1,'직원 A',1),(2,'직원 B',1),(3,'퇴사',0);
CREATE TABLE products(id INTEGER PRIMARY KEY,name TEXT,category TEXT,available INTEGER,sort_order INTEGER);INSERT INTO products VALUES(1,'코튼 블렌드 1kg','blend',1,0),(2,'드립백','bag',1,1),(3,'품절 원두','blend',0,2);
CREATE TABLE product_categories(key TEXT,is_bean INTEGER);INSERT INTO product_categories VALUES('blend',1),('bag',0);
CREATE TABLE supply_orders(id INTEGER PRIMARY KEY AUTOINCREMENT,order_date TEXT,vendor TEXT,body TEXT,amount INTEGER,staff_id INTEGER,staff_name TEXT,created_at INTEGER,updated_at INTEGER);
INSERT INTO supply_orders VALUES(1,'2026-08-01','기존','과거 기록',1000,1,'직원 A',1,1);`);
// Simulate a structured order saved before specifications were a separate column.
sql.exec(`CREATE TABLE supply_record_lines (
  order_id INTEGER NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE,position INTEGER NOT NULL,
  name TEXT NOT NULL,quantity_milli INTEGER NOT NULL,unit_price INTEGER NOT NULL,remark TEXT NOT NULL,
  PRIMARY KEY(order_id,position));
INSERT INTO supply_orders VALUES(2,'2026-08-01','','시험 재료 1kg × 1',1000,1,'직원 A',1,1);
INSERT INTO supply_record_lines VALUES(2,0,'시험 재료 1kg',1000,1000,'');`);
initSupplyWorkflow(db);
initSupplyWorkflow(db);
assert.equal((sql.prepare('SELECT spec FROM supply_record_lines WHERE order_id=2').get() as any).spec,'');
assert.equal((sql.prepare('SELECT count(*) AS n FROM supply_items').get() as any).n,1);
sql.exec('DELETE FROM supply_orders WHERE id=2');
assert.equal((sql.prepare('SELECT amount FROM supply_orders WHERE id=1').get() as any).amount, 1000);
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.session = { staffId: Number(req.headers['x-staff']) || undefined, userId: req.headers['x-admin'] === 'owner' ? 10 : undefined }; next(); });
registerSupplyWorkflow(app, db, (req: any, res, next) => { if (!req.session.staffId) {
    res.status(401).end();
    return;
} next(); }, (req:any,res,next)=>req.session.userId?next():res.sendStatus(403));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(r => server.once('listening', r));
const port = (server.address() as any).port;
async function call(method: string, path: string, body?: any, staff = 1) { const r = await fetch(`http://127.0.0.1:${port}/api/staff${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-staff': String(staff) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; }
try {
    assert.equal((await call('GET', '/bean-stock', undefined, 0)).status, 401);
    assert.equal((await call('GET', '/bean-stock', undefined, 3)).status, 401);
    const products = await call('GET', '/bean-stock');
    assert.deepEqual(products.data.map((r: any) => r.productId), [1, 3]);
    assert.equal(products.data[0].grams, null);
    for (const bad of [-1, 5.5555, '5.5', null]) {
        if (bad !== null)
            assert.equal((await call('PUT', '/bean-stock/1', { kg: bad, minimumKg: 2, tracked: true, version: 0 })).status, 400);
    }
    assert.equal((await call('PUT', '/bean-stock/2', { kg: 5.5, minimumKg: 2, tracked: true, version: 0 })).status, 404);
    assert.equal((await call('PUT', '/bean-stock/1', { kg: 5.5, minimumKg: 6, tracked: true, version: 0 })).status, 200);
    assert.equal((await call('PUT', '/bean-stock/1', { kg: 2.3, minimumKg: 6, tracked: true, version: 0 }, 2)).status, 409);
    assert.equal((await call('GET', '/bean-stock')).data[0].grams, 5500);
    assert.equal((await call('PUT', '/bean-stock/1', { kg: 2.3, minimumKg: 6, tracked: true, version: 1 }, 2)).status, 200);
    const hist = (await call('GET', '/bean-stock/1/history')).data;
    assert.deepEqual(hist.map((r: any) => r.grams), [2300, 5500]);
    assert.equal(hist[0].staffName, '직원 B');
    const req1 = await call('POST', '/bean-stock/1/request', {});
    const req2 = await call('POST', '/bean-stock/1/request', {});
    assert.equal(req1.data.id, req2.data.id);
    assert.equal(req2.data.existing, true);
    let rows = (await call('GET', '/supply-board?month=2026-08')).data;
    assert.equal(rows.find((r: any) => r.id === 1).status, 'recorded');
    assert(rows.some((r: any) => r.id === req1.data.id));
    const order = { orderDate: '2026-07-05', vendor: '매일', body: '우유 2박스', amount: 43190, destination: '매장', expectedDate: '2026-07-06', link: 'https://example.com', note: '' };
    assert.equal((await call('POST', '/supply-board', { ...order, link: 'javascript:alert(1)', status: 'ordered' })).status, 400);
    assert.equal((await call('POST', '/supply-board', { ...order, orderDate: '2026-02-30', status: 'ordered' })).status, 400);
    let request = rows.find((r: any) => r.id === req1.data.id);
    let paid = (await call('POST', `/supply-board/${request.id}/status`, { version: request.updatedAt, status: 'ordered', note: '주문 완료', order }, 2)).data;
    assert.equal(paid.staffId, 2);
    assert.equal(paid.amount, 43190);
    assert.equal((await call('PATCH', `/supply-board/${paid.id}`, { ...order, version: paid.updatedAt }, 1)).status, 403);
    assert((await call('GET', '/supply-board?month=2026-08')).data.some((r: any) => r.id === paid.id));
    const adminBoard = async (pending: boolean, authenticated=true) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/admin/staff/supply-board?from=2026-09-01&to=2026-09-30${pending?'&pending=1':''}`, {headers: authenticated?{'x-admin':'owner'}:{}});
      return {status:response.status,rows:await response.json().catch(()=>[])};
    };
    assert.equal((await adminBoard(true,false)).status,403);
    assert(!(await adminBoard(false)).rows.some((r:any)=>r.id===paid.id));
    assert((await adminBoard(true)).rows.some((r:any)=>r.id===paid.id));
    assert.equal((await call('POST', `/supply-board/${paid.id}/status`, { status: 'partial', version: paid.updatedAt, note: '' })).status, 400);
    let partial = (await call('POST', `/supply-board/${paid.id}/status`, { status: 'partial', version: paid.updatedAt, note: '우유 1박스 누락' })).data;
    assert.equal((await call('POST', `/supply-board/${paid.id}/status`, { status: 'received', version: paid.updatedAt, note: '' })).status, 409);
    let received = (await call('POST', `/supply-board/${paid.id}/status`, { status: 'received', version: partial.updatedAt, note: '나머지 도착' })).data;
    assert.equal(received.receivedBy, '직원 A');
    assert.equal((await call('PATCH', `/supply-board/${paid.id}`, { ...order, version: received.updatedAt }, 2)).status,409);
    const edited = received;
    let refund = (await call('POST', `/supply-board/${paid.id}/status`, { status: 'refund_pending', version: edited.updatedAt, note: '파손' })).data;
    assert.equal((await call('PATCH', `/supply-board/${paid.id}`, {...order, version:refund.updatedAt},2)).status,409);
    let refunded = (await call('POST', `/supply-board/${paid.id}/status`, { status: 'refunded', version: refund.updatedAt, note: '전액 환불 확인' })).data;
    assert.equal(refunded.amount, 43190);
    assert.equal((await call('POST', `/supply-board/${paid.id}/status`, { status: 'ordered', version: refunded.updatedAt, note: '' })).status, 400);
    assert((await call('GET', `/supply-board/${paid.id}/events`)).data.length >= 5);
    assert.equal((await call('POST', '/supply-templates', { name: '우유', vendor: order.vendor, body: order.body, link: order.link, destination: order.destination })).status, 200);
    assert.equal((await call('GET', '/supply-templates')).data.length, 1);
    const fresh = (await call('POST','/supply-board',{...order,status:'ordered'})).data;
    let updated = await call('PATCH',`/supply-board/${fresh.id}`,{...order,body:'우유 3박스',version:fresh.updatedAt});
    assert.equal(updated.status,200); assert.equal(updated.data.body,'우유 3박스');
    assert.equal((await call('PATCH',`/supply-board/${fresh.id}`,{...order,version:fresh.updatedAt})).status,409);
    async function admin(method:string,path:string,body?:any,allow=true) {
        const r=await fetch(`http://127.0.0.1:${port}/api/admin/staff${path}`,{method,headers:{'Content-Type':'application/json','x-admin':allow?'owner':''},body:body?JSON.stringify(body):undefined});
        return {status:r.status,data:await r.json().catch(()=>null)};
    }
    assert.equal((await admin('GET','/supply-board?from=2026-07-01&to=2026-08-31',undefined,false)).status,403);
    assert.equal((await admin('PATCH',`/supply-board/${fresh.id}`,{body:'관리자 수정',version:updated.data.updatedAt},false)).status,403);
    const byAdmin=await admin('PATCH',`/supply-board/${fresh.id}`,{body:'관리자 수정',version:updated.data.updatedAt});
    assert.equal(byAdmin.status,200);assert.equal(byAdmin.data.staffId,1);assert.equal(byAdmin.data.body,'관리자 수정');
    const events=(await call('GET',`/supply-board/${fresh.id}/events`)).data;
    assert.equal(events[0].staffName,'관리자 #10');assert(events[0].note.includes('우유 3박스'));
    const complete=(await call('POST',`/supply-board/${fresh.id}/status`,{status:'received',version:byAdmin.data.updatedAt,note:''})).data;
    assert.equal((await admin('PATCH',`/supply-board/${fresh.id}`,{body:'금지',version:byAdmin.data.updatedAt})).status,409);
    assert.equal((await admin('PATCH',`/supply-board/${fresh.id}`,{body:'금지',version:complete.updatedAt})).status,409);
    assert.equal((await call('PATCH',`/supply-orders/${fresh.id}`,{body:'우회 시도',version:complete.updatedAt})).status,409);
    assert.equal((await admin('GET','/supply-board?from=2026-07-01&to=2026-08-31')).data.find((r:any)=>r.id===fresh.id).body,'관리자 수정');
    // Each item remains queryable. Legacy input and totals cannot override structured records.
    const lines = [
        {name:'  버터   450g ', quantity:2.5, unitPrice:8500, remark:'  냉장  '},
        {name:'우유 1L', quantity:6, unitPrice:2300, remark:''},
        {name:'버터 450g', quantity:1, unitPrice:8000, remark:'추가'},
    ];
    const entry = {orderDate:'2027-01-31',status:'ordered',lines,expectedDate:'',destination:'',note:'',link:''};
    const countOrders = () => (sql.prepare('SELECT count(*) AS n FROM supply_orders').get() as any).n;
    const countBefore = countOrders();
    for (const link of ['가상상점', 'https://', 'javascript:alert(1)', 'https://example.com/' + 'x'.repeat(2000)]) {
        const invalid = await call('POST','/supply-board',{...entry,link});
        assert.equal(invalid.status,400);
        assert.match(invalid.data.message,/구매 링크/);
        assert.equal(staffFeedback(new Error('400: '+JSON.stringify(invalid.data))),supplyLinkIssue(link));
    }
    assert.equal(countOrders(),countBefore);
    const created=await call('POST','/supply-board',{...entry,amount:1,vendor:'legacy',body:'ignored'});
    assert.equal(created.status,200);
    const structured=created.data;
    assert.equal(structured.vendor,'');
    assert.equal(structured.amount,43050);
    assert.equal(structured.lines[0].name,'버터 450g');
    assert.equal(structured.lines[0].remark,'냉장');
    assert.equal(structured.lines[0].quantity,2.5);
    assert.equal(structured.body,'버터 450g × 2.5\n우유 1L × 6\n버터 450g × 1');
    const path='/supply-board/'+structured.id;
    const before={version:structured.updatedAt};
    const badEdit=await call('PATCH',path,{...before,link:'가상상점'});
    assert.equal(badEdit.status,400);
    assert.match(badEdit.data.message,/구매 링크/);
    const view=await admin('GET','/supply-board?from=2027-01-01&to=2027-01-31');
    assert.deepEqual(view.data[0].lines,structured.lines);
    assert.equal((await call('PATCH',path,{...before,amount:10})).status,409);
    assert.equal((await call('PATCH',path,{...before,lines},2)).status,403);
    assert.equal((await call('PATCH',path,{...before,lines:[]})).status,400);
    assert.equal((await call('POST','/supply-board',{...entry,status:'needed'})).status,400);
    for(const bad of [{name:'  '},{quantity:0},{quantity:-3},{quantity:0.0001},{unitPrice:-1},{unitPrice:0.5},{unitPrice:null},{unitPrice:100000000,quantity:2}]) {
        assert.equal((await call('POST','/supply-board',{...entry,lines:[{...lines[0],...bad}]})).status,400);
    }
    assert.equal((await call('GET','/supply-item-names',undefined,3)).status,401);
    assert.deepEqual((await call('GET','/supply-item-names')).data,['버터 450g','우유 1L']);
    const {summarizeItems,lineAmount}=await import('../../shared/supply-lines');
    assert.equal(lineAmount({quantity:1.005,unitPrice:100}),101);
    assert.deepEqual(summarizeItems([structured,{...structured,status:'refunded'},{...structured,status:'cancelled'}])[0],
        {name:'버터 450g',orders:1,quantityMilli:3500,amount:29250});
    const editedRows=await admin('PATCH',path,{...before,lines:[lines[1]]});
    assert.equal(editedRows.data.amount,13800);
    assert.equal(editedRows.data.lines.length,1);
    assert.equal((await call('PATCH',path,{...before,lines})).status,409);
    const after=(await call('POST',path+'/status',{status:'received',note:'',version:editedRows.data.updatedAt})).data;
    assert.deepEqual(after.lines,[lines[1]]);
    assert.equal((await call('PATCH',path,{version:after.updatedAt,lines})).status,409);
    const needed=(await call('POST','/supply-board',{...order,status:'needed'})).data;
    const badConversion=await call('POST','/supply-board/'+needed.id+'/status',{version:needed.updatedAt,status:'ordered',order:{...entry,link:'가상상점'},note:''});
    assert.equal(badConversion.status,400);
    assert.match(badConversion.data.message,/구매 링크/);
    const converted=(await call('POST','/supply-board/'+needed.id+'/status',{version:needed.updatedAt,status:'ordered',order:entry,note:''})).data;
    assert.equal(converted.id,needed.id);
    assert.equal(converted.lines.length,3);
    assert.equal(converted.amount,43050);
    const count=()=>Number((sql.prepare('SELECT COUNT(*) AS n FROM supply_record_lines').get() as any).n);
    const prior=count();
    sql.prepare('DELETE FROM supply_orders WHERE id=?').run(converted.id);
    assert.equal(count(),prior-3);
    assert.equal((await call('GET','/supply-item-names')).data.length,1);
    const catalog=async()=> (await call('GET','/supply-items')).data;
    assert.equal((await call('GET','/supply-items',undefined,3)).status,401);
    assert.equal((await admin('GET','/supply-items',undefined,false)).status,403);
    const base={name:'무염버터',spec:'450g',unitPrice:8100,quantity:2,remark:'냉장'};
    const alternate={...base,name:'버터 무염',spec:'450 g',quantity:1,unitPrice:7700};
    const pack={...base,spec:'200g',unitPrice:4500};
    const send=(data:any[],date='2027-02-10')=>call('POST','/supply-board',{...entry,orderDate:date,lines:data});
    assert.equal((await send([{...base,spec:'1'.repeat(61)}])).status,400);
    const multi=(await send([base,alternate,pack])).data;
    assert.equal(multi.amount,32900);
    assert.equal(multi.body.split('\n')[0],'무염버터 · 450g × 2');
    const legacyClient=await call('PATCH','/supply-board/'+multi.id,{version:multi.updatedAt,lines:[{...base,spec:undefined}]});
    assert.equal(legacyClient.status,409);
    await send([{...base,unitPrice:6800,quantity:1}],'2027-02-02');
    const cancelled=(await send([{...base,unitPrice:1}],'2027-02-12')).data;
    assert.equal((await call('POST','/supply-board/'+cancelled.id+'/status',{version:cancelled.updatedAt,status:'cancelled',note:'취소'})).status,200);
    const all=await catalog();
    const primary=all.find((i:any)=>i.name===base.name && i.spec===base.spec);
    const other=all.find((i:any)=>i.name===alternate.name);
    const small=all.find((i:any)=>i.spec===pack.spec);
    assert.equal(primary.orders,2);assert.equal(primary.lastPrice,8100);
    const merge={action:'merge',sourceId:other.id,targetId:primary.id};
    const change=(v:any)=>admin('POST','/supply-items',v);
    assert.equal((await admin('POST','/supply-items',merge,false)).status,403);
    assert.equal((await change({...merge,targetId:other.id})).status,400);
    assert.equal((await change({...merge,targetId:small.id})).status,409);
    assert.equal((await change(merge)).status,200);
    assert.equal((await change(merge)).status,409);
    initSupplyWorkflow(db);
    const combined=await catalog();
    const grouped=combined.find((i:any)=>i.id===primary.id);
    assert.equal(grouped.lastPrice,7700);assert.equal(grouped.orders,2);
    assert.equal(grouped.aliases[0].name,alternate.name);
    assert(!combined.some((i:any)=>i.id===other.id));
    const read=async()=> (await admin('GET','/supply-board?from=2027-02-01&to=2027-02-28')).data;
    const merged=await read();
    const original=merged.find((o:any)=>o.id===multi.id);
    assert.equal(original.lines[1].name,alternate.name);
    assert.equal(original.lines[1].canonical.name,base.name);
    assert.equal(original.body,multi.body);assert.equal(original.updatedAt,multi.updatedAt);
    assert.equal(original.amount,multi.amount);
    assert.deepEqual(summarizeItems(merged),[
      {name:base.name,spec:base.spec,orders:2,quantityMilli:4000,amount:30700},
      {name:pack.name,spec:pack.spec,orders:1,quantityMilli:2000,amount:9000},
    ]);
    const third=(await send([{...base,name:'무염 버터 450g',spec:''}])).data;
    const thirdId=(await catalog()).find((i:any)=>i.name===third.lines[0].name).id;
    assert.equal((await change({...merge,sourceId:primary.id,targetId:thirdId})).status,200);
    assert.equal((await catalog()).find((i:any)=>i.id===thirdId).aliases.length,2);
    assert.equal((await change({...merge,action:'separate'})).status,409);
    assert.equal((await change({...merge,action:'separate',targetId:thirdId})).status,200);
    assert.deepEqual((await read()).find((o:any)=>o.id===multi.id).lines[1],alternate);
    assert.equal((sql.prepare('SELECT COUNT(*) AS n FROM supply_item_changes WHERE admin_id=10').get() as any).n,4);
    const moved=await call('POST','/supply-board',{...entry,link:'  ',note:'냉장 보관\n가상상점'});
    assert.equal(moved.status,200);
    assert.equal(moved.data.link,'');
    assert.equal(moved.data.note,'냉장 보관\n가상상점');
    assert.deepEqual(moved.data.lines,structured.lines);
    assert.equal(moved.data.amount,structured.amount);
    const linked=await call('POST','/supply-board',{...entry,link:' https://example.org/item?id=2 '});
    assert.equal(linked.status,200);
    assert.equal(linked.data.link,'https://example.org/item?id=2');
    console.log('PASS: migration, roles, last price, grouping, aliases, pack separation, conflicts and restoration');
    console.log('PASS: item rows, server totals, rounding, staff/admin edits, duplicate names, conversion, history and cascade');
    console.log('PASS: additive migration, auth, bean-category privacy, decimals/history/conflicts, duplicate request guard, cross-month pending, validation, purchase/partial receipt/refund lifecycle and receipt attribution');
}
finally {
    await new Promise<void>(r => server.close(() => r()));
    sql.close();
}
