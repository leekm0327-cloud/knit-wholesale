// 이 기기에 저장된 거래처 계정 (여러 지점 계정 전환용)
//
// 비밀번호는 브라우저에 두지 않는다. 브라우저에는 무작위 기기 번호만 httpOnly 쿠키로 두고,
// 어느 거래처가 이 기기에 저장돼 있는지는 서버가 기억한다.
//  - DB에는 기기 번호의 해시만 남긴다. DB가 새어 나가도 그 값으로 로그인할 수 없다.
//  - 비밀번호가 바뀌면 credential 이 달라져 저장된 로그인이 저절로 풀린다.
import { createHash, randomBytes } from "node:crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import type Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { z } from "zod";

const DAY = 24 * 60 * 60 * 1000;
export const SAVED_LOGIN_DAYS = 180;
const MAX_ACCOUNTS = 20;

type DB = Database.Database;
type Account = { id: number; role: string; password: string; business_name: string; manager_name: string };

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const cookieName = () => (process.env.NODE_ENV === "production" ? "__Host-knit-device" : "knit-device");

export function installSavedLogins(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS saved_logins (
    device_hash TEXT NOT NULL,
    customer_id INTEGER NOT NULL,
    credential TEXT NOT NULL,
    last_used_at INTEGER NOT NULL,
    PRIMARY KEY (device_hash, customer_id)
  );
  CREATE INDEX IF NOT EXISTS idx_saved_logins_customer ON saved_logins (customer_id);`);
}

function deviceOf(req: Request): string {
  const prefix = `${cookieName()}=`;
  const raw = (req.headers.cookie ?? "").split(";").map((v) => v.trim()).find((v) => v.startsWith(prefix));
  const value = raw?.slice(prefix.length) ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
}

function writeCookie(res: Response, device: string) {
  res.cookie(cookieName(), device, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: SAVED_LOGIN_DAYS * DAY,
  });
}

/** 비밀번호를 확인한 직후에만 부른다. */
export function rememberLogin(db: DB, req: Request, res: Response, customer: { id: number; role: string; password: string }) {
  if (customer.role !== "customer") return;
  const device = deviceOf(req) || randomBytes(32).toString("base64url");
  const hash = sha(device);
  db.prepare(`INSERT INTO saved_logins (device_hash, customer_id, credential, last_used_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (device_hash, customer_id) DO UPDATE SET credential = excluded.credential, last_used_at = excluded.last_used_at`)
    .run(hash, customer.id, sha(customer.password), Date.now());
  db.prepare(`DELETE FROM saved_logins WHERE device_hash = ? AND customer_id NOT IN
    (SELECT customer_id FROM saved_logins WHERE device_hash = ? ORDER BY last_used_at DESC, rowid DESC LIMIT ?)`)
    .run(hash, hash, MAX_ACCOUNTS);
  // 같은 요청 안에서 여러 계정을 저장할 때 기기 번호가 갈라지지 않게 한다
  if (!deviceOf(req)) req.headers.cookie = [req.headers.cookie, `${cookieName()}=${device}`].filter(Boolean).join("; ");
  writeCookie(res, device);
}

function savedAccounts(db: DB, req: Request): Account[] {
  const device = deviceOf(req);
  if (!device) return [];
  const rows = db.prepare(`SELECT c.id, c.role, c.password, c.business_name, c.manager_name, s.credential
    FROM saved_logins s JOIN customers c ON c.id = s.customer_id
    WHERE s.device_hash = ? AND s.last_used_at > ? AND c.role = 'customer'
    ORDER BY s.last_used_at DESC, s.rowid DESC`)
    .all(sha(device), Date.now() - SAVED_LOGIN_DAYS * DAY) as (Account & { credential: string })[];
  return rows.filter((r) => r.credential === sha(r.password));
}

type LoginGuard = { blocked: (req: Request, id: string) => number; failed: (req: Request, id: string) => void };

export function registerSavedLogins(app: Express, db: DB, auth: RequestHandler, guard: LoginGuard) {
  app.get("/api/auth/saved-accounts", auth, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(savedAccounts(db, req).map((a) => ({ id: a.id, businessName: a.business_name, managerName: a.manager_name })));
  });

  app.post("/api/auth/switch", auth, (req, res) => {
    const id = z.number().int().positive().safeParse(req.body?.customerId);
    if (!id.success) return res.status(400).json({ message: "전환할 계정을 선택해 주세요." });
    const target = savedAccounts(db, req).find((a) => a.id === id.data);
    if (!target)
      return res.status(403).json({ message: "저장된 로그인이 만료되었습니다. ‘다른 계정 추가 로그인’으로 다시 로그인해 주세요." });
    // 앞 계정의 세션을 물려받지 않도록 새 세션으로 바꾼다
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ message: "계정을 전환하지 못했습니다. 다시 시도해 주세요." });
      req.session.userId = target.id;
      req.session.role = target.role;
      req.session.cookie.maxAge = 30 * DAY;
      req.session.save((error) => {
        if (error) return res.status(500).json({ message: "계정을 전환하지 못했습니다. 다시 시도해 주세요." });
        rememberLogin(db, req, res, target);
        res.json({ ok: true });
      });
    });
  });

  app.delete("/api/auth/saved-accounts/:id", auth, (req, res) => {
    const device = deviceOf(req);
    if (device) db.prepare("DELETE FROM saved_logins WHERE device_hash = ? AND customer_id = ?").run(sha(device), Number(req.params.id));
    res.json({ ok: true });
  });

  // 예전 방식으로 브라우저에 남아 있던 비밀번호를 한 번만 확인해 새 방식으로 옮긴다.
  // 브라우저는 이 응답을 받으면 저장된 비밀번호를 지운다.
  app.post("/api/auth/saved-accounts/import", async (req, res) => {
    const parsed = z.array(z.object({ businessName: z.string().min(1).max(200), password: z.string().min(1).max(200) }))
      .max(MAX_ACCOUNTS).safeParse(req.body?.accounts);
    if (!parsed.success) return res.status(400).json({ message: "저장된 계정 정보를 확인하지 못했습니다." });
    let moved = 0;
    for (const item of parsed.data) {
      if (guard.blocked(req, item.businessName)) continue;
      const customer = db.prepare("SELECT id, role, password FROM customers WHERE business_name = ? AND role = 'customer'")
        .get(item.businessName) as Account | undefined;
      if (!customer || !(await bcrypt.compare(item.password, customer.password))) {
        guard.failed(req, item.businessName);
        continue;
      }
      rememberLogin(db, req, res, customer);
      moved += 1;
    }
    res.json({ ok: true, moved });
  });
}
