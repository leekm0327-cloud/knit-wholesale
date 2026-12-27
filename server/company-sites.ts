import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { siteBranches, type CompanySites, type SiteCheck } from "../shared/company-sites";
import { effectiveOrderYmd, kstYmdFromTs } from "../shared/orderDate";
import { dayPlus } from "../shared/staff-alerts";

const TIMEOUT = 6000, KEEP = 2 * 60000;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** 첫 화면을 한 번 열어 본다. 주소는 코드에 정해 둔 우리 사이트뿐이고, 받은 내용은 읽지 않는다. */
export async function checkSite(url: string, get: Fetch = fetch): Promise<SiteCheck> {
  try {
    const r = await get(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) });
    await r.body?.cancel().catch(() => {});
    return r.status >= 500 ? "down" : r.status >= 400 ? "unsure" : "up";
  } catch { return "down"; }
}

export function recentWholesale(db: Database.Database, today: string) {
  const from = dayPlus(today, -6);
  const rows = db.prepare("SELECT created_at AS createdAt,ecount_date AS ecountDate,total_amount AS amount FROM orders WHERE status<>'cancelled' AND is_store_order<>1 AND is_sample=0")
    .all() as { createdAt: number; ecountDate: string | null; amount: number }[];
  const kept = rows.filter((o) => { const d = effectiveOrderYmd(o); return d >= from && d <= today; });
  return { count: kept.length, amount: kept.reduce((n, o) => n + o.amount, 0) };
}

export function registerCompanySites(app: Express, db: Database.Database, owner: RequestHandler, get: Fetch = fetch, now = () => Date.now()) {
  const own = siteBranches.flatMap((b) => b.sites).filter((s) => s.check);
  let kept: { at: number; checks: Promise<Record<string, SiteCheck>> } | undefined;
  app.get("/api/admin/company-sites", owner, async (_req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    // 여러 번 열어도 우리 사이트를 연달아 두드리지 않는다.
    if (!kept || now() - kept.at > KEEP)
      kept = { at: now(), checks: Promise.all(own.map(async (s) => [s.id, await checkSite(s.url, get)] as const)).then(Object.fromEntries) };
    const today = kstYmdFromTs(now());
    let wholesale: CompanySites["wholesale"] = null;
    try { wholesale = recentWholesale(db, today); } catch (e) { console.error("[company-sites] wholesale", e); }
    const body: CompanySites = { checkedAt: kept.at, today, checks: await kept.checks, wholesale };
    res.json(body);
  });
}
