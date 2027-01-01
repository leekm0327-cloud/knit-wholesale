import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-partner-order-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
const { createPartnerOrderAlert, PARTNER_ORDER_TEMPLATE } = await import("../../server/partner-order-alert");

const db = new Database(":memory:"), sent: any[] = [];
let waiting: number | null = 1, alertOn = true, status = "APPROVED";
const deps = {
  totals: async () => waiting === null ? null : { open: true, count: 0, amount: 0, tasks: [{ title: "확인할 발주", count: waiting, href: "" }] },
  settings: () => ({ alertOn, alertPhone: "01000000001, 01000000002 01000000001" }),
  templates: async () => [{ templateId: "T1", name: PARTNER_ORDER_TEMPLATE, status, inspectionStatus: "", content: "" }],
  send: async (m: any) => { sent.push(m); return { ok: false, detail: "가짜 실패" }; },
};
let check = createPartnerOrderAlert(db, deps);
const at = async (n: number | null) => { waiting = n; await check(); return sent.splice(0); };

assert.equal((await at(1)).length, 0, "처음에는 기준만 잡는다");
const first = await at(2);
assert.deepEqual(first.map((m) => [m.phone, m.templateId, m.variables]), [["01000000001", "T1", { 발주건수: "2" }], ["01000000002", "T1", { 발주건수: "2" }]]);
assert.equal((await at(2)).length, 0, "실패해도 같은 건을 다시 보내지 않는다");
assert.equal((await at(null)).length, 0); assert.equal((await at(2)).length, 0, "연결이 끊겼다 돌아와도 그대로");
check = createPartnerOrderAlert(db, deps);
assert.equal((await at(3)).length, 2, "서버가 다시 켜지는 사이 들어온 발주도 알린다");
assert.equal((await at(0)).length, 0); assert.equal((await at(1)).length, 2, "처리한 뒤 새로 들어온 발주");
status = "PENDING"; assert.equal((await at(2)).length, 0, "승인 전 템플릿은 쓰지 않는다");
status = "APPROVED"; alertOn = false; assert.equal((await at(3)).length, 0, "주문 알림을 끄면 보내지 않는다");
console.log("PASS partner order alert");
