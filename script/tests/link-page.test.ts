import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import Database from "better-sqlite3";
import express from "express";
import { initSites } from "../../server/sites";

// serveStatic은 자기 폴더 옆의 public을 읽는다. 먼저 npm run build.
(globalThis as any).__dirname = "dist";
const { serveStatic } = await import("../../server/static");
const db = new Database(":memory:"); initSites(db);
const app = express(); let order: () => Promise<Response>; serveStatic(app, db, (() => order()) as typeof fetch);
const server = app.listen(0, "127.0.0.1"); await new Promise((r) => server.once("listening", r));
const get = (host: string, path: string) => new Promise<string>((done, fail) => request({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, path, headers: { Host: host } }, (r) => {
  let body = ""; r.on("data", (d) => body += d).on("end", () => done(body));
}).on("error", fail).end());

const page = readFileSync("client/public/link.html", "utf8");
assert.equal(await get("link.knitcoffee.co.kr", "/"), page);
assert.equal(await get("wholesale.knitcoffee.co.kr", "/link"), page);
for (const host of ["wholesale.knitcoffee.co.kr", "hq.knitcoffee.co.kr"]) assert.match(await get(host, "/"), /id="root"/);
// 사진이 빠지지 않았는지
for (const [, file] of page.matchAll(/(?:url\(|src=")(\/[^)"]+)/g)) assert.ok(existsSync("client/public" + file), file);
// 단체주문은 실제 주문을 받을 때만 열고, 체험용이거나 알 수 없으면 카카오톡으로 보낸다
const go = async (reply: () => Promise<Response>) => { order = reply; return get("link.knitcoffee.co.kr", "/link/group-order"); };
for (const c of [{ demo: true, pay: "" }, { demo: false, pay: "test" }, {}]) assert.match(await go(async () => Response.json(c)), /pf\.kakao\.com/);
assert.match(await go(async () => { throw new Error("down"); }), /pf\.kakao\.com/);
assert.match(await go(async () => new Response("x", { status: 502 })), /pf\.kakao\.com/);
for (const pay of ["live", ""]) assert.match(await go(async () => Response.json({ demo: false, pay })), /order\.knitcoffee\.co\.kr/);
server.close();
console.log("link page ok");
