import { mkdir, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';

// Build the client first. Every browser request is intercepted and fulfilled by a synthetic fixture.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const url='http://knit-logistics-fixture.invalid', build=resolve(process.env.KNIT_CLIENT_BUILD||'dist/public');
const order=(id,business,status,notice)=>({id,orderNo:'TEST-ORDER-'+id,createdAt:Date.now(),version:1,ready:false,confirmed:true,recipient:{business},items:[{name:'긴 가상 코튼 블렌드 1kg',weight:'1kg',qty:2},{name:'실크 블렌드 200g',weight:'200g',qty:3}],notice,legacyTracking:false,hasValidTracking:status==='complete',shipment:status==='complete'?{carrier:'CJ',tracking:'001234567893',state:'dispatch_confirmed',changed:false}:null,dispatch:{status,revision:'fake',consignments:[]},roasteryId:1,packing:'',instruction:'',cancelled:false});
const artifacts=process.env.KNIT_SHIPPING_ARTIFACTS;
if(artifacts)await mkdir(artifacts,{recursive:true});
const orders=[order(1,'가상카페 하나','open',null),order(2,'가상카페 둘','open',null),order(3,'가상카페 셋','complete',{state:'accepted',updatedAt:Date.now()}),order(4,'가상카페 넷','complete',{state:'not_accepted',updatedAt:Date.now()}),order(5,'가상카페 오','partial',null)];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
for(const width of [360,390,1366]){
const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
let role='roastery',attempts=0,previews=0,lookups=0,requests=[]; const exceptions=[];
page.on('pageerror',error=>exceptions.push(error.message));
await page.route('**/*',async route=>{
 const req=route.request(), reqUrl=new URL(req.url()), path=reqUrl.pathname;
 if(reqUrl.origin!==url)return route.abort();
 if(path.startsWith('/api/')){
   requests.push([req.method(),path]);let value, status=200;
   if(path==='/api/auth/me')value={id:1,role,businessName:'클라리멘토',adminRole:'manager'};
   else if(path==='/api/roastery/orders'||path==='/api/admin/roastery-shipping')value=orders;
   else if(path==='/api/admin/roastery-shipping/clarimento-view')value=orders;
   else if(path==='/api/roastery/workbook')value={sheets:[{name:'가상운송장',rows:[['주문번호','송장번호'],['TEST-ORDER-1','001234567891'],['TEST-ORDER-3','001234567893'],['TEST-ORDER-2',123456789],['NOT-FOUND','001234567899']]}]};
   else if(path==='/api/roastery/preview'&&req.method()==='POST'){
     previews++;const {rows}=req.postDataJSON();
     value={id:'p'+previews,rows:rows.map((r,i)=>({...r,line:i+1,duplicate:r.orderNo==='TEST-ORDER-3',manual:false,error:r.orderNo==='NOT-FOUND'?'담당 주문을 찾지 못했습니다.':''}))};
   }else if(req.method()==='DELETE'&&path==='/api/roastery/preview/p1')value={ok:true};
   else if(path==='/api/roastery/preview/p2/apply'){attempts++;status=500;value={message:'fixture transient'};}
   else if(path==='/api/roastery/preview/p2'){lookups++;value={result:lookups>1?{submitted:1,skipped:1}:null};}
   else value=[];
   return route.fulfill({status,json:value});
 }
 const file=resolve(build,'.'+(path==='/'?'/index.html':path));
 if(!file.startsWith(build+'/'))return route.abort();
 try{return route.fulfill({body:await readFile(file),contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[extname(file)]||'application/octet-stream'});}catch{return route.fulfill({status:404});}
});
const fit=async label=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' horizontal overflow: '+width);
await page.goto(url+'/#/roastery/shipping');
await page.getByRole('heading',{name:'클라리멘토 출고 작업'}).waitFor();
await page.getByText('실크 블렌드 200g',{exact:true}).first().waitFor();
await fit('queue');
const queueLayout=()=>page.evaluate(()=>({
  tabs:document.querySelector('.ship-partner-filters')?.textContent,
  columns:getComputedStyle(document.querySelector('.ship-day')).gridTemplateColumns.split(' ').length,
  cards:[...document.querySelectorAll('.ship-order .ship-store')].map(n=>n.textContent),
}));
const referenceLayout=await queueLayout();
assert.equal(await page.locator('input[type=file]').isEnabled(),true);
const firstCard=page.getByRole('article').filter({hasText:'가상카페 하나'});
await firstCard.getByRole('button',{name:'상자 송장 추가',exact:true}).click();
const actualDay=firstCard.getByLabel('실제 출고일',{exact:true});
assert.match(await actualDay.inputValue(),/^\d{4}-\d{2}-\d{2}$/);
assert.equal(await actualDay.getAttribute('max'),await actualDay.inputValue());
await firstCard.getByRole('button',{name:'2번 상자 송장 빼기',exact:true}).click();
if(artifacts)await page.screenshot({path:resolve(artifacts,'shipping-'+width+'.png')});
await page.getByRole('button',{name:/부분출고 1/}).click();
await page.getByText(/위 수량은 전체 주문 기준입니다/).waitFor();
await page.getByRole('button',{name:/출고 등록 완료 2/}).click();
await page.getByText('알림톡 발송 요청 접수',{exact:true}).waitFor();
await page.getByText('알림톡 결과 확인 필요',{exact:true}).waitFor();
await page.getByRole('button',{name:'송장 엑셀 업로드로 이동'}).click();
await page.locator('input[type=file]').setInputFiles({name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('fake')});
await page.getByRole('button',{name:'선택한 열에서 가져오기'}).click();
await page.getByText(/숫자 셀은 앞자리 0이 빠질/).waitFor();
assert.equal(await page.getByRole('textbox',{name:'엑셀 2행 송장번호'}).inputValue(),'001234567891');
await page.getByRole('checkbox',{name:'엑셀 4행 등록에 포함'}).uncheck();
await page.getByRole('button',{name:'연결 미리보기'}).click();
await page.getByRole('heading',{name:'3. 연결 결과 확인'}).waitFor();
await page.getByRole('button',{name:'이 행 수정'}).click();
const check=page.getByRole('checkbox',{name:'엑셀 5행 등록에 포함'});
await check.uncheck();
await page.getByRole('button',{name:'연결 미리보기'}).click();
await page.getByRole('checkbox',{name:/등록할 주문과 송장번호/}).check();
await page.getByRole('button',{name:'1건 송장 등록'}).click();
await page.getByRole('button',{name:'저장 결과 확인'}).click();
await page.getByText(/송장 1건 저장/).waitFor();
assert.equal(attempts,1);
assert.equal(lookups,2);
assert.equal(previews,2);
await fit('mapping');
role='admin';
await page.goto(url+'/?reload=admin#/admin/roastery-shipping');
await page.getByRole('heading',{name:'클라리멘토 출고 작업'}).waitFor();
await page.getByText('가상카페 하나',{exact:true}).waitFor();
assert.deepEqual(await queueLayout(),referenceLayout);
assert.equal(await page.locator('input[type=file]').isEnabled(),false);
assert.equal(await page.getByRole('button',{name:'송장 저장',exact:true}).first().isEnabled(),false);
assert.equal(await page.getByRole('button',{name:'송장 엑셀 업로드로 이동'}).isEnabled(),true);
await page.getByRole('button',{name:/부분출고 1/}).click();
await page.getByText('가상카페 오',{exact:true}).waitFor();
await fit('admin partner preview');
if(artifacts)await page.screenshot({path:resolve(artifacts,'shipping-preview-'+width+'.png')});
await page.getByRole('link',{name:'관리자 검토·배정'}).click();
await page.getByRole('heading',{name:'로스터리 출고 검토'}).waitFor();
assert.equal(await page.getByRole('combobox',{name:'표시'}).inputValue(),'missing');
await page.getByRole('link',{name:'클라리멘토 화면 보기'}).click();
await page.getByRole('heading',{name:'클라리멘토 출고 작업'}).waitFor();
assert.equal(requests.filter(([method,path])=>path.includes('clarimento-view')&&method!=='GET').length,0);
await page.goto(url+'/?reload=admin#/admin/roastery-shipping/notice');
await page.getByRole('heading',{name:'로스터리 출고 검토'}).waitFor();
await page.getByRole('combobox',{name:'표시'}).waitFor();
assert.equal(await page.getByRole('combobox',{name:'표시'}).inputValue(),'notice');
await page.getByText('가상카페 넷',{exact:true}).waitFor();
assert.equal(await page.getByText('가상카페 셋',{exact:true}).count(),0);
await fit('admin notice queue');
if(artifacts)await page.screenshot({path:resolve(artifacts,'shipping-admin-'+width+'.png')});
assert.deepEqual(exceptions,[]);
await page.close();
}
console.log('PASS: 360, 390, 1366px; SKU packing, notice split, Excel validation/recovery admin/partner layout parity and admin deep link; only synthetic routes.');
}finally{await browser.close();}
