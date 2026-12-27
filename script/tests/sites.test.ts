import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import Database from "better-sqlite3";
import express from "express";
import { request } from "node:http";
import { HQ_ORIGIN, WHOLESALE_GROUPS, WHOLESALE_ORIGIN, homeOf, movedOrigin, siteOf } from "../../shared/sites";
import { adminNavigation, navigationFor } from "../../client/src/lib/admin-navigation";
import { registerSites, requestSite, siteHtml } from "../../server/sites";
import { registerCafe24Routes } from "../../server/cafe24-routes";
import { createOrderActionStore } from "../../server/online-order-actions";

const HQ = "hq.knitcoffee.co.kr", SHOP = "wholesale.knitcoffee.co.kr";
// 주소별 사이트: 나누기 전 도매는 전체, 서버 기본 주소는 언제나 전체
assert.deepEqual([siteOf(HQ, false), siteOf(HQ, true), siteOf(SHOP, false), siteOf(SHOP, true), siteOf("web.up.railway.app", true), siteOf("hq.knitcoffee.co.kr.evil.test", true)],
  ["hq", "hq", "all", "wholesale", "all", "all"]);

// 모든 메뉴가 두 사이트 가운데 꼭 한 곳에 있다. 사이트 나누기만 본사 메뉴이면서 양쪽에서 열린다.
const hq = navigationFor("hq"), shop = navigationFor("wholesale");
assert.equal(hq.items.length + shop.items.length, adminNavigation.length);
assert.equal(new Set([...hq.items, ...shop.items].map((i) => i.path)).size, adminNavigation.length);
for (const side of [hq, shop]) for (const i of side.items) assert(side.modules.some((m) => m.id === i.group), `묶음 없음: ${i.path}`);
for (const p of WHOLESALE_GROUPS.flatMap((g) => g.paths)) assert(adminNavigation.some((i) => i.path === "/admin/" + p), `없는 메뉴: ${p}`);
for (const i of shop.items) assert.equal(i.owner, adminNavigation.find((n) => n.path === i.path)!.owner);
assert.equal(navigationFor("all").items, adminNavigation);

// 앱에 등록된 관리자 화면은 빠짐없이 갈 곳이 있고, 이름이 비슷한 화면끼리 섞이지 않는다
const routes = Array.from(readFileSync("client/src/App.tsx", "utf8").matchAll(/path="(\/admin[^"]*)"/g), (m) => m[1]);
assert(routes.length > 60);
const expected: Record<string, string> = {
  "/admin": "both", "/admin/": "both", "/admin/login": "both", "/admin/sites": "both", "/": "both",
  "/admin/orders/12": "wholesale", "/admin/orders/new": "wholesale", "/admin/customers/3/ledger": "wholesale", "/admin/customers/3/overview": "wholesale",
  "/admin/roastery-shipping/review": "wholesale", "/admin/chat/5": "wholesale", "/admin/workspace/sales": "wholesale",
  "/admin/order-summary": "wholesale", "/admin/customer-activity": "wholesale",
  "/admin/overview": "hq", "/admin/online-sales": "hq", "/admin/auto-ledger": "hq", "/admin/suppliers/2/ledger": "hq", "/admin/staff/leave": "hq", "/admin/staff/notices": "hq",
  "/admin/workspace/finance": "hq", "/admin/expenses": "hq", "/admin/bank-review": "hq",
  "/catalog": "wholesale", "/staff/login": "wholesale", "/roastery/shipping": "wholesale", "/quote/abc": "wholesale", "/administrator": "wholesale",
};
for (const [path, home] of Object.entries(expected)) assert.equal(homeOf(path), home, path);
for (const path of [...routes, ...Object.keys(expected)]) {
  // 옮겨 간 곳에서 다시 옮겨지지 않는다
  assert(!(movedOrigin("hq", path) && movedOrigin("wholesale", path)), `서로 넘김: ${path}`);
  assert.equal(movedOrigin("all", path), "");
}
assert.equal(movedOrigin("hq", "/admin/orders"), WHOLESALE_ORIGIN);
assert.equal(movedOrigin("wholesale", "/admin/financials"), HQ_ORIGIN);

// 첫 화면: 본사는 검색과 방문 통계에서 빠지고, 도매 첫 화면은 표시 말고 그대로다
const html = readFileSync("client/index.html", "utf8");
const hqHtml = siteHtml(html, "hq");
assert.match(hqHtml, /<html data-site="hq" /); assert.match(hqHtml, /noindex/); assert.match(hqHtml, /<title>니트커피 본사<\/title>/);
for (const gone of ["cloudflareinsights", "ld+json", "og:", "canonical", 'name="description"']) assert(!hqHtml.includes(gone), gone);
assert(hqHtml.includes('id="root"') && hqHtml.includes("/src/main.tsx"));
assert.equal(siteHtml(html, "wholesale").replace(' data-site="wholesale"', ""), html);

// 서버: 본사 주소에서만 나눌 수 있고, 되돌리기는 어디서나 된다
const db = new Database(":memory:"), app = express(), logs: boolean[] = [];
let role: "owner" | "manager" | "" = "owner", clock = Date.now();
app.use(express.json(), (req, _res, next) => { (req as any).session = sessions[req.get("host")!] ??= { userId: 1, save: (f: any) => f() }; next(); });
const sessions: Record<string, any> = {};
const admin: express.RequestHandler = (_q, r, n) => role ? n() : void r.status(403).json({ message: "x" });
const owner: express.RequestHandler = (_q, r, n) => role === "owner" ? n() : void r.status(403).json({ message: "x" });
registerSites(app, db, admin, owner, async (_req, split) => logs.push(split));
app.get("/which", (req, res) => void res.json(requestSite(req, db)));
registerCafe24Routes(app, db, admin, owner, { now: () => clock, fetcher: (async () => Response.json({}, { status: 500 })) as any,
  config: { mallId: "testmall", clientId: "id", clientSecret: "secret", shopNo: 1, redirectUri: WHOLESALE_ORIGIN + "/api/admin/cafe24/callback", tokenKey: Buffer.alloc(32, 7) } as any });
const actions = createOrderActionStore(db);
app.post("/act", async (req, res) => { try { res.json(await actions.run(req, "cafe24", "1", async () => ({ id: "1", outcome: "success", message: "" }) as any)); } catch (e: any) { res.status(e.status ?? 500).json({ message: e.message }); } });
const server = app.listen(0); await new Promise((r) => server.once("listening", r));
const call = (host: string, method: string, path: string, body?: unknown, origin = "https://" + host, extra = {}) => new Promise<{ status: number; body: any; location?: string }>((done, fail) => {
  const r = request({ port: (server.address() as AddressInfo).port, method, path, headers: { host, origin, "content-type": "application/json", ...extra } }, (res) => {
    let t = ""; res.on("data", (c) => t += c).on("end", () => { let b: any = t; try { b = JSON.parse(t); } catch { /* 글 */ } done({ status: res.statusCode!, body: b, location: res.headers.location }); }); });
  r.on("error", fail); r.end(body === undefined ? undefined : JSON.stringify(body));
});
const put = (host: string, split: unknown, origin?: string) => call(host, "PUT", "/api/admin/site", { split }, origin);
assert.equal((await put(SHOP, true)).status, 409);
assert.equal((await put(SHOP, true, HQ_ORIGIN)).status, 409);
assert.equal((await put(HQ, true, "https://partner.knitcoffee.co.kr")).status, 403);
assert.equal((await put(HQ, "yes")).status, 400);
role = "manager"; assert.equal((await put(HQ, true)).status, 403); assert.equal((await call(HQ, "GET", "/api/admin/site")).status, 200); role = "owner";
assert.equal((await call(SHOP, "GET", "/which")).body, "all");
assert.equal((await put(HQ, true)).body.split, true);
assert.deepEqual([(await call(SHOP, "GET", "/which")).body, (await call(HQ, "GET", "/which")).body, (await call("web.up.railway.app", "GET", "/which")).body], ["wholesale", "hq", "all"]);
await put(HQ, true); assert.deepEqual(logs, [true]);
assert.equal((await put(SHOP, false)).body.split, false);
await put(HQ, true); assert.equal((await put("web.up.railway.app", false)).body.split, false);
role = ""; assert.equal((await call(HQ, "GET", "/api/admin/site")).status, 403); role = "owner";

// 주문 처리: 본사 주소에서도 되고, 다른 하위 사이트에서는 안 된다
process.env.PUBLIC_URL = WHOLESALE_ORIGIN;
const act = (origin: string) => call(HQ, "POST", "/act", { confirmed: true, action: "confirm" }, origin, { "x-order-action-key": crypto.randomUUID() });
assert.equal((await act("https://partner.knitcoffee.co.kr")).status, 403);
assert.equal((await act(HQ_ORIGIN)).body.outcome, "success");

// 카페24 연결: 본사에서 시작하면 도매로 돌아온 응답을 본사로 한 번만 넘긴다
const connect = async (host: string) => new URL((await call(host, "POST", "/api/admin/cafe24/connect", {})).body.url).searchParams.get("state")!;
const back = (host: string, state: string) => call(host, "GET", `/api/admin/cafe24/callback?error=access_denied&state=${state}`);
let state = await connect(HQ);
role = ""; // 도매에는 로그인하지 않은 상태
assert.equal((await back(SHOP, state)).location, `${HQ_ORIGIN}/api/admin/cafe24/callback?error=access_denied&state=${state}`);
assert.equal((await back(SHOP, state)).status, 403);
role = "owner";
const landed = await back(HQ, state);
assert.equal(landed.status, 302); assert.match(landed.location!, /^\/\?cafe24_connection_error=access_denied#\/admin\/cafe24-orders/);
state = await connect(SHOP); assert.match((await back(SHOP, state)).location!, /^\/\?cafe24/);
state = await connect(HQ); clock += 11 * 60000; assert.equal((await back(SHOP, state)).status, 400);
assert.equal((await back(SHOP, "a".repeat(64))).status, 400);
assert.equal((await call(HQ, "POST", "/api/admin/cafe24/connect", {}, "https://partner.knitcoffee.co.kr")).status, 403);
server.close();
console.log("sites ok");
