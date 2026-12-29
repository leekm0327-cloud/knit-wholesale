import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-company-sites-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
const { siteBranches } = await import("../../shared/company-sites");
const { channelGroups } = await import("../../shared/sales-channels");
const { overviewParts } = await import("../../shared/overview-parts");
const { adminNavigation, navigationFor } = await import("../../client/src/lib/admin-navigation");
const { checkSite, readTotals, recentWholesale, registerCompanySites } = await import("../../server/company-sites");
const { sqlite } = await import("../../server/storage") as any;

// 위계: 한 번씩만 나오고, 매장을 뺀 파는 곳은 빠짐없이 들어 있다
const sites = siteBranches.flatMap((b) => b.sites), ids = sites.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length);
for (const c of channelGroups.flatMap((g) => g.channels)) if (c.id !== "store") assert(ids.includes(c.id), `사이트 목록에 없음: ${c.name}`);
const known = overviewParts.flatMap((p) => p.tasks);
for (const s of sites) {
  assert(s.url.startsWith("https://"));
  for (const t of s.tasks ?? []) assert(known.includes(t), `없는 할 일: ${t}`);
  if (s.manage) assert(s.manage.href.startsWith("https://") || adminNavigation.some((i) => i.path === s.manage!.href), `없는 메뉴: ${s.manage.href}`);
}
assert(navigationFor("hq").items.some((i) => i.path === "/admin/company-sites" && i.owner));
assert(!navigationFor("wholesale").items.some((i) => i.path === "/admin/company-sites"));
assert.match(readFileSync("client/src/App.tsx", "utf8"), /path="\/admin\/company-sites"/);

// 열리는지 확인: 넘겨주는 주소는 열린 것이고, 막는 답은 단정하지 않는다
const answer = (status: number) => async () => new Response(null, { status });
assert.deepEqual(await Promise.all([200, 302, 403, 404, 502].map((n) => checkSite("https://a.test", answer(n)))), ["up", "up", "unsure", "unsure", "down"]);
assert.equal(await checkSite("https://a.test", async () => { throw new Error("ENOTFOUND"); }), "down");

// 최근 7일 도매: 유효 주문일자로 세고 취소·매장·샘플은 뺀다
const at = (ymd: string) => Date.parse(ymd + "T00:30:00+09:00");
sqlite.prepare("INSERT INTO customers(id,email,password,role,business_name,manager_name,phone,created_at) VALUES(50,'a@example.test','x','customer','가상 카페','담당','010',0)").run();
const order = sqlite.prepare("INSERT INTO orders(order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,status,ecount_date,is_store_order,is_sample,created_at) VALUES(?,50,'{}','[]',0,0,?,?,?,?,?,?)");
order.run("B1", 1000, "pending", "", 0, 0, at("2026-12-04"));            // 7일의 첫날
order.run("B2", 2000, "done", "2026-12-10", 0, 0, at("2026-11-01"));     // 지정한 날짜 우선
order.run("B3", 4000, "done", "", 0, 0, at("2026-12-03"));               // 하루 전이라 제외
order.run("B4", 8000, "cancelled", "", 0, 0, at("2026-12-09"));
order.run("B5", 16000, "done", "", 1, 0, at("2026-12-09"));
order.run("B6", 32000, "done", "", 0, 1, at("2026-12-09"));
order.run("B7", 64000, "done", "2026-12-11", 0, 0, at("2026-12-09"));    // 내일 날짜
assert.deepEqual(recentWholesale(sqlite, "2026-12-10"), { count: 2, amount: 3000 });

// 서버: 대표만 보고, 2분 안에는 다시 두드리지 않고, 한 곳이 막혀도 나머지는 나온다
let allowed = false, clock = at("2026-12-10"); const asked: string[] = [], signed: Record<string, string>[] = [], partnerSigned: Record<string, string>[] = [], sums = { demo: false, count: 3, amount: 120000, wait: 1 }, partner = { open: false, count: 0, amount: 0, orders: 0, applications: 2, contacts: 0 };
const app = express();
registerCompanySites(app, sqlite, (_q, res, next) => allowed ? next() : void res.status(403).end(), async (url, init) => {
  if (url === "https://order.knitcoffee.co.kr/api/totals") { signed.push(init.headers as Record<string, string>); return Response.json(sums); }
  if (url === "https://partner.knitcoffee.co.kr/api/totals") { partnerSigned.push(init.headers as Record<string, string>); return Response.json(partner); }
  asked.push(url); if (url.includes("hq.")) throw new Error("ENOTFOUND"); return new Response("ok");
}, () => clock);
const server = app.listen(0), url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/company-sites`;
assert.equal((await fetch(url)).status, 403); assert.equal(asked.length, 0);
allowed = true;
const before = sqlite.prepare("SELECT total_changes() AS n").get().n;
const body = await (await fetch(url)).json() as any;
const own = sites.filter((s) => s.check);
assert.deepEqual(asked.slice().sort(), own.map((s) => s.url).sort());
assert.equal(body.checks.hq, "down"); assert.equal(body.checks.wholesale, "up"); assert.deepEqual(body.wholesale, { count: 2, amount: 3000 });
const shop = "https://order.knitcoffee.co.kr/shop", desk = "https://partner.knitcoffee.co.kr/partnership/admin/";
const fromOrder = { open: true, count: 3, amount: 120000, tasks: [{ title: "확인할 주문", count: 1, href: shop }] };
assert.deepEqual(body.totals, { "group-order": fromOrder, partner: { open: false, count: 0, amount: 0, tasks: [
  { title: "확인할 발주", count: 0, href: desk + "orders/" }, { title: "가입 신청", count: 2, href: desk }, { title: "협업 문의", count: 0, href: desk + "contacts/" }] } });
assert.deepEqual(Object.keys(body.totals).sort(), sites.filter((s) => s.totals).map((s) => s.id).sort());
const key = createPublicKey({ key: await (await fetch(new URL("/api/site-key", url))).json() as any, format: "jwk" });
assert.equal(key.type, "public"); assert.equal(signed[0]["x-hq-time"], String(clock));
assert(verify(null, Buffer.from("group-order\n" + clock), key, Buffer.from(signed[0]["x-hq-sign"], "base64url")), "단체주문이 확인할 수 있는 서명");
const seal = Buffer.from(partnerSigned[0]["x-hq-sign"], "base64url");
assert(verify(null, Buffer.from("partner\n" + clock), key, seal)); assert(!verify(null, Buffer.from("group-order\n" + clock), key, seal), "사이트마다 다른 서명");
const k = generateKeyPairSync("ed25519").privateKey, quiet = console.error; console.error = () => {};
assert.equal(await readTotals("group-order", k, 1, async () => { throw new Error("ENOTFOUND"); }), null);
assert.equal(await readTotals("group-order", k, 1, async () => new Response("{}", { status: 403 })), null);
assert.equal(await readTotals("group-order", k, 1, async () => Response.json({ ...sums, count: "3" })), null);
assert.deepEqual(await readTotals("group-order", k, 1, async () => Response.json({ ...sums, name: "손님" })), fromOrder, "정한 값만 남긴다");
assert.deepEqual(await readTotals("group-order", k, 1, async () => Response.json({ ...sums, demo: true })), { open: false, count: 0, amount: 0, tasks: [] }, "체험용 주문은 세지 않는다");
console.error = quiet;
await fetch(url); assert.equal(asked.length, own.length); assert.equal(signed.length, 1);
clock += 121000; await fetch(url); assert.equal(asked.length, own.length * 2);
assert.equal(sqlite.prepare("SELECT total_changes() AS n").get().n, before, "읽기만 해야 한다");
server.close();
console.log("PASS: 사이트 위계, 접속 확인, 최근 도매 주문, 대표 권한, 읽기 전용");
