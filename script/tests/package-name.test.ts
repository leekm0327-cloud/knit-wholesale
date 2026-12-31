import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {fixture} from './roastery-shipping.fixture';
import {orderToKakaoText} from '../../shared/kakaoFormat';
import {insertCustomerSchema} from '../../shared/schema';
const {app,db}=fixture(1);
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const base=`http://127.0.0.1:${(server.address() as any).port}`;
const call=async(path:string,user:number,body?:unknown,token?:string)=>{const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-test-user':String(user),origin:base,...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});assert.equal(r.status,200,path);return await r.json() as any;};
try{
  const name='가상 전용 원두 백';
  // 주문이 이미 들어온 뒤에 적어도 그 주문에 바로 보여야 한다. 2번 주문은 다른 거래처(이미 삭제됨)다.
  db.prepare('UPDATE customers SET package_name=? WHERE id=4').run(name);
  db.exec('UPDATE orders SET customer_id=999 WHERE id=2');
  const token=(await call('/api/admin/roastery-links',3,{roasteryId:10,hours:1,requestKey:randomUUID()})).path.split('#')[1];
  for(const orders of [await call('/api/roastery/orders',1),await call('/api/admin/roastery-shipping',3),(await call('/api/roastery-link/orders',0,undefined,token)).orders]){
    assert.equal(orders.find((o:any)=>o.id===1).packageName,name);
    assert.equal(orders.find((o:any)=>o.id===2).packageName,'');
  }
  const order=await call('/api/orders/1',3);
  assert.equal(order.packageName,name);
  assert(orderToKakaoText(order).startsWith(`1. 가상 카페 1\n- ★ 전용 패키지: ${name} (기본 봉투 아님)\n- 주소:`));
  assert(!orderToKakaoText({...order,packageName:''}).includes('패키지'));
  assert(!('packageName' in insertCustomerSchema.shape),'가입자가 스스로 정할 수 없어야 한다');
  console.log('PASS 전용 패키지는 카카오톡 발주 문구, 클라리멘토 화면, 비밀 링크에 나오고 다른 거래처에는 나오지 않는다');
}finally{server.close();db.close();}
