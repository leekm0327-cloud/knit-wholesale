// 바깥 백업: 잠그기, 보내기, 다시 열기, 오래된 것 지우기, 상태 주소, 실패 재시도
// 실행: node_modules/.bin/tsx script/tests/offsite-backup.test.ts   (임시 DB와 가짜 저장소만 쓴다)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";

const dir = mkdtempSync(path.join(tmpdir(), "knit-offsite-test-"));
process.env.DATA_DIR = dir;
const temp = path.join(dir, "tmp"); mkdirSync(temp); process.env.TMPDIR = temp;
process.env.INITIAL_ADMIN_PASSWORD = "test-only-password-123";
for (const k of Object.keys(process.env)) if (/^(RESEND|SOLAPI|KAKAO|R2_|BACKUP_)/.test(k)) delete process.env[k];
const SECRET = "test-secret", PASS = "test-only-passphrase-0123456789";

// 가짜 R2. 서명을 받은 요청 그대로 다시 계산해 맞는지 본다.
const store = new Map<string, Buffer>(); let corrupt = false, down = false; const calls: string[] = [];
const h = (k: any, v: string) => crypto.createHmac("sha256", k).update(v).digest();
const fake = createServer((req, res) => {
  const parts: Buffer[] = []; req.on("data", (d) => parts.push(d)).on("end", () => {
    const body = Buffer.concat(parts), url = new URL(req.url!, "http://x"), date = String(req.headers["x-amz-date"]), day = date.slice(0, 8);
    calls.push(`${req.method} ${url.pathname}`);
    const hash = crypto.createHash("sha256").update(body).digest("hex");
    const text = [req.method, url.pathname, url.search.slice(1), `host:${req.headers.host}`, `x-amz-content-sha256:${hash}`, `x-amz-date:${date}`, "", "host;x-amz-content-sha256;x-amz-date", hash].join("\n");
    const key = h(h(h(h("AWS4" + SECRET, day), "auto"), "s3"), "aws4_request");
    const want = h(key, ["AWS4-HMAC-SHA256", date, `${day}/auto/s3/aws4_request`, crypto.createHash("sha256").update(text).digest("hex")].join("\n")).toString("hex");
    const fail = (n: number, c: string) => res.writeHead(n).end(`<Error><Code>${c}</Code></Error>`);
    if (down) return fail(503, "ServiceUnavailable");
    if (!String(req.headers.authorization).endsWith("Signature=" + want)) return fail(403, "SignatureDoesNotMatch");
    const name = decodeURIComponent(url.pathname).replace(/^\/bucket\/?/, "");
    if (req.method === "PUT") { store.set(name, body); return res.end(); }
    if (req.method === "DELETE") { store.delete(name); return res.writeHead(204).end(); }
    if (!name) return res.end(`<R>${[...store].filter(([k]) => k.startsWith(url.searchParams.get("prefix")!)).map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`).join("")}</R>`);
    const found = store.get(name); if (!found) return fail(404, "NoSuchKey");
    const out = Buffer.from(found); if (corrupt) out[out.length - 1] ^= 1; res.end(out);
  });
});
await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));

const { sqlite: db, storage } = await import("../../server/storage");
const { registerAutomationRoutes, createBackupFile, runJob, automationProblems, automationTick } = await import("../../server/automation");
const { lock, unlock, runOffsite, offsiteMissing } = await import("../../server/offsite-backup");
const { OFFSITE_KEEP_DAYS, OFFSITE_START } = await import("../../shared/offsite-backup");
const { PRIVACY_TEXT, PRIVACY_EFFECTIVE_DATE } = await import("../../client/src/content/privacy");
const { PRIVACY_TEXT_20270101 } = await import("../../client/src/content/privacy-20270101");
const app = express(); let role = "";
app.use((req: any, _res, next) => { req.session = role ? { userId: 1, role: "admin", adminRole: role } : {}; next(); });
registerAutomationRoutes(app);
const server = createServer(app); await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const at = Date.parse(`${OFFSITE_START}T04:10:00+09:00`), send = (t: number) => runOffsite(createBackupFile, t);
const person = (email: string, role: string) => storage.createCustomer({ email, password: "x", role, adminRole: "owner", businessName: "시험상점 " + role, managerName: "김대표", phone: "", bizRegNo: "", taxEmail: "", defaultAddress: "", paymentMethod: "transfer" } as any);
await person("owner@example.test", "admin"); await person("shop@example.test", "customer");
try {
  // 설정 전에는 보내지 않고, 빠진 이름만 알린다
  await assert.rejects(send(at), /BACKUP_PASSPHRASE/);
  Object.assign(process.env, { R2_ENDPOINT: `http://127.0.0.1:${(fake.address() as any).port}`, R2_BUCKET: "bucket", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: SECRET, BACKUP_PASSPHRASE: "short" });
  assert.match(offsiteMissing().join(), /20자/); process.env.BACKUP_PASSPHRASE = PASS; assert.deepEqual(offsiteMissing(), []);
  // 새 방침 시행일 전에는 요청 자체가 없다
  await assert.rejects(send(at - 86400000), /시행일/); assert.equal(calls.length, 0);

  // 보내고, 다시 열고, 원본과 같다. 저장소에는 읽을 수 있는 내용이 없다
  assert.match(await send(at), /다시 열어 확인함/);
  const [name, file] = [...store][0]; assert.match(name, /^wholesale\/knit-20270107-0410\.db\.gz\.enc$/);
  assert.ok(!file.includes("SQLite format") && !file.includes("customers"));
  assert.ok(unlock(file, PASS).subarray(0, 15).equals(Buffer.from("SQLite format 3")));
  assert.throws(() => unlock(file, PASS + "x"), /암호/);
  assert.ok(!lock(Buffer.from("a"), PASS).equals(lock(Buffer.from("a"), PASS)), "같은 내용도 매번 다르게 잠근다");
  assert.deepEqual(readdirSync(temp).filter((f) => f.startsWith("knit-offsite-")), [], "잠기지 않은 임시 파일이 남지 않는다");

  // 서버 없이 여는 도구
  const enc = path.join(dir, "a.enc"), out = path.join(dir, "a.db"); writeFileSync(enc, file);
  assert.equal(spawnSync("node", ["script/open-offsite-backup.mjs", enc, out], { input: PASS + "\n" }).status, 0);
  assert.ok(readFileSync(out).equals(unlock(file, PASS)));

  // 30일이 지난 우리 파일만 지운다. 확인에 실패한 날은 지우지 않는다
  store.set("wholesale/other.txt", Buffer.from("x")); store.set("partner/knit-20200101-0410.db.gz.enc", Buffer.from("x"));
  const later = at + (OFFSITE_KEEP_DAYS + 1) * 86400000;
  corrupt = true; await assert.rejects(send(later), /열 수 없습니다/); assert.ok(store.has(name)); corrupt = false;
  assert.match(await send(later), /1개 삭제/); assert.ok(!store.has(name)); assert.ok(store.has("wholesale/other.txt") && store.has("partner/knit-20200101-0410.db.gz.enc"));
  down = true; await assert.rejects(send(later), /503 ServiceUnavailable/); down = false;

  // 목록과 내려받기는 대표만
  const list = "/api/admin/automation/offsite", kept = [...store.keys()].find((k) => k.startsWith("wholesale/knit"))!.slice(10);
  for (const r of ["", "manager"]) { role = r; for (const u of [list, `${list}/${kept}`]) assert.equal((await fetch(base + u)).status, 403); }
  role = "owner"; const seen = await (await fetch(base + list)).text(); assert.ok(seen.includes(kept) && !seen.includes(SECRET) && !seen.includes(PASS));
  const got = await fetch(`${base}${list}/${kept}`); assert.equal(got.status, 200);
  assert.ok(Buffer.from(await got.arrayBuffer()).subarray(0, 15).equals(Buffer.from("SQLite format 3")));
  assert.equal((await fetch(`${base}${list}/${encodeURIComponent("../x")}`)).status, 502);

  // 상태 주소: 로그인 없이 정해진 글자만
  role = ""; const status = async () => (await fetch(base + "/status")).text();
  const kst = (d = 0) => new Date(Date.now() + 9 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  db.prepare("UPDATE automation_jobs SET enabled=0").run(); assert.equal(await status(), "KNIT-OK · 정상");
  const job = (day: string, st: string, ago: number) => db.prepare("UPDATE automation_jobs SET enabled=1,hour=0,minute=0,last_run_date=?,last_status=?,last_run_at=? WHERE job_key='offsite_backup'").run(day, st, Date.now() - ago);
  job(kst(2), "ok", 2 * 86400000); assert.equal(await status(), "CHECK · 확인 필요"); assert.match((await automationProblems())[0], /돌지 않았/);
  job(kst(), "ok", 0); assert.equal(await status(), "KNIT-OK · 정상");

  // 카카오 연결이 곧 끊기거나 직원 알림에 올해 공휴일이 없으면 알린다
  const { initStaffAlerts, readAlertState } = await import("../../server/staff-alerts");
  await storage.upsertKakaoTokens({ accessToken: "a", refreshToken: "b", accessTokenExpiresAt: Date.now() + 3600000, refreshTokenExpiresAt: Date.now() + 3 * 86400000 } as any);
  assert.match((await automationProblems()).join(), /카카오 알림/); db.prepare("DELETE FROM kakao_tokens").run(); assert.deepEqual(await automationProblems(), []);
  initStaffAlerts(db);
  const years = (list: number[], enabled = true) => db.prepare("UPDATE staff_alert_settings SET config=? WHERE id=1").run(JSON.stringify({ ...readAlertState(db).config, enabled, holidayYears: list }));
  const y = Number(kst().slice(0, 4)); years([2099]); assert.match((await automationProblems()).join(), /직원 알림/);
  years([2099], false); assert.deepEqual(await automationProblems(), []); years([y, y + 1]); assert.deepEqual(await automationProblems(), []);

  // 실패하면 한 시간 뒤 한 번만 다시 한다. 다시 할 때까지는 바깥에 알리지 않는다
  db.prepare("DELETE FROM automation_runs").run(); down = true;
  const tries = () => (db.prepare("SELECT COUNT(*) n FROM automation_runs").get() as any).n;
  await runJob("offsite_backup", "schedule"); assert.equal(tries(), 1); assert.equal(await status(), "KNIT-OK · 정상");
  await automationTick(); assert.equal(tries(), 1);
  db.prepare("UPDATE automation_jobs SET last_run_at=last_run_at-3600001 WHERE job_key='offsite_backup'").run();
  await automationTick(); assert.equal(tries(), 2); assert.equal(await status(), "CHECK · 확인 필요");
  db.prepare("UPDATE automation_jobs SET last_run_at=last_run_at-3600001 WHERE job_key='offsite_backup'").run();
  await automationTick(); assert.equal(tries(), 2, "두 번까지만");

  // 처리방침과 코드가 같은 약속을 한다
  assert.equal(PRIVACY_EFFECTIVE_DATE, "2027년 1월 7일");
  assert.ok(PRIVACY_TEXT.includes(`${OFFSITE_KEEP_DAYS}일이 지나면 지웁니다`) && PRIVACY_TEXT.includes("**Cloudflare, Inc.**"));
  assert.ok(!PRIVACY_TEXT_20270101.includes("백업 보관") && PRIVACY_TEXT_20270101.includes("2027년 1월 1일부터"));
  console.log("ok offsite-backup");
} finally { server.close(); fake.close(); fake.closeAllConnections(); db.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(0);
