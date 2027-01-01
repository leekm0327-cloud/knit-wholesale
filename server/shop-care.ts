import type Database from 'better-sqlite3';
import {Cafe24Error,type createCafe24Client} from './cafe24-client';
import type {ShopCare,ShopCareItem,ShopCareKey} from '../shared/cafe24';

/**
 * 자사몰(카페24) 정비. 대표 계정이 '쇼핑몰 정비' 화면에서 누를 때만 카페24 값을 바꾼다.
 * 바꾸기 전 값을 cafe24_shop_care에 남기고, 되돌릴 때는 우리가 넣은 값이 그대로인 것만 되돌린다.
 */
const VERSION=12; // client/public/shop 파일을 바꾸면 올린다
const FAQ_BOARD=3;
const RETAIL=[11,24,25,26,28,38,39,40]; // 지금 파는 상품
const OLD=[29,30,31,32]; // 예전 사업자용 1kg과 샘플

const PHONE='고객센터(010-8412-0613, 평일 09:00–17:00)';
/** 글 번호: [질문, 답변 문단]. 2026-12 대표 확인. */
export const faqs:Record<number,[string,string[]]>={
 14:['쿠폰은 어떻게 사용하나요?',["로그인한 뒤 상품을 주문하시면 주문서에서 쿠폰을 선택해 사용하실 수 있습니다. 가지고 계신 쿠폰은 '마이페이지'의 쿠폰 메뉴에서 확인해 주세요."]],
 13:['발급받은 쿠폰은 어디서 확인하나요?',["로그인한 뒤 '마이페이지'의 쿠폰 메뉴에서 확인하실 수 있습니다."]],
 12:['교환이나 반품을 하면 배송비를 내야 하나요?',['단순 변심으로 교환이나 반품을 하실 경우 반송 비용은 고객님께서 부담하셔야 합니다.\n상품이 잘못 배송되었거나 상품에 문제가 있는 경우에는 니트커피가 부담합니다.','단순 변심으로 인한 교환과 반품은 상품을 받으신 날부터 7일 이내에 신청하실 수 있습니다. 단, 포장을 뜯었거나 훼손한 상품은 단순 변심으로 교환이나 반품을 하실 수 없습니다.','상품에 문제가 있거나 설명과 다른 경우에는 상품을 받으신 날부터 3개월 이내, 그 사실을 알게 된 날부터 30일 이내에 신청하실 수 있습니다.',`보내시기 전에 ${PHONE}로 먼저 연락해 주세요.`]],
 11:['주문 내역은 어디서 확인하나요?',["로그인한 뒤 '마이페이지'의 주문조회에서 주문 내역과 진행 상태를 확인하실 수 있습니다.","회원가입 없이 주문하셨다면 로그인 화면 아래의 '비회원 주문조회'를 이용해 주세요."]],
 10:['아이디나 비밀번호가 기억나지 않아요.',["로그인 화면의 '아이디 찾기' 또는 '비밀번호 찾기'에서 확인하실 수 있습니다.","카카오로 가입하셨다면 '카카오로 시작하기'를 눌러 바로 로그인해 주세요."]],
 9:['회원 정보를 수정하고 싶어요.',["로그인한 뒤 '마이페이지'의 회원 정보 수정에서 변경하실 수 있습니다."]],
 8:['회원 탈퇴는 어떻게 하나요?',["로그인한 뒤 '마이페이지'의 회원 정보 수정 화면 아래에 있는 '회원탈퇴'를 눌러 주세요.",'탈퇴하시면 가지고 계신 적립금과 쿠폰은 모두 사라지며 되돌릴 수 없습니다.']],
 7:['비회원으로 주문했는데 주문번호나 비밀번호가 기억나지 않아요.',['주문번호는 주문하신 뒤 문자나 카카오톡으로 보내 드린 알림에서 확인하실 수 있습니다.',`비밀번호는 주문서에서 직접 정하신 '비회원 주문조회 비밀번호'입니다. 알림을 찾을 수 없거나 비밀번호가 기억나지 않으시면 ${PHONE}로 연락해 주세요. 주문하신 분의 성함과 연락처를 확인한 뒤 도와드리겠습니다.`]],
 6:['비회원 주문 내역은 어떻게 조회하나요?',["쇼핑몰 위쪽의 '마이페이지'를 누른 뒤, 로그인 화면 아래의 '비회원 주문조회'를 눌러 주세요. 주문자명, 주문번호, 비회원 주문 비밀번호를 입력하시면 주문 내역을 확인하실 수 있습니다."]],
 5:['회원가입 없이도 구매할 수 있나요?',["네, 회원가입 없이도 구매하실 수 있습니다. 주문하기를 누른 뒤 로그인 화면에서 '비회원 구매'를 선택해 주세요.","주문서에서 정하시는 '비회원 주문조회 비밀번호'는 나중에 주문을 확인할 때 필요하니 기억해 주세요."]],
};
/** 글 번호가 다른 글로 바뀌어 있으면 덮어쓰지 않도록 예전 제목의 일부를 확인한다. */
const was:Record<number,string>={14:'쿠폰을 어떻게',13:'발급 받은 쿠폰',12:'반품/교환',11:'주문 내역 조회',10:'아이디, 비밀번호',9:'회원정보를 수정',8:'회원 탈퇴',7:'비회원 구매 후 주문번호',6:'비회원의 주문 내역',5:'비회원 구매 가능'};
const html=(paras:string[])=>paras.map(p=>'<p>'+p.replace(/\n/g,'<br>')+'</p>').join('<p><br></p>');
const plain=(s:unknown)=>String(s??'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&#0?39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const won=(n:unknown)=>Number(n).toLocaleString('ko-KR')+'원';

type Client=ReturnType<typeof createCafe24Client>;
type Row={before:any;after:any};
export function createShopCare(db:Database.Database,client:Client,origin:string,now=()=>Date.now()){
 db.exec('CREATE TABLE IF NOT EXISTS cafe24_shop_care (id INTEGER PRIMARY KEY, item TEXT NOT NULL, target TEXT NOT NULL, before_json TEXT NOT NULL, after_json TEXT NOT NULL, created_at INTEGER NOT NULL, undone_at INTEGER)');
 const keep=(item:string,target:string|number,before:unknown,after:unknown)=>db.prepare('INSERT INTO cafe24_shop_care(item,target,before_json,after_json,created_at) VALUES(?,?,?,?,?)').run(item,String(target),JSON.stringify(before),JSON.stringify(after),now());
 const kept=(item:string)=>(db.prepare('SELECT id,target,before_json,after_json FROM cafe24_shop_care WHERE item=? AND undone_at IS NULL ORDER BY id DESC').all(item) as any[]).map(r=>({id:r.id as number,target:Number(r.target),before:JSON.parse(r.before_json),after:JSON.parse(r.after_json)}));
 const close=(id:number)=>db.prepare('UPDATE cafe24_shop_care SET undone_at=? WHERE id=?').run(now(),id);

 const file=(name:string)=>`${origin}/shop/${name}?v=${VERSION}`;
 const tag=(mode:'preview'|'live')=>'<!--knit-shop-->'+(mode==='live'
  ?`<link rel="stylesheet" href="${file('knit-shop.css')}"><script src="${file('knit-shop.js')}"></script>`
  :`<script src="${file('preview.js')}"></script>`)+'<!--/knit-shop-->';
 // 카페24가 주석을 지우더라도 우리가 넣은 줄만 찾아 지운다.
 const strip=(v:string)=>v.replace(/<!--\/?knit-shop-->/g,'').replace(/<link\b[^>]*>|<script\b[^>]*>\s*<\/script>/gi,t=>t.includes(origin+'/shop/')?'':t).trim();
 async function head(){
  const seo=(await client.read('seo/setting'))?.seo;
  if(!seo||typeof seo!=='object')throw new Cafe24Error('invalid_response','카페24 디자인 설정을 읽지 못했습니다. 잠시 후 다시 눌러 주세요.');
  return {header_tag:String(seo.header_tag??''),mobile_header_tag:String(seo.mobile_header_tag??'')};
 }
 const mode=(v:string)=>v.includes('/shop/knit-shop.js')?'live':v.includes('/shop/preview.js')?'preview':'off';
 async function setHead(to:'off'|'preview'|'live'){
  const cur=await head(),next=Object.fromEntries(Object.entries(cur).map(([k,v])=>[k,(strip(v)+(to==='off'?'':'\n'+tag(to))).trim()])) as typeof cur;
  keep('design',0,cur,next);
  await client.put('seo/setting',next);
  const got=await head();
  if(mode(got.header_tag)!==to||mode(got.mobile_header_tag)!==to){
   await client.put('seo/setting',cur);
   throw new Cafe24Error('write','카페24가 디자인 줄을 받아들이지 않아 원래대로 되돌렸습니다. 이 화면을 캡처해 알려 주세요.',502);
  }
 }
 async function products(ids:number[]){
  const list=(await client.read('products',{product_no:ids.join(','),limit:'100'}))?.products;
  if(!Array.isArray(list))throw new Cafe24Error('invalid_response','카페24 상품을 읽지 못했습니다. 잠시 후 다시 눌러 주세요.');
  return list.filter((p:any)=>ids.includes(Number(p.product_no))).map((p:any)=>({no:Number(p.product_no),name:plain(p.product_name),price:Number(p.price),retail:Number(p.retail_price)||0,display:String(p.display)}));
 }
 const falseSale=(p:{price:number;retail:number})=>p.retail>0&&p.retail<=p.price;
 async function articles(){
  const list=(await client.read(`boards/${FAQ_BOARD}/articles`,{limit:'100'}))?.articles;
  if(!Array.isArray(list))throw new Cafe24Error('invalid_response','카페24 FAQ를 읽지 못했습니다. 잠시 후 다시 눌러 주세요.');
  return list.filter((a:any)=>faqs[Number(a.article_no)]).map((a:any)=>({no:Number(a.article_no),title:String(a.title??''),content:String(a.content??'')}));
 }
 const same=(a:{title:string;content:string},no:number)=>plain(a.title)===faqs[no][0]&&plain(a.content)===plain(html(faqs[no][1]));
 const known=(a:{no:number;title:string})=>plain(a.title).includes(was[a.no])||plain(a.title)===faqs[a.no][0];
 /** 최근 90일 주문에서 예전 도매 상품이 팔린 건수. 지금도 쓰는 거래처가 있는지 보고 숨긴다. */
 async function recentOld(){
  const day=(n:number)=>new Date(now()+9*3600000-n*86400000).toISOString().slice(0,10);let count=0;
  for(let offset=0;offset<5000;offset+=100){
   const list=(await client.read('orders',{start_date:day(89),end_date:day(0),date_type:'order_date',limit:'100',offset:String(offset),embed:'items'}))?.orders;
   if(!Array.isArray(list))throw new Cafe24Error('invalid_response','카페24 주문을 읽지 못했습니다. 잠시 후 다시 눌러 주세요.');
   count+=list.filter((o:any)=>o.canceled!=='T'&&Array.isArray(o.items)&&o.items.some((i:any)=>OLD.includes(Number(i.product_no)))).length;
   if(list.length<100)return count;
  }
  return count;
 }
 const views:Record<ShopCareKey,()=>Promise<Omit<ShopCareItem,'key'|'undo'>>>={
  design:async()=>{const m=mode((await head()).header_tag);return {state:m==='live'?'done':m==='preview'?'preview':'todo',lines:[m==='live'?'모든 손님에게 새 디자인이 보입니다.':m==='preview'?'미리보기 주소로 연 사람에게만 새 디자인이 보입니다.':'지금은 예전 디자인입니다.']};},
  price:async()=>{const l=(await products(RETAIL)).filter(falseSale);return {state:l.length?'todo':'done',lines:l.length?l.map(p=>`${p.name}: 소비자가 ${won(p.retail)} · 판매가 ${won(p.price)}`):['같은 가격에 취소선이 붙은 상품이 없습니다.']};},
  old:async()=>{const l=(await products(OLD)).filter(p=>p.display==='T');if(!l.length)return {state:'done',lines:['예전 도매 상품이 모두 숨겨져 있습니다.']};const n=await recentOld();return {state:'todo',lines:[...l.map(p=>p.name),n?`최근 90일 주문 ${n}건이 있습니다. 주문하신 거래처에 먼저 알려 주세요.`:'최근 90일 동안 주문이 없었습니다.']};},
  faq:async()=>{const l=await articles(),left=l.filter(a=>!same(a,a.no)),odd=left.filter(a=>!known(a)),gone=Object.keys(faqs).length-l.length;return {state:left.length>odd.length?'todo':'done',lines:[left.length>odd.length?`바꿀 글 ${left.length-odd.length}개`:'새 답변으로 바뀌어 있습니다.',...(odd.length?[`제목이 달라 건드리지 않는 글: ${odd.map(a=>plain(a.title)).join(', ')}`]:[]),...(gone?[`찾지 못한 글 ${gone}개`]:[])]};},
 };
 const steps:Record<ShopCareKey,()=>Promise<void>>={
  design:()=>setHead('live'),
  price:async()=>{for(const p of (await products(RETAIL)).filter(falseSale)){keep('price',p.no,p.retail,0);await client.put('products/'+p.no,{retail_price:0});}},
  old:async()=>{for(const p of (await products(OLD)).filter(p=>p.display==='T')){keep('old',p.no,'T','F');await client.put('products/'+p.no,{display:'F'});}},
  faq:async()=>{for(const a of await articles()){if(same(a,a.no)||!known(a))continue;const next={title:faqs[a.no][0],content:html(faqs[a.no][1])};keep('faq',a.no,{title:a.title,content:a.content},next);await client.put(`boards/${FAQ_BOARD}/articles/${a.no}`,next);}},
 };
 // 가장 먼저 저장한 값이 원래 값이다. 최신 기록부터 차례로 되돌리면 원래 값에서 끝난다.
 const undos:Record<ShopCareKey,()=>Promise<void>>={
  design:async()=>{await setHead('off');for(const r of kept('design'))close(r.id);},
  price:async()=>{const l=await products(RETAIL);for(const r of kept('price')){if(l.find(p=>p.no===r.target)?.retail===0)await client.put('products/'+r.target,{retail_price:r.before});close(r.id);}},
  old:async()=>{const l=await products(OLD);for(const r of kept('old')){if(l.find(p=>p.no===r.target)?.display==='F')await client.put('products/'+r.target,{display:'T'});close(r.id);}},
  faq:async()=>{const l=await articles();for(const r of kept('faq')){const a=l.find(x=>x.no===r.target);if(a&&same(a,a.no))await client.put(`boards/${FAQ_BOARD}/articles/${r.target}`,r.before);close(r.id);}},
 };
 const keys=Object.keys(views) as ShopCareKey[];
 async function view(key:ShopCareKey):Promise<ShopCareItem>{
  try{const v=await views[key]();return {key,...v,undo:key==='design'?v.state!=='todo':kept(key).length>0};}
  catch(e){return {key,state:'todo',lines:[],undo:false,error:e instanceof Cafe24Error?e.message:'확인하지 못했습니다.'};}
 }
 let busy=false;
 return {
  async status():Promise<ShopCare>{const connection=client.status();return {connection,items:connection.canCare?await Promise.all(keys.map(view)):[]};},
  async run(key:unknown,action:unknown):Promise<ShopCareItem>{
   if(!keys.includes(key as ShopCareKey)||!['apply','undo','preview'].includes(String(action))||(action==='preview'&&key!=='design'))throw new Cafe24Error('input','화면을 새로 고친 뒤 다시 눌러 주세요.',400);
   if(!client.status().canCare)throw new Cafe24Error('permission','카페24 권한을 먼저 연결해 주세요.',403);
   if(busy)throw new Cafe24Error('busy','다른 작업을 처리하고 있습니다. 잠시 후 다시 눌러 주세요.',409);
   busy=true;
   try{const k=key as ShopCareKey;await (action==='preview'?setHead('preview'):action==='undo'?undos[k]():steps[k]());return await view(k);}
   finally{busy=false;}
  },
 };
}
