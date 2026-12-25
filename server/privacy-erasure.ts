// 개인정보 삭제 — 거래처 삭제와 보관 기간이 지난 기록 정리.
//
// 원칙
//  1) 주문·입금·발주·세금계산서 기록은 세법에 따라 남긴다. 금액과 품목은 건드리지 않는다.
//  2) 남기는 주문에서는 담당자명·연락처·배송지·이메일·요청 사항을 지운다.
//  3) 나머지(채팅, 방문 신청, 문의, 게시글, 알림 등)는 지운다.
import type Database from "better-sqlite3";
import { shippingOrderFingerprint } from "./roastery-tracking";

type DB = Database.Database;
type Row = Record<string, any>;

const DAY = 24 * 60 * 60 * 1000;
export const INQUIRY_KEEP_YEARS = 1;
export const NOTICE_KEEP_YEARS = 1;
export const ACTIVITY_KEEP_YEARS = 2;

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const count = (db: DB, sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const hasTable = (db: DB, name: string) =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);

export class ErasureError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

/** 이 거래처가 남긴 문의. 로그인 없이 쓰는 문의라 연락처나 이메일로 찾는다. */
function matchingInquiries(db: DB, c: Row): Row[] {
  const phone = digits(c.phone), email = String(c.email ?? "").trim().toLowerCase();
  // 다른 거래처와 함께 쓰는 연락처면 누구의 문의인지 알 수 없으므로 그 값으로는 찾지 않는다
  const others = db.prepare("SELECT phone, email FROM customers WHERE id != ? AND role = 'customer'").all(c.id) as Row[];
  const usePhone = phone.length >= 9 && !others.some((o) => digits(o.phone) === phone);
  const useEmail = !!email && !others.some((o) => String(o.email ?? "").trim().toLowerCase() === email);
  return (db.prepare("SELECT id, phone, email, contact_name FROM wholesale_inquiries").all() as Row[]).filter((i) =>
    (usePhone && digits(i.phone) === phone) || (useEmail && String(i.email).trim().toLowerCase() === email));
}

function customerRow(db: DB, id: number): Row {
  const c = db.prepare("SELECT * FROM customers WHERE id = ?").get(id) as Row | undefined;
  if (!c) throw new ErasureError("거래처 없음", 404);
  if (c.role !== "customer") throw new ErasureError("거래처 계정만 여기에서 삭제할 수 있습니다.", 403);
  return c;
}

const openOrders = (db: DB, id: number) =>
  count(db, "SELECT COUNT(*) AS n FROM orders WHERE customer_id = ? AND status NOT IN ('done','cancelled')", id);

/** 삭제하기 전에 화면에 보여 줄 내용 */
export function erasurePreview(db: DB, id: number) {
  const c = customerRow(db, id);
  return {
    businessName: c.business_name as string,
    openOrders: openOrders(db, id),
    recentOrders: count(db, "SELECT COUNT(*) AS n FROM orders WHERE customer_id = ? AND status = 'done' AND created_at > ?", id, Date.now() - 60 * DAY),
    keptOrders: count(db, "SELECT COUNT(*) AS n FROM orders WHERE customer_id = ?", id),
    keptPayments: count(db, "SELECT COUNT(*) AS n FROM payments WHERE customer_id = ?", id),
    chats: count(db, "SELECT COUNT(*) AS n FROM chat_messages WHERE customer_id = ?", id),
    visits: count(db, "SELECT COUNT(*) AS n FROM visit_requests WHERE customer_id = ?", id),
    inquiries: matchingInquiries(db, c).length,
    posts: count(db, "SELECT COUNT(*) AS n FROM posts WHERE author_id = ?", id)
      + count(db, "SELECT COUNT(*) AS n FROM comments WHERE author_id = ?", id),
  };
}

/** 끝난 주문에서 연락에 쓰던 정보만 지운다. 금액·품목·상호·사업자번호는 그대로 둔다. */
function minimizeOrders(db: DB, customerId: number): number {
  const orders = db.prepare(`SELECT id, items, customer_snapshot, status, tracking_no FROM orders
    WHERE customer_id = ? AND status IN ('done','cancelled')`).all(customerId) as Row[];
  const hasShipments = hasTable(db, "roastery_shipments"), hasLegs = hasTable(db, "roastery_consignments");
  let changed = 0;
  for (const o of orders) {
    let snap: Row;
    try { snap = JSON.parse(o.customer_snapshot) || {}; } catch { snap = {}; }
    const next = JSON.stringify({
      businessName: snap.businessName ?? "", managerName: "", phone: "", bizRegNo: snap.bizRegNo ?? "",
      taxEmail: "", defaultAddress: "", paymentMethod: snap.paymentMethod ?? "",
    });
    if (next === o.customer_snapshot) continue;
    // 송장 기록은 주문 내용의 지문과 맞춰 본다. 지문도 같이 갱신해야 이미 끝난 배송이 '미발송'으로 되돌아가지 않는다.
    if (hasShipments) {
      const print = (snapshot: string) => shippingOrderFingerprint({
        items: o.items, customer_snapshot: snapshot, order_status: o.status, legacy_tracking: o.tracking_no });
      db.prepare("UPDATE roastery_shipments SET order_fingerprint = ? WHERE order_id = ? AND order_fingerprint = ?")
        .run(print(next), o.id, print(o.customer_snapshot));
    }
    if (hasLegs) {
      db.prepare(`UPDATE roastery_consignments SET order_fingerprint = roastery_dispatch_fingerprint(@items, @next, @status, @tracking)
        WHERE order_id = @id AND order_fingerprint = roastery_dispatch_fingerprint(@items, @prev, @status, @tracking)`)
        .run({ id: o.id, items: o.items, next, prev: o.customer_snapshot, status: o.status, tracking: o.tracking_no });
    }
    db.prepare("UPDATE orders SET customer_snapshot = ?, note = '' WHERE id = ?").run(next, o.id);
    if (hasTable(db, "roastery_assignments"))
      db.prepare("UPDATE roastery_assignments SET instruction = '' WHERE order_id = ?").run(o.id);
    changed += 1;
  }
  return changed;
}

const CUSTOMER_TABLES = [
  "chat_messages", "visit_requests", "favorites", "customer_prices", "password_reset_tokens",
  "customer_followups", "alimtalk_optout", "alimtalk_logs", "saved_logins",
];

function eraseLinked(db: DB, id: number) {
  for (const table of CUSTOMER_TABLES)
    if (hasTable(db, table)) db.prepare(`DELETE FROM ${table} WHERE customer_id = ?`).run(id);
  if (hasTable(db, "notice_message_recipients")) {
    // 같은 번호를 쓰는 다른 거래처가 있으면 중복 발송 방지 기록은 남겨 둔다
    db.prepare(`DELETE FROM notice_message_claims WHERE phone IN (SELECT phone FROM notice_message_recipients WHERE customer_id = ?)
      AND phone NOT IN (SELECT replace(replace(phone, '-', ''), ' ', '') FROM customers WHERE id != ?)`).run(id, id);
    db.prepare("UPDATE notice_message_recipients SET name = '삭제한 거래처', phone = 'deleted-' || customer_id WHERE customer_id = ?").run(id);
  }
  db.prepare("DELETE FROM comments WHERE author_id = ? OR post_id IN (SELECT id FROM posts WHERE author_id = ?)").run(id, id);
  db.prepare("DELETE FROM posts WHERE author_id = ?").run(id);
  db.prepare("DELETE FROM notifications WHERE link = ? OR link IN (SELECT '/admin/orders/' || id FROM orders WHERE customer_id = ?)")
    .run(`/admin/chat/${id}`, id);
  db.prepare("UPDATE activity_logs SET actor_email = '' WHERE actor_user_id = ? AND actor_role = 'customer'").run(id);
  db.prepare("UPDATE activity_logs SET metadata = NULL WHERE target_type = 'customer' AND target_id = ?").run(String(id));
  db.prepare("UPDATE ecount_logs SET request_json = '', response_json = '' WHERE ref_kind = 'customer' AND ref_id = ?").run(String(id));
}

function deleteInquiry(db: DB, i: Row) {
  db.prepare("DELETE FROM wholesale_inquiries WHERE id = ?").run(i.id);
  db.prepare("DELETE FROM notifications WHERE type = 'inquiry' AND body = ?").run(`${i.contact_name || "-"} · ${i.phone}`);
}

/** 거래처를 지운다. 되돌릴 수 없다. 진행 중인 주문이 있으면 아무것도 지우지 않는다. */
export function eraseCustomer(db: DB, id: number) {
  db.pragma("secure_delete = ON");
  return db.transaction(() => {
    const c = customerRow(db, id);
    const open = openOrders(db, id);
    if (open) throw new ErasureError(`진행 중인 주문이 ${open}건 있습니다. 처리완료하거나 취소한 뒤 삭제해 주세요.`);
    for (const i of matchingInquiries(db, c)) deleteInquiry(db, i);
    db.prepare(`DELETE FROM notifications WHERE type IN ('customer_register','visit_request','sample_request')
      AND substr(title, -length(?)) = ?`).run(` · ${c.business_name}`, ` · ${c.business_name}`);
    const orders = minimizeOrders(db, id);
    eraseLinked(db, id);
    if (hasTable(db, "sessions"))
      db.prepare("DELETE FROM sessions WHERE json_valid(sess) AND json_extract(sess, '$.userId') = ?").run(id);
    db.prepare("DELETE FROM customers WHERE id = ?").run(id);
    return { businessName: c.business_name as string, orders };
  }).immediate();
}

/** 문의 한 건 삭제 */
export function eraseInquiry(db: DB, id: number): boolean {
  db.pragma("secure_delete = ON");
  return db.transaction(() => {
    const i = db.prepare("SELECT id, phone, contact_name FROM wholesale_inquiries WHERE id = ?").get(id) as Row | undefined;
    if (!i) return false;
    deleteInquiry(db, i);
    return true;
  }).immediate();
}

function yearsBefore(now: number, years: number): number {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.getTime();
}

/** 보관 기간이 지난 기록과, 예전에 삭제한 거래처가 남긴 기록을 정리한다. */
export function cleanExpiredPrivacy(db: DB, now = Date.now()) {
  db.pragma("secure_delete = ON");
  return db.transaction(() => {
    const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...args).changes;
    const inquiries = run("DELETE FROM wholesale_inquiries WHERE created_at < ?", yearsBefore(now, INQUIRY_KEEP_YEARS));
    const notices = run("DELETE FROM notifications WHERE created_at < ?", yearsBefore(now, NOTICE_KEEP_YEARS))
      + run("DELETE FROM alimtalk_logs WHERE created_at < ?", yearsBefore(now, NOTICE_KEEP_YEARS));
    const activity = run("DELETE FROM activity_logs WHERE created_at < ?", yearsBefore(now, ACTIVITY_KEEP_YEARS));
    run("DELETE FROM password_reset_tokens WHERE expires_at < ?", now - DAY);
    run("DELETE FROM saved_logins WHERE last_used_at < ?", now - 180 * DAY);

    // 예전 삭제는 계정만 지웠다. 주인이 없는 기록을 찾아 새 기준으로 맞춘다.
    // 진행 중인 주문이 남아 있는 곳은 건드리지 않는다.
    const orphans = db.prepare(`SELECT DISTINCT customer_id AS id FROM (
        SELECT customer_id FROM orders UNION SELECT customer_id FROM chat_messages UNION SELECT customer_id FROM visit_requests)
      WHERE customer_id > 0 AND customer_id NOT IN (SELECT id FROM customers)`).all() as { id: number }[];
    let orphaned = 0;
    for (const { id } of orphans) {
      if (openOrders(db, id)) continue;
      const left = count(db, `SELECT (SELECT COUNT(*) FROM chat_messages WHERE customer_id = @id)
        + (SELECT COUNT(*) FROM visit_requests WHERE customer_id = @id) AS n`, { id });
      const orders = minimizeOrders(db, id);
      if (!left && !orders) continue;
      eraseLinked(db, id);
      orphaned += 1;
    }
    return { inquiries, notices, activity, orphaned };
  }).immediate();
}
