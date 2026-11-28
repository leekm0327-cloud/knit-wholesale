import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import express from "express";
import { emptyOrderView, kstOrderDate, orderViewHref } from "../../client/src/lib/admin-order-view";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const app = express();
app.use(express.static(process.env.UI_DIST || resolve("dist/public")));
const server = app.listen(0,"127.0.0.1");
await once(server,"listening");
const origin = "http://127.0.0.1:" + (server.address() as {port:number}).port;
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"],headless:true});
const out = process.env.UX_ARTIFACTS || "/tmp/knit-admin-ux";
mkdirSync(out,{recursive:true});
const today = kstOrderDate(Date.now());
const now = Date.now();
const fixture = (id:number,status:string,createdAt:number,shop:string) => ({
  id,status,createdAt,orderNo:`KC-TEST-${id}`,customerId:2,customerSnapshot:JSON.stringify({businessName:shop}),totalAmount:137500,supplyAmount:125000,vatAmount:12500,ecountDate:"",
  items:JSON.stringify([{name:"코튼 블렌드 1kg",qty:5,unitPrice:25000,amount:125000}]),quickRequest:0,isSample:0,note:"오전 입고 부탁드립니다.",
  adminMemo:"",trackingNo:"",autoPurchaseId:null,
});
const orders = [fixture(1,"pending",now,"가상 카페"),fixture(2,"pending",now-86400000,"이전 가상 카페"),fixture(3,"cancelled",now,"취소 카페")];
try {
  for(const width of [360,390,1440]){
    const context = await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
    const page = await context.newPage();
    let mutations = 0;
    const errors:string[]=[]; page.on("pageerror",(error:Error)=>{errors.push(error.message);console.log("Browser error:",error.message);});
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      if(route.request().method()!=="GET"){mutations++;return route.fulfill({json:{message:"테스트에서 변경하지 않습니다."},status:409});}
      if(url.pathname==="/api/auth/me")return route.fulfill({json:{id:1,role:"admin",adminRole:"owner",businessName:"테스트 니트커피",managerName:"테스트 관리자",isAdmin:1}});
      if(url.pathname==="/api/admin/orders") return route.fulfill({json:orders});
      if(url.pathname==="/api/admin/operations") return route.fulfill({json:{today,team:[],stock:[],supply:[]}});
      if(url.pathname==="/api/admin/operations/tasks") return route.fulfill({json:{checkedAt:now,groups:[]}});
      if(url.pathname==="/api/orders/1") return route.fulfill({json:orders[0]});
      if(url.pathname==="/api/admin/orders/1/purchase-check") return route.fulfill({json:{state:"empty",current:null,refunds:[]}});
      if(url.pathname==="/api/admin/customers/2/ledger") return route.fulfill({json:{balance:{balance:0},payments:[]}});
      if(url.pathname==="/api/admin/tax-invoices/production/orders/1/summary")return route.fulfill({json:{state:"not_applicable",reason:"pending"}});
      return route.fulfill({json:[]});
    });
    await page.goto(origin+"/#/admin");
    const metric=page.getByRole("link",{name:/오늘 접수 주문/});
    await metric.waitFor();
    assert.equal(await metric.getAttribute("href"), orderViewHref({...emptyOrderView,range:"received",from:today}));
    assert.ok(await page.getByRole("heading",{name:"오늘 할 일"}).isVisible());
    await metric.click();
    await page.getByTestId("row-admin-order-1").waitFor();
    assert.equal(await page.getByTestId("row-admin-order-2").count(),0);
    assert.equal(await page.getByTestId("row-admin-order-3").count(),0);
    await page.getByRole("textbox",{name:"주문번호, 상품명, 거래처명 검색"}).fill("코튼");
    await page.getByTestId("button-admin-toggle-1").click();
    let dialog=page.getByRole("alertdialog");
    await dialog.getByText("오전 입고 부탁드립니다.",{exact:false}).waitFor();
    assert.equal(await dialog.getByText(/실제 출고나 배송이 확정되는 것은 아닙니다/).count(),1);
    assert.equal(mutations,0);
    if(width===390)await page.screenshot({animations:"disabled",path:resolve(out,"order-confirm-390.png")});
    await page.getByRole("button",{name:"닫기",exact:true}).click();
    await page.getByTestId("button-admin-detail-1").click();
    await page.getByTestId("link-back-dashboard").waitFor();
    await page.getByTestId("link-back-dashboard").click();
    await page.getByTestId("row-admin-order-1").waitFor();
    assert.equal(await page.getByRole("textbox",{name:"주문번호, 상품명, 거래처명 검색"}).inputValue(),"코튼");
    assert.equal(await page.getByTestId("row-admin-order-2").count(),0);
    const overflow=await page.evaluate(()=> document.documentElement.scrollWidth>innerWidth);
    assert.ok(!overflow,"admin order toolbar must not overflow at "+width);
    if(width===390||width===1440)await page.screenshot({animations:"disabled",path:resolve(out,`order-list-${width}.png`)});
    await page.goto(origin+"/#/admin");
    await page.getByRole("link",{name:/접수 확정 대기/}).click();
    await page.getByTestId("row-admin-order-2").waitFor();
    assert.equal(await page.getByTestId("row-admin-order-3").count(),0);
    assert.equal(mutations,0);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(`PASS ${width}px admin: KST receipt / pending deep links, confirmation safety, filter-preserving return and no live writes.`);
  }
} finally {
  await browser.close();
  await new Promise<void>(resolve=>server.close(()=>resolve()));
}
