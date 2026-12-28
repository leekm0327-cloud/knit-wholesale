// 바깥 백업 — 장부 사본을 암호로 잠가 Cloudflare R2에 하루 한 번 보낸다.
//
//  1) 서버를 떠나기 전에 잠근다. R2에는 열 수 없는 파일만 있고, 여는 암호는 대표가 따로 보관한다.
//  2) 보낸 파일을 다시 받아 열어 본다. 열리지 않으면 그날 백업은 실패다.
//  3) 30일이 지난 파일은 지운다. 보관 기간은 개인정보 처리방침과 같아야 한다.
//  4) 새 처리방침 시행일 전에는 보내지 않는다.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { OFFSITE_KEEP_DAYS, OFFSITE_START } from "@shared/offsite-backup";

const MAGIC = Buffer.from("KNITBK01");
const DAY = 86_400_000;
const PREFIX = "wholesale/";
const NAME = /^knit-(\d{4})(\d{2})(\d{2})-(\d{4})\.db\.gz\.enc$/;

type Config = { endpoint: string; bucket: string; keyId: string; secret: string; passphrase: string };
const ENV = {
  endpoint: "R2_ENDPOINT", bucket: "R2_BUCKET", keyId: "R2_ACCESS_KEY_ID", secret: "R2_SECRET_ACCESS_KEY", passphrase: "BACKUP_PASSPHRASE",
} as const;
const read = (): Config => Object.fromEntries(Object.entries(ENV).map(([k, name]) => [k, (process.env[name] ?? "").trim()])) as Config;

/** 빠지거나 잘못된 설정의 이름만 돌려준다. 값은 화면과 기록에 남기지 않는다. */
export function offsiteMissing(): string[] {
  const c = read(), bad = (Object.keys(ENV) as (keyof Config)[]).filter((k) => !c[k]).map((k) => ENV[k] as string);
  if (c.endpoint && !/^https:\/\/[^/]+\/?$/.test(c.endpoint) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(c.endpoint)) bad.push(`${ENV.endpoint}(주소만, 버킷 이름 없이)`);
  if (c.passphrase && c.passphrase.length < 20) bad.push(`${ENV.passphrase}(20자 이상)`);
  return bad;
}
function config(): Config {
  const missing = offsiteMissing();
  if (missing.length) throw new Error(`바깥 백업 설정이 필요합니다: ${missing.join(", ")}`);
  return read();
}

// ===== 잠그고 열기 (gzip → AES-256-GCM) =====
const keyOf = (passphrase: string, salt: Buffer) => crypto.scryptSync(passphrase, salt, 32);
export function lock(plain: Buffer, passphrase: string): Buffer {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyOf(passphrase, salt), iv);
  const body = Buffer.concat([cipher.update(zlib.gzipSync(plain)), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}
export function unlock(file: Buffer, passphrase: string): Buffer {
  if (file.length < 53 || !file.subarray(0, 8).equals(MAGIC)) throw new Error("바깥 백업 파일이 아닙니다.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", keyOf(passphrase, file.subarray(8, 24)), file.subarray(24, 36));
  decipher.setAuthTag(file.subarray(36, 52));
  try { return zlib.gunzipSync(Buffer.concat([decipher.update(file.subarray(52)), decipher.final()])); }
  catch { throw new Error("암호가 다르거나 파일이 손상되어 열 수 없습니다."); }
}

// ===== R2 (S3 방식 서명) =====
const sha = (v: string | Buffer) => crypto.createHash("sha256").update(v).digest("hex");
const mac = (k: string | Buffer, v: string) => crypto.createHmac("sha256", k).update(v).digest();
const enc = (v: string) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

async function r2(c: Config, method: "GET" | "PUT" | "DELETE", key: string, query: Record<string, string> = {}, body?: Buffer): Promise<Buffer> {
  const url = new URL(c.endpoint), now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""), day = now.slice(0, 8);
  const uri = "/" + [c.bucket, ...(key ? key.split("/") : [])].map(enc).join("/");
  const search = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join("&");
  const hash = sha(body ?? ""), signed = "host;x-amz-content-sha256;x-amz-date", scope = `${day}/auto/s3/aws4_request`;
  const request = [method, uri, search, `host:${url.host}`, `x-amz-content-sha256:${hash}`, `x-amz-date:${now}`, "", signed, hash].join("\n");
  const signing = [day, "auto", "s3", "aws4_request"].reduce<Buffer | string>((k, v) => mac(k, v), "AWS4" + c.secret);
  const signature = mac(signing, ["AWS4-HMAC-SHA256", now, scope, sha(request)].join("\n")).toString("hex");
  let res: Response;
  try {
    res = await fetch(url.origin + uri + (search ? "?" + search : ""), {
      method, body, redirect: "error", signal: AbortSignal.timeout(120_000),
      headers: { "x-amz-date": now, "x-amz-content-sha256": hash, Authorization: `AWS4-HMAC-SHA256 Credential=${c.keyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}` },
    });
  } catch { throw new Error("R2에 연결하지 못했습니다."); }
  const data = Buffer.from(await res.arrayBuffer());
  if (!res.ok) {
    const code = /<Code>(\w+)<\/Code>/.exec(data.toString("utf8", 0, 2000))?.[1] ?? "";
    throw new Error(`R2 ${method} 실패 (${res.status}${code ? " " + code : ""})`);
  }
  return data;
}

export type OffsiteFile = { name: string; size: number; createdAt: number };
/** 우리가 만든 이름만 센다. 같은 버킷의 다른 파일은 보지도 지우지도 않는다. */
async function list(c: Config): Promise<OffsiteFile[]> {
  const xml = (await r2(c, "GET", "", { "list-type": "2", prefix: PREFIX, "max-keys": "1000" })).toString("utf8");
  const files: OffsiteFile[] = [];
  for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
    const name = /<Key>([^<]*)<\/Key>/.exec(block)?.[1].slice(PREFIX.length) ?? "", m = NAME.exec(name);
    if (m) files.push({ name, size: Number(/<Size>(\d+)<\/Size>/.exec(block)?.[1] ?? 0), createdAt: Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4].slice(0, 2)}:${m[4].slice(2)}:00+09:00`) });
  }
  return files.sort((a, b) => b.name.localeCompare(a.name));
}
export const listOffsite = () => list(config());
export async function openOffsite(name: string): Promise<Buffer> {
  if (!NAME.test(name)) throw new Error("잘못된 파일 이름입니다.");
  const c = config();
  return unlock(await r2(c, "GET", PREFIX + name), c.passphrase);
}

/** 되살릴 수 있는 장부인지 열어 본다. 거래처 수를 돌려준다. */
export function inspectLedger(file: string): number {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma("quick_check", { simple: true }) !== "ok") throw new Error("장부 사본이 손상되었습니다.");
    return (db.prepare("SELECT COUNT(*) AS n FROM customers").get() as { n: number }).n;
  } finally { db.close(); }
}

export async function runOffsite(snapshot: (dest: string) => Promise<unknown>, now = Date.now()): Promise<string> {
  const kst = new Date(now + 9 * 3_600_000).toISOString();
  if (kst.slice(0, 10) < OFFSITE_START) throw new Error(`새 개인정보 처리방침 시행일(${OFFSITE_START})부터 보낼 수 있습니다.`);
  // 잠그기 전 사본은 장부 볼륨이 아닌 임시 폴더에만 두고, 끝나면 지운다.
  const c = config(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "knit-offsite-")), made = path.join(dir, "made.db"), back = path.join(dir, "check.db");
  try {
    await snapshot(made);
    const count = inspectLedger(made);
    if (count < 1) throw new Error("거래처가 없는 장부라 보내지 않았습니다.");
    const plain = fs.readFileSync(made), name = `knit-${kst.slice(0, 10).replace(/-/g, "")}-${kst.slice(11, 16).replace(":", "")}.db.gz.enc`;
    const locked = lock(plain, c.passphrase);
    await r2(c, "PUT", PREFIX + name, {}, locked);
    const opened = unlock(await r2(c, "GET", PREFIX + name), c.passphrase);
    if (sha(opened) !== sha(plain)) throw new Error("보낸 백업이 원본과 다릅니다.");
    fs.writeFileSync(back, opened);
    if (inspectLedger(back) !== count) throw new Error("보낸 백업의 거래처 수가 원본과 다릅니다.");
    // 새 백업을 확인한 뒤에만 오래된 것을 지운다.
    const old = (await list(c)).filter((f) => f.createdAt < now - OFFSITE_KEEP_DAYS * DAY);
    for (const f of old) await r2(c, "DELETE", PREFIX + f.name);
    return `${name} (${(locked.length / 1024 / 1024).toFixed(1)}MB) 보내고 다시 열어 확인함${old.length ? ` · ${OFFSITE_KEEP_DAYS}일 지난 ${old.length}개 삭제` : ""}`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
