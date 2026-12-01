import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { resolve } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const server = express().use(express.static(resolve("dist/public"))).listen(0,"127.0.0.1");
await once(server,"listening");
const origin = "http://127.0.0.1:" + (server.address() as {port:number}).port;
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"],headless:true});
try {
  for (const width of [390,1440]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    const errors:string[] = [];
    page.on("pageerror",(e:Error)=>errors.push(e.message));
    await page.route("**/*",async route=>{
      const url = new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      assert.equal(route.request().method(),"GET");
      if (url.pathname === "/api/auth/me") return route.fulfill({json:{id:1,role:"admin",adminRole:"owner",businessName:"테스트",isAdmin:1}});
      if (url.pathname === "/api/admin/financial-statement") {
        assert.equal(url.searchParams.get("breakdown"),"1");
        const figures = {revenue:1000,cogs:200,grossProfit:800,sga:100,operatingProfit:700,nonOperating:70,netProfit:630};
        const map = {revenue:[{label:"도매 주문",amount:1000,count:2}],cogs:[{label:"공장 매입",amount:200,count:1}],sga:[{label:"구독료",amount:100,count:1}],nonOperating:[{label:"공통비에서 배분된 금액",amount:70,kind:"allocation"}]};
        return route.fulfill({json:{from:url.searchParams.get("from"),to:url.searchParams.get("to"),lines:[{sector:"wholesale",label:"도매",...figures}],totals:figures,allocated:true,allocatedCommon:70,excluded:0,workingCapital:{receivables:150,payables:20,net:130},breakdown:{totals:{...map,nonOperating:[{label:"이자비용",amount:70,count:1}]},bySector:{wholesale:map},excluded:[],receivables:[{label:"테스트 거래처",amount:150}],payables:[{label:"테스트 공장",amount:20}]}}});
      }
      return route.fulfill({json:[]});
    });
    await page.goto(origin+"/#/admin/financials");
    const d = page.getByRole("dialog");
    await page.getByRole("button",{name:/영업외비용 전체 합계 상세/}).click();
    await d.getByText("이자비용",{exact:false}).waitFor();
    await d.getByText("1건",{exact:true}).waitFor();
    assert.ok(await d.getByText("70원",{exact:true}).count() >= 1);
    const box = await d.boundingBox();
    assert.ok(box && box.x >= 0 && box.x+box.width <= width);
    await page.keyboard.press("Escape");
    await d.waitFor({state:"hidden"});
    await page.getByRole("button",{name:/원두도매업.*영업외비용.*상세/}).click();
    await d.getByText("공통비에서 배분된 금액",{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"순이익 전체 합계 상세",exact:true}).click();
    await d.getByText("영업이익 − 영업외비용",{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"거래처 미수금 상세"}).click();
    await d.getByText("테스트 거래처",{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("PASS financial detail browser width",width);
  }
} finally { await browser.close(); await new Promise<void>(resolve=>server.close(()=>resolve())); }
