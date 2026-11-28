import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';

const app = express();
app.use(express.static(resolve('dist/public')));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + (server.address() as {port:number}).port;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'], headless:true });
const out=process.env.UX_ARTIFACTS || '/tmp/knit-ux-browser';
mkdirSync(out,{recursive:true});
const blends=[
  {id:1,name:'울 블렌드 1kg',tagline:'묵직한 맛',flavorNotes:'다크초콜릿, 카카오',roastLevel:'미디엄 다크',components:[{name:'브라질 내추럴',ratio:'50%'}]},
  {id:2,name:'코튼 블렌드 1kg',tagline:'균형 잡힌 맛',flavorNotes:'견과류, 카라멜',roastLevel:'미디엄 다크',components:[]},
  {id:3,name:'실크 블렌드 1kg',tagline:'과일의 단맛',flavorNotes:'복숭아, 망고',roastLevel:'미디엄 라이트',components:[]},
];
const member={id:9,name:'테스트 직원',phone:'01000000000'};
const now=Date.parse('2026-11-28T04:00:00Z');
const beanHistory=[
  {orderNo:'KC-DEMO-1001',status:'done',stage:'shipping_registered',createdAt:now},
  {orderNo:'KC-DEMO-1002',status:'done',stage:'partial_registered',createdAt:now},
];

try {
  for (const width of [360,390,1440]) {
    const context=await browser.newContext({viewport:{width,height:width>500?1000:844},reducedMotion:'reduce'});
    const page=await context.newPage();
    const uncaught:string[]=[];
    page.on('pageerror',(error:Error)=>uncaught.push(error.message));
    let requests=0;
    await context.route('**/*',async r=>{
      const u=new URL(r.request().url());
      if (u.origin!==origin) return r.abort();
      const p=u.pathname;
      if (!p.startsWith('/api/')) return r.continue();
      if (p==='/api/auth/me') return r.fulfill({status:401,json:{message:'not signed in'}});
      if (p==='/api/public/blends') return r.fulfill({json:blends});
      if (p==='/api/staff/me') return r.fulfill({json:member});
      if (p==="/api/staff/work-status") return r.fulfill({json:{open:[],requests:[],snoozeMinutes:10,maxSnoozes:2}});
      if (p==="/api/staff/shifts") return r.fulfill({json:{staff:[],shifts:[]}});
      if (p==='/api/staff/home') return r.fulfill({json:{staff:member,today:'2026-11-28',tomorrow:'2026-11-29',weekFrom:'2026-11-23',weekShifts:[],handoverNew:[]}});
      if (p==='/api/staff/bean-orders') {
        if(r.request().method()==='POST'){
          requests++; const payload=r.request().postDataJSON();
          assert.deepEqual(payload.items,[{productId:1,qty:5}]);
          assert.equal(typeof payload.requestId,'string');
          return r.fulfill({status:201,json:{orderNo:'KC-DEMO-1003'}});
        }
        return r.fulfill({json:{configured:true,products:[{id:1,name:'코튼 블렌드 1kg',minQty:1}],recent:requests?[{orderNo:'KC-DEMO-1003',status:'pending',stage:'awaiting_approval',createdAt:now},...beanHistory]:beanHistory}});
      }
      assert.equal(r.request().method(),'GET','unexpected API mutation');
      return r.fulfill({json:[]});
    });
    const overflow=async(label:string)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' width '+width);
    await page.goto(origin+'/#/login');
    await page.getByRole('button',{name:'원두 비교하기'}).waitFor();
    await page.getByRole('button',{name:'로그인',exact:true}).waitFor();
    assert.doesNotMatch((await page.locator('meta[name=viewport]').getAttribute('content'))||'',/maximum-scale|user-scalable/i);
    await overflow('landing');
    await page.screenshot({path:resolve(out,`landing-${width}.png`)});
    await page.getByRole('button',{name:'원두 비교하기'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'our-coffee');
    await page.getByText('다크초콜릿, 카카오',{exact:true}).waitFor();
    if(width===390) await page.screenshot({path:resolve(out,'blend-comparison-390.png')});
    // Open signup through the app to preserve sample intent.
    await page.getByRole('button',{name:'샘플 조건 보기'}).click();
    await page.getByRole('link',{name:/가입.*샘플/}).first().click();
    await page.getByRole('heading',{name:/샘플.*(가입|신청)/}).first().waitFor();
    await overflow('signup');
    await page.goto(origin+'/#/staff');
    try { await page.getByTestId('link-bean-orders').waitFor({timeout:5000}); } catch(e) { console.error(uncaught,await page.locator('body').innerText());throw e; }
    await overflow('staff home');
    if(width===390){await page.getByTestId('link-bean-orders').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(out,'staff-home-390.png')});}
    await page.getByTestId('link-bean-orders').click();
    await page.getByText('출고 정보 등록',{exact:true}).waitFor();
    await page.getByText('일부 출고 등록',{exact:true}).waitFor();
    assert.match(page.url(),/staff\/supply\/bean-orders$/);
    await page.getByRole('spinbutton',{name:'코튼 블렌드 1kg 수량'}).fill('5');
    await page.getByRole('button',{name:'관리자에게 요청 (5개)',exact:true}).click();
    await page.getByRole('heading',{name:'관리자에게 보낼 요청'}).waitFor();
    assert.equal(requests,0);
    await overflow('staff order review');
    if(width===390) await page.screenshot({path:resolve(out,'staff-request-390.png')});
    await page.getByRole('button',{name:'요청 보내기',exact:true}).click();
    await page.getByText('관리자 확인 대기',{exact:true}).waitFor();
    assert.equal(requests,1);
    await page.getByRole('button',{name:'원두 재고',exact:true}).click();
    assert.match(page.url(),/staff\/supply\/stock$/);
    await page.goBack();
    await page.getByText('관리자 확인 대기',{exact:true}).waitFor();
    assert.deepEqual(uncaught,[]);
    await context.close();
    console.log('Wholesale UX: charter, sample handoff, mobile staff flow and one submit OK at '+width+' px');
  }
} finally {
  await browser.close();
  await new Promise<void>(resolve=>server.close(()=>resolve()));
}
