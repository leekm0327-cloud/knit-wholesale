// 저장된 계정(비밀번호 없이 전환) · 거래처 삭제 · 보관 기간 정리 · 문의 게시판 공개 범위
// 실행: node_modules/.bin/tsx script/tests/privacy.test.ts   (임시 DB만 쓴다)
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import bcrypt from "bcryptjs";

const dir = mkdtempSync(path.join(tmpdir(), "knit-privacy-test-"));
process.env.DATA_DIR = dir;
process.env.INITIAL_ADMIN_PASSWORD = "test-only-password-123";
for (const k of Object.keys(process.env)) if (/^(RESEND|SOLAPI|KAKAO|ECOUNT|SMTP|MAIL|NOTIFY|CAFE24|NAVER)/.test(k)) delete process.env[k];

const { sqlite: db } = await import("../../server/storage");
const { registerRoutes } = await import("../../server/routes");
const { SAVED_LOGIN_DAYS } = await import("../../server/saved-logins");
const { PRIVACY_TEXT } = await import("../../client/src/content/privacy");
const { cleanExpiredPrivacy, INQUIRY_KEEP_YEARS, ACTIVITY_KEEP_YEARS } = await import("../../server/privacy-erasure");
const { shippingOrderFingerprint, hasValidShippingTracking } = await import("../../server/roastery-tracking");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;

class Browser {
  jar = new Map<string, string>();
  async call(method: string, url: string, body?: unknown) {
    const res = await fetch(base + url, {
      method, headers: { "Content-Type": "application/json", cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [k, ...v] = c.split(";")[0].split("=");
      this.jar.set(k, v.join("="));
      if (k.includes("device")) assert.match(c, /HttpOnly/i);
    }
    return { status: res.status, data: await res.json().catch(() => null) as any };
  }
}
const hash = bcrypt.hashSync("secret-pass", 4);
const add = (name: string, phone: string, extra: Record<string, unknown> = {}) => Number(db.prepare(
  `INSERT INTO customers (email, password, role, admin_role, business_name, manager_name, phone, biz_reg_no, tax_email, default_address, biz_verified, created_at)
   VALUES (@email, @password, @role, 'owner', @name, '홍담당', @phone, '1234567890', @email, '서울시 어딘가 1', 1, 1)`)
  .run({ email: `${phone}@t.kr`, password: hash, role: "customer", name, phone, ...extra }).lastInsertRowid);
const one = (sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as any;

try {
  const A = add("가게A", "010-1111-1111"), B = add("가게B", "010-2222-2222"), C = add("가게C", "010-3333-3333");
  add("관리자X", "010-9999-9999", { role: "admin", email: "boss@t.kr" });
  const admin = new Browser();
  assert.equal((await admin.call("POST", "/api/admin/login", { email: "boss@t.kr", password: "secret-pass" })).status, 200);

  // ── 저장된 계정 ──
  const u = new Browser();
  const login = (b: Browser, businessName: string, extra = {}) => b.call("POST", "/api/auth/login", { businessName, password: "secret-pass", ...extra });
  await login(u, "가게A");
  assert.deepEqual((await u.call("GET", "/api/auth/saved-accounts")).data, [], "체크하지 않으면 저장하지 않는다");
  await login(u, "가게A", { saveAccount: true });
  await login(u, "가게B", { saveAccount: true });
  const saved = await u.call("GET", "/api/auth/saved-accounts");
  assert.deepEqual(saved.data.map((x: any) => x.id).sort(), [A, B].sort());
  assert.ok(!/password|credential|secret/i.test(JSON.stringify(saved.data)));
  assert.equal((await u.call("POST", "/api/auth/switch", { customerId: A })).status, 200);
  assert.equal((await u.call("GET", "/api/auth/me")).data.id, A);
  assert.equal((await u.call("POST", "/api/auth/switch", { customerId: C })).status, 403, "저장하지 않은 계정으로는 못 바꾼다");
  const thief = new Browser();
  assert.equal((await thief.call("POST", "/api/auth/switch", { customerId: A })).status, 401);
  await login(thief, "가게C");
  assert.equal((await thief.call("POST", "/api/auth/switch", { customerId: A })).status, 403, "다른 기기에서는 못 바꾼다");
  assert.ok(![...u.jar.values()].some((v) => one("SELECT 1 x FROM saved_logins WHERE device_hash = ?", v)), "DB에는 해시만 있다");
  db.prepare("UPDATE customers SET password = ? WHERE id = ?").run(bcrypt.hashSync("changed", 4), B);
  assert.equal((await u.call("POST", "/api/auth/switch", { customerId: B })).status, 403, "비밀번호가 바뀌면 풀린다");
  db.prepare("UPDATE customers SET password = ? WHERE id = ?").run(hash, B);
  await u.call("DELETE", `/api/auth/saved-accounts/${B}`);
  assert.deepEqual((await u.call("GET", "/api/auth/saved-accounts")).data.map((x: any) => x.id), [A]);
  const old = new Browser();
  const moved = await old.call("POST", "/api/auth/saved-accounts/import", { accounts: [
    { businessName: "가게A", password: "secret-pass" }, { businessName: "가게B", password: "secret-pass" },
    { businessName: "가게C", password: "wrong" }, { businessName: "관리자X", password: "secret-pass" }] });
  assert.equal(moved.data.moved, 2, "맞는 거래처 계정만 옮긴다");
  await login(old, "가게A");
  assert.deepEqual((await old.call("GET", "/api/auth/saved-accounts")).data.map((x: any) => x.id).sort(), [A, B].sort());

  // ── 문의 게시판 ──
  const b = new Browser(); await login(b, "가게B");
  const post = async (who: Browser, category: string, title: string) => (await who.call("POST", "/api/posts", { category, title, body: "내용" })).data.id;
  const mine = await post(u, "inquiry", "A의 문의"), free = await post(u, "free", "A의 자유 글"), guide = await post(admin, "inquiry", "문의 안내");
  const list = async (who: Browser, q = "") => (await who.call("GET", `/api/posts${q}`)).data;
  assert.deepEqual((await list(b, "?category=inquiry")).map((p: any) => p.id), [guide]);
  assert.ok(!(await list(b)).some((p: any) => p.id === mine), "분류 없이 불러도 섞이지 않는다");
  assert.ok((await list(b, "?category=free")).some((p: any) => p.id === free));
  assert.equal((await b.call("GET", `/api/posts/${mine}`)).status, 404);
  assert.equal((await b.call("POST", `/api/posts/${mine}/comments`, { body: "끼어들기" })).status, 404);
  assert.equal((await u.call("GET", `/api/posts/${mine}`)).status, 200);
  assert.equal((await admin.call("POST", `/api/posts/${mine}/comments`, { body: "답변" })).status, 200);
  assert.equal((await u.call("GET", `/api/posts/${mine}`)).data.comments.length, 1);
  await u.call("POST", `/api/posts/${guide}/comments`, { body: "A의 댓글" });
  assert.equal((await b.call("GET", `/api/posts/${guide}`)).data.comments.length, 0, "안내 글에 단 남의 댓글은 안 보인다");
  assert.equal((await list(b, "?category=inquiry"))[0].commentCount, 0);
  assert.equal((await admin.call("GET", `/api/posts/${guide}`)).data.comments.length, 1);

  // ── 거래처 삭제 ──
  const snap = JSON.stringify({ businessName: "가게A", managerName: "홍담당", phone: "010-1111-1111", bizRegNo: "1234567890", taxEmail: "a@t.kr", defaultAddress: "서울시 어딘가 1", paymentMethod: "transfer" });
  const items = JSON.stringify([{ productId: null, name: "실크 1kg", qty: 5, unitPrice: 1000, amount: 5000 }]);
  const order = (cid: number, no: string, status: string) => Number(db.prepare(`INSERT INTO orders (order_no, customer_id, customer_snapshot, items, supply_amount, vat, total_amount, note, status, created_at)
    VALUES (?, ?, ?, ?, 5000, 500, 5500, '현관 비밀번호 1234', ?, ?)`).run(no, cid, snap, items, status, Date.now()).lastInsertRowid);
  const done = order(A, "KC-1", "done"), open = order(A, "KC-2", "pending"), others = order(B, "KC-3", "done");
  db.prepare("INSERT INTO roastery_shipments (order_id, carrier, tracking, state, order_fingerprint, updated_at) VALUES (?, 'CJ', '123456789012', 'dispatch_confirmed', ?, 1)")
    .run(done, shippingOrderFingerprint({ items, customer_snapshot: snap, order_status: "done", legacy_tracking: "" }));
  db.prepare(`INSERT INTO roastery_consignments (order_id, method, carrier, tracking, complete, order_fingerprint, requester, request_key, request_hash, created_at)
    VALUES (?, 'quick', '', '', 1, roastery_dispatch_fingerprint(?, ?, 'done', ''), 't', 'k', 'h', 1)`).run(done, items, snap);
  db.prepare("INSERT INTO payments (customer_id, paid_at, amount, method, memo, created_at) VALUES (?, '2026-12-01', 5500, 'transfer', '', 1)").run(A);
  for (const id of [A, B]) {
    db.prepare("INSERT INTO chat_messages (customer_id, sender, body, created_at) VALUES (?, 'customer', '안녕하세요', 1)").run(id);
    db.prepare("INSERT INTO visit_requests (customer_id, business_name, phone, created_at) VALUES (?, 'x', '010', 1)").run(id);
  }
  const inquiry = (phone: string, at: number, name = "문의자") => Number(db.prepare(`INSERT INTO wholesale_inquiries (inquiry_type, business_name, contact_name, phone, message, created_at)
    VALUES ('wholesale', '어디', ?, ?, '내용', ?)`).run(name, phone, at).lastInsertRowid);
  const iA = inquiry("01011111111", Date.now()), iZ = inquiry("010-7777-7777", Date.now());
  assert.equal((await admin.call("DELETE", `/api/admin/customers/${A}`, {})).status, 409);
  assert.ok(one("SELECT 1 x FROM chat_messages WHERE customer_id = ?", A), "막히면 아무것도 지우지 않는다");
  assert.equal((await u.call("DELETE", `/api/admin/customers/${B}`, {})).status, 403);
  db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(open);
  const preview = (await admin.call("GET", `/api/admin/customers/${A}/erasure`)).data;
  assert.deepEqual([preview.openOrders, preview.recentOrders, preview.keptOrders, preview.keptPayments, preview.chats, preview.visits, preview.inquiries, preview.posts], [0, 1, 2, 1, 1, 1, 1, 3]);
  const beforeB = JSON.stringify(one("SELECT * FROM orders WHERE id = ?", others));
  const erased = await admin.call("DELETE", `/api/admin/customers/${A}`, {});
  assert.equal(erased.status, 200, JSON.stringify(erased.data));
  assert.equal((await u.call("GET", "/api/auth/me")).status, 401, "로그인도 풀린다");
  for (const [table, col] of [["customers", "id"], ["chat_messages", "customer_id"], ["visit_requests", "customer_id"], ["posts", "author_id"], ["comments", "author_id"], ["saved_logins", "customer_id"]])
    assert.equal(one(`SELECT COUNT(*) n FROM ${table} WHERE ${col} = ?`, A).n, 0, table);
  assert.equal(one("SELECT 1 x FROM wholesale_inquiries WHERE id = ?", iA), undefined);
  assert.ok(one("SELECT 1 x FROM wholesale_inquiries WHERE id = ?", iZ));
  const kept = one("SELECT * FROM orders WHERE id = ?", done), s = JSON.parse(kept.customer_snapshot);
  assert.deepEqual([kept.total_amount, kept.items, kept.note, s.businessName, s.bizRegNo, s.phone, s.managerName, s.defaultAddress, s.taxEmail], [5500, items, "", "가게A", "1234567890", "", "", "", ""]);
  assert.equal(one("SELECT COUNT(*) n FROM payments WHERE customer_id = ?", A).n, 1);
  const ship = one("SELECT * FROM roastery_shipments WHERE order_id = ?", done);
  assert.ok(hasValidShippingTracking({ ...kept, order_status: kept.status, legacy_tracking: kept.tracking_no, ...ship }), "끝난 배송은 끝난 채로 남는다");
  assert.equal(one("SELECT order_fingerprint = roastery_dispatch_fingerprint(?, ?, 'done', '') ok FROM roastery_consignments WHERE order_id = ?", items, kept.customer_snapshot, done).ok, 1);
  assert.equal(JSON.stringify(one("SELECT * FROM orders WHERE id = ?", others)), beforeB, "다른 거래처 주문은 그대로");
  assert.equal(one("SELECT COUNT(*) n FROM chat_messages WHERE customer_id = ?", B).n, 1);
  for (const url of ["/api/admin/orders", "/api/admin/stats", "/api/admin/balances", "/api/admin/customers", `/api/orders/${done}`, "/api/admin/roastery-shipping", "/api/admin/visit-requests"]) {
    const r = await admin.call("GET", url);
    assert.equal(r.status, 200, `${url} ${r.status}`);
  }
  assert.equal((await admin.call("DELETE", `/api/admin/customers/${one("SELECT id FROM customers WHERE role='admin' AND email='boss@t.kr'").id}`, {})).status, 403, "관리자 계정은 이 길로 못 지운다");

  // ── 문의 한 건 삭제 · 보관 기간 정리 ──
  assert.equal((await b.call("DELETE", `/api/admin/inquiries/${iZ}`)).status, 403);
  assert.equal((await admin.call("DELETE", `/api/admin/inquiries/${iZ}`)).status, 200);
  assert.equal((await admin.call("DELETE", `/api/admin/inquiries/${iZ}`)).status, 404);
  const now = Date.UTC(2027, 11, 25), day = 86400000;
  db.exec("DELETE FROM wholesale_inquiries; DELETE FROM notifications; DELETE FROM activity_logs");
  const gone = inquiry("1", now - 366 * day), stay = inquiry("2", now - 364 * day);
  for (const d of [731, 729]) db.prepare("INSERT INTO activity_logs (actor_user_id, actor_email, actor_role, action, created_at) VALUES (1, 'x', 'owner', ?, ?)").run(String(d), now - d * day);
  const lost = 987654; // 예전 방식으로 계정만 지워진 거래처
  const lostOrder = order(lost, "KC-4", "done");
  db.prepare("INSERT INTO chat_messages (customer_id, sender, body, created_at) VALUES (?, 'customer', '남은 채팅', 1)").run(lost);
  const orders = one("SELECT COUNT(*) n, SUM(total_amount) s FROM orders");
  const r = cleanExpiredPrivacy(db, now);
  assert.deepEqual([r.inquiries, r.activity, r.orphaned], [1, 1, 1]);
  assert.equal(one("SELECT id FROM wholesale_inquiries").id, stay); assert.notEqual(gone, stay);
  assert.equal(one("SELECT action FROM activity_logs").action, "729");
  assert.equal(JSON.parse(one("SELECT customer_snapshot s FROM orders WHERE id = ?", lostOrder).s).phone, "");
  assert.deepEqual(one("SELECT COUNT(*) n, SUM(total_amount) s FROM orders"), orders, "주문과 금액은 그대로");
  assert.equal(one("SELECT COUNT(*) n FROM chat_messages WHERE customer_id = ?", B).n, 1);
  assert.deepEqual([cleanExpiredPrivacy(db, now).orphaned, cleanExpiredPrivacy(db, now).inquiries], [0, 0], "다시 돌려도 더 지우지 않는다");
  const auto = (await admin.call("GET", "/api/admin/automation")).data.jobs;
  assert.deepEqual(auto.map((j: any) => [j.key, j.enabled]), [["privacy_cleanup", true], ["inactive_customers", false], ["online_sales", false], ["store_sales", false], ["cost_sync", false], ["backup", false], ["offsite_backup", false]]);
  assert.ok(auto[0].nextRunAt > Date.now(), "켜진 채 생겨도 오늘은 돌지 않는다");
  // ── 처리방침 ──
  const short = await fetch(base + "/privacy", { redirect: "manual" });
  assert.deepEqual([short.status, short.headers.get("location")], [302, "/#/privacy"]);
  assert.match(PRIVACY_TEXT, new RegExp(`문의\\*\\*   접수 후 ${INQUIRY_KEEP_YEARS}년`));
  assert.match(PRIVACY_TEXT, new RegExp(`업무 기록\\*\\*   ${ACTIVITY_KEEP_YEARS}년`));
  assert.match(PRIVACY_TEXT, new RegExp(`${SAVED_LOGIN_DAYS}일 동안 쓰지 않거나`));
  assert.ok(!/[〈〉]/.test(PRIVACY_TEXT), "정하지 않은 항목이 남아 있지 않다");
  console.log("PASS: privacy — saved accounts, private inquiries, erasure, retention");
} finally {
  server.close(); rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
