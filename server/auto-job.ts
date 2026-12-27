// 매출·비용 자동 반영이 함께 쓰는 것: 설정 읽기와 저장, 입력 확인.
import type { RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { LEDGER_START_LIMIT, type JobState } from "../shared/auto-ledger";
import { dayPlus } from "../shared/staff-alerts";

type DB = Database.Database;
export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => { const t = Date.parse(v); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v; }, "날짜를 확인해 주세요.");
export const hasTable = (db: DB, name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
export const span = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = dayPlus(d, 1)) out.push(d); return out; };

export function readJob(db: DB, key: string, hour: number, minute: number): JobState & { config: Record<string, unknown> } {
  const row = hasTable(db, "automation_jobs") ? db.prepare("SELECT * FROM automation_jobs WHERE job_key=?").get(key) as any : null;
  let config: Record<string, unknown> = {};
  try { config = JSON.parse(row?.config ?? "{}"); } catch { /* 기본값을 쓴다 */ }
  const from = ymd.safeParse(config.from);
  return { enabled: row?.enabled === 1, from: from.success ? from.data : "", hour: row?.hour ?? hour, minute: row?.minute ?? minute,
    lastRunAt: row?.last_run_at ?? 0, lastStatus: row?.last_status ?? "", lastMessage: row?.last_message ?? "", config };
}
/** 켠 날은 저절로 돌지 않는다. 바로 넣고 싶으면 '지금 확인'을 누른다. */
export function saveJob(db: DB, key: string, p: { enabled: boolean; from: string } & Record<string, unknown>, today: string, now: number) {
  const { enabled, ...rest } = p, before = readJob(db, key, 6, 0);
  db.prepare("UPDATE automation_jobs SET enabled=?,config=?,last_run_date=CASE WHEN ?=1 AND enabled=0 THEN ? ELSE last_run_date END,updated_at=? WHERE job_key=?")
    .run(enabled ? 1 : 0, JSON.stringify({ ...before.config, ...rest }), enabled ? 1 : 0, today, now, key);
}
export function startError(p: { enabled: boolean; from: string }, before: JobState, today: string): string {
  if (!p.enabled) return "";
  if (!p.from) return "시작일을 정해 주세요.";
  if (p.from !== before.from && (p.from < dayPlus(today, -LEDGER_START_LIMIT) || p.from > dayPlus(today, 31))) return `시작일은 ${LEDGER_START_LIMIT}일 전부터 한 달 뒤까지 고를 수 있습니다.`;
  return "";
}
/** 두 번 눌러도 한 번만 돈다. */
export function once(work: () => Promise<string>) {
  let active: Promise<string> | null = null, error = "";
  return {
    run(): Promise<string> {
      if (!active) { error = ""; active = work().catch((e) => { error = e.message; throw e; }).finally(() => { active = null; }); }
      return active;
    },
    busy: () => !!active, error: () => error, clear: () => { error = ""; },
  };
}
export const safeRoute = (fn: (req: any, res: any) => unknown): RequestHandler => (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  Promise.resolve().then(() => fn(req, res)).catch((e) =>
    e instanceof z.ZodError ? res.status(400).json({ message: e.errors[0].message }) : e instanceof Conflict ? res.status(409).json({ message: e.message }) : next(e));
};
export class Conflict extends Error {}
