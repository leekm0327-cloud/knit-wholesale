// 사이트가 열리지 않을 때, R2에서 받은 백업을 내 컴퓨터에서 여는 도구. Node만 있으면 된다.
// 실행: node script/open-offsite-backup.mjs 받은파일.db.gz.enc 열린파일.db
import { createDecipheriv, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { gunzipSync } from "node:zlib";

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error("받은 파일과 새 파일 이름을 적어 주세요."); process.exit(1); }
if (existsSync(to)) { console.error("같은 이름의 파일이 이미 있습니다."); process.exit(1); }
const ask = createInterface({ input: process.stdin, output: process.stdout });
const passphrase = (await ask.question("백업 암호: ")).trim(); ask.close();
const file = readFileSync(from);
if (file.subarray(0, 8).toString() !== "KNITBK01") { console.error("바깥 백업 파일이 아닙니다."); process.exit(1); }
try {
  const d = createDecipheriv("aes-256-gcm", scryptSync(passphrase, file.subarray(8, 24), 32), file.subarray(24, 36));
  d.setAuthTag(file.subarray(36, 52));
  writeFileSync(to, gunzipSync(Buffer.concat([d.update(file.subarray(52)), d.final()])), { mode: 0o600 });
  console.log("열었습니다:", to);
} catch { console.error("암호가 다르거나 파일이 손상되어 열 수 없습니다."); process.exit(1); }
