import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import express from 'express';
import session from 'express-session';
import type {Cafe24Config} from '../../server/cafe24-client';
import {registerCafe24Routes} from '../../server/cafe24-routes';
import {careScopes} from '../../server/cafe24-client';
import {faqs} from '../../server/shop-care';

const clock=Date.parse('2026-12-26T03:00:00Z'),site='http://127.0.0.1:5193';
const config:Cafe24Config={mallId:'testmall',shopNo:1,clientId:'c',clientSecret:'s',redirectUri:site+'/api/admin/cafe24/callback',encryptionKey:Buffer.alloc(32,7),version:'2026-09-01'};
let scopes=['mall.read_order','mall.write_order'];
const META='<meta name="google-site-verification" content="keep-me">';
const mall:any={seo:{header_tag:META,mobile_header_tag:''},strip:false,comments:true,
 products:[{product_no:28,product_name:'디카페인',price:'18000.00',retail_price:'18000.00',display:'T'},{product_no:40,product_name:'마켓백',price:'10000.00',retail_price:'15000.00',display:'T'},
  {product_no:29,product_name:'예전 코튼 1kg',price:'30000.00',retail_price:'0.00',display:'T'},{product_no:30,product_name:'예전 울 1kg',price:'30000.00',retail_price:'0.00',display:'F'}],
 articles:[{article_no:14,title:'쿠폰을 어떻게 사용하나요?',content:'예전 답변'},{article_no:12,title:'상품 반품/교환 진행 시, 배송비가 부과되나요?',content:'<p>색상 교환</p>'},{article_no:9,title:'전혀 다른 글',content:'그대로'}],
 orders:[{order_id:'1',canceled:'F',items:[{product_no:29}]},{order_id:'2',canceled:'T',items:[{product_no:29}]},{order_id:'3',canceled:'F',items:[{product_no:11}]}]};
const writes:{path:string;body:any}[]=[];let refuse=false;
const reply=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status});
const fake:typeof fetch=async(input,init)=>{
 const u=new URL(String(input)),p=u.pathname.replace('/api/v2/admin/','');
 if(u.pathname.endsWith('/oauth/token'))return reply({mall_id:'testmall',client_id:'c',access_token:'a',refresh_token:'r',expires_at:new Date(clock+7200000).toISOString(),refresh_token_expires_at:new Date(clock+14*86400000).toISOString(),scopes});
 if(init?.method==='PUT'){
  const body=JSON.parse(String(init.body)).request;writes.push({path:p,body});
  if(refuse)return reply({},403);
  if(p==='seo/setting')for(const k of Object.keys(body))mall.seo[k]=mall.strip?META:mall.comments?body[k]:body[k].replace(/<!--.*?-->/g,'');
  if(p.startsWith('products/'))Object.assign(mall.products.find((x:any)=>'products/'+x.product_no===p),body);
  if(p.startsWith('boards/3/'))Object.assign(mall.articles.find((x:any)=>'boards/3/articles/'+x.article_no===p),body);
  return reply({});
 }
 if(p==='seo/setting')return reply({seo:mall.seo});
 if(p==='products'){const ids=u.searchParams.get('product_no')!.split(',').map(Number);return reply({products:mall.products.filter((x:any)=>ids.includes(x.product_no))});}
 if(p==='boards/3/articles')return reply({articles:mall.articles});
 if(p==='orders'){assert.equal(u.searchParams.get('start_date'),'2026-09-28');return reply({orders:mall.orders});}
 throw Error('unexpected '+p);
};
const db:any=new DatabaseSync(':memory:');
const app=express();app.use(express.json());app.use(session({secret:'t',resave:false,saveUninitialized:true}));
app.use((req:any,_r,next)=>{req.session.userId=1;req.session.adminRole=req.get('x-test-role')||'owner';next();});
registerCafe24Routes(app,db,(_q,_s,n)=>n(),(q:any,s,n)=>q.session.adminRole==='owner'?n():void s.sendStatus(403),{config,fetcher:fake,now:()=>clock});
const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}/api/admin/cafe24`;
let cookie='';
const call=async(path:string,body?:unknown,headers:Record<string,string>={})=>{const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'manual',headers:{'Content-Type':'application/json',Origin:site,cookie,...headers},body:body?JSON.stringify(body):undefined});cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;return r;};
const connect=async(body:object)=>{const url=new URL((await (await call('/connect',body)).json()).url);const back=await call('/callback?code=x&state='+url.searchParams.get('state'));return {scope:url.searchParams.get('scope')!.split(' '),to:back.headers.get('location')};};
const care=async()=>Object.fromEntries((await (await call('/care')).json()).items.map((i:any)=>[i.key,i]));
const run=async(key:string,action:string)=>{const r=await call('/care/'+key,{action});return {status:r.status,...await r.json()};};
try{
 await connect({write:true});
 let s=await (await call('/care')).json();assert.equal(s.connection.canCare,false);assert.deepEqual(s.items,[]);
 assert.equal((await run('price','apply')).status,403);assert.equal(writes.length,0,'nothing is written without permission');
 scopes=[...scopes,...careScopes];
 const c=await connect({care:true});assert.ok(careScopes.every(x=>c.scope.includes(x))&&c.scope.includes('mall.write_order'),'earlier permission is kept');assert.equal(c.to,'/#/admin/shop-care');
 assert.equal((await call('/care',undefined,{'x-test-role':'manager'})).status,403);assert.equal((await call('/care/faq',{action:'apply'},{'x-test-role':'manager'})).status,403);
 assert.equal((await call('/care/faq',{action:'apply'},{Origin:'https://evil.example'})).status,403);
 assert.equal((await run('faq','preview')).status,400);assert.equal((await run('constructor','apply')).status,400);

 let v=await care();assert.deepEqual([v.design.state,v.price.state,v.old.state,v.faq.state],['todo','todo','todo','todo']);
 assert.deepEqual(v.price.lines,['디카페인: 소비자가 18,000원 · 판매가 18,000원']);
 assert.deepEqual(v.old.lines,['예전 코튼 1kg','최근 90일 주문 1건이 있습니다. 주문하신 거래처에 먼저 알려 주세요.']);
 assert.ok(v.faq.lines.includes('바꿀 글 2개')&&v.faq.lines.includes('제목이 달라 건드리지 않는 글: 전혀 다른 글'));
 assert.equal(writes.length,0,'looking changes nothing');

 // 디자인: 미리보기 → 전체 → 끄기. 원래 있던 인증 태그는 그대로다.
 for(const comments of [true,false]){
  mall.comments=comments;
  assert.equal((await run('design','preview')).state,'preview');assert.ok(mall.seo.header_tag.startsWith(META)&&mall.seo.header_tag.includes('/shop/preview.js')&&!mall.seo.header_tag.includes('knit-shop.js'));
  assert.equal((await run('design','apply')).state,'done');assert.equal(mall.seo.header_tag.match(/<script/g).length,1);assert.ok(mall.seo.header_tag.includes(site+'/shop/knit-shop.js')&&mall.seo.mobile_header_tag.includes('knit-shop.css'));
  mall.seo.header_tag+='\n<meta name="later">';
  assert.equal((await run('design','undo')).state,'todo');assert.ok(mall.seo.header_tag.startsWith(META)&&mall.seo.header_tag.includes('later')&&!mall.seo.header_tag.includes('/shop/'));assert.equal(mall.seo.mobile_header_tag,'');
  mall.seo.header_tag=META;
 }
 mall.strip=true;const bad=await run('design','apply');assert.equal(bad.status,502);assert.equal(mall.seo.header_tag,META);mall.strip=false;mall.seo.mobile_header_tag='';

 const p=(no:number)=>mall.products.find((x:any)=>x.product_no===no),a=(no:number)=>mall.articles.find((x:any)=>x.article_no===no);
 assert.equal((await run('price','apply')).state,'done');assert.equal(p(28).retail_price,0);assert.equal(p(28).price,'18000.00');assert.equal(p(40).retail_price,'15000.00','a real sale stays');
 assert.equal((await run('price','undo')).state,'todo');assert.equal(p(28).retail_price,18000);
 assert.equal((await run('old','apply')).state,'done');assert.equal(p(29).display,'F');
 await run('old','undo');assert.deepEqual([p(29).display,p(30).display],['T','F'],'a product that was already hidden stays hidden');
 const f=await run('faq','apply');assert.equal(f.state,'done');assert.equal(a(14).title,faqs[14][0]);assert.ok(a(12).content.includes('3개월 이내'));assert.equal(a(9).content,'그대로');
 const n=writes.length;await run('faq','apply');assert.equal(writes.length,n,'a second press writes nothing');
 a(12).content='<p>대표가 새로 쓴 답변</p>';await run('faq','undo');assert.equal(a(14).content,'예전 답변');assert.equal(a(12).content,'<p>대표가 새로 쓴 답변</p>','a later edit is not overwritten');
 refuse=true;const no=await run('old','apply');assert.equal(no.status,403);assert.equal(p(29).display,'T');refuse=false;
 assert.equal((await run('old','undo')).status,200);assert.equal(p(29).display,'T');
 assert.equal(Object.keys(faqs).length,10);
 console.log('PASS shop care: permission, owner only, preview, apply, undo, later edits kept');
}finally{server.close();}
