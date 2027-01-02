import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { generateKeyPairSync, sign } from "node:crypto";
import { z } from "zod";
import { siteBranches, type CompanySites, type SiteCheck, type SiteTotals } from "../shared/company-sites";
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

const whole = z.number().int().nonnegative(), sums = { count: whole, amount: z.number().int() };
const PARTNER_ADMIN = "https://partner.knitcoffee.co.kr/partnership/admin/";
/** 합계를 보내 주는 우리 사이트. 정한 숫자만 받고 나머지는 버린다. 서명에 id를 넣어 다른 사이트에 다시 쓰지 못한다. */
const sources: Record<string, { url: string; shape: z.ZodType<SiteTotals, z.ZodTypeDef, unknown> }> = {
  "group-order": { url: "https://order.knitcoffee.co.kr/api/totals",
    // 체험용 주문은 실제 주문이 아니라 세지 않는다.
    shape: z.object({ demo: z.boolean(), ...sums, wait: whole }).transform((t) => t.demo ? { open: false, count: 0, amount: 0, tasks: [] }
      : { open: true, count: t.count, amount: t.amount, tasks: [{ title: "확인할 주문", count: t.wait, href: "https://order.knitcoffee.co.kr/shop" }] }) },
  partner: { url: "https://partner.knitcoffee.co.kr/api/totals",
    shape: z.object({ open: z.boolean(), ...sums, orders: whole, applications: whole, contacts: whole }).transform((t) => ({ open: t.open, count: t.count, amount: t.amount, tasks: [
      { title: "확인할 발주", count: t.orders, href: PARTNER_ADMIN + "orders/" },
      { title: "가입 신청", count: t.applications, href: PARTNER_ADMIN },
      { title: "협업 문의", count: t.contacts, href: PARTNER_ADMIN + "contacts/" }] })) },
};
/** 다른 사이트의 합계. 서버가 켜질 때 만든 열쇠로 서명하고, 그쪽은 /api/site-key의 공개 열쇠로 확인한다. */
export async function readTotals(id: string, privateKey: Parameters<typeof sign>[2], time: number, get: Fetch = fetch): Promise<SiteTotals | null> {
  try {
    const r = await get(sources[id].url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT),
      headers: { "x-hq-time": String(time), "x-hq-sign": sign(null, Buffer.from(`${id}\n${time}`), privateKey).toString("base64url") } });
    if (!r.ok) throw new Error(String(r.status));
    return sources[id].shape.parse(await r.json());
  } catch (e) { console.error("[company-sites]", id, e instanceof Error ? e.message : e); return null; }
}

/** 처리 전 주문과 지난달 1일 이후 주문. 손님 이름, 연락처, 주소는 받지 않고, 와도 버린다. */
const orderSites = { partner: "https://partner.knitcoffee.co.kr", teknita: "https://teknita.knitcoffee.co.kr", "group-order": "https://order.knitcoffee.co.kr" } as const;
const feedShape = z.object({ open: z.boolean(), orders: z.array(z.object({
  no: z.string().max(60), at: whole, stage: z.enum(["new", "ready", "claim", "sent"]), state: z.string().max(40), lines: z.array(z.object({ name: z.string().max(200), qty: z.number().int() })),
  due: whole.nullable(), amount: z.number().int(), client: z.string().max(100).optional(),
  /** 테니타 상품. net은 부가세와 배송비를 뺀 금액, 정확히 알 수 없으면 null */
  tea: z.array(z.object({ name: z.string().max(200), net: z.number().nullable() })) })).max(5000) });
export type OrderSite = keyof typeof orderSites;
export type SiteOrders = z.infer<typeof feedShape>;
export async function readOrders(id: OrderSite, privateKey: Parameters<typeof sign>[2], time: number, get: Fetch = fetch): Promise<SiteOrders | "missing"> {
  const r = await get(orderSites[id] + "/api/hq-orders", { redirect: "error", signal: AbortSignal.timeout(TIMEOUT),
    headers: { "x-hq-time": String(time), "x-hq-sign": sign(null, Buffer.from(`${id}\n${time}`), privateKey).toString("base64url") } });
  // 아직 주문 읽기를 올리지 않은 사이트다. 0건과 구분한다.
  if (r.status === 404) return "missing";
  if (!r.ok) throw new Error(String(r.status));
  return feedShape.parse(await r.json());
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
  const { publicKey, privateKey } = generateKeyPairSync("ed25519"), jwk = publicKey.export({ format: "jwk" });
  let kept: { at: number; checks: Promise<Record<string, SiteCheck>>; totals: Promise<Record<string, SiteTotals | null>> } | undefined;
  // 공개 열쇠라 누구나 봐도 된다. 다시 켜면 바뀐다.
  app.get("/api/site-key", (_req, res) => { res.setHeader("Cache-Control", "no-store"); res.json(jwk); });
  app.get("/api/admin/company-sites", owner, async (_req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    // 여러 번 열어도 우리 사이트를 연달아 두드리지 않는다.
    if (!kept || now() - kept.at > KEEP)
      kept = { at: now(), checks: Promise.all(own.map(async (s) => [s.id, await checkSite(s.url, get)] as const)).then(Object.fromEntries),
        totals: Promise.all(Object.keys(sources).map(async (id) => [id, await readTotals(id, privateKey, now(), get)] as const)).then(Object.fromEntries) };
    const today = kstYmdFromTs(now());
    let wholesale: CompanySites["wholesale"] = null;
    try { wholesale = recentWholesale(db, today); } catch (e) { console.error("[company-sites] wholesale", e); }
    const body: CompanySites = { checkedAt: kept.at, today, checks: await kept.checks, wholesale, totals: await kept.totals };
    res.json(body);
  });
  return { partnerTotals: () => readTotals("partner", privateKey, now(), get), orders: (id: OrderSite) => readOrders(id, privateKey, now(), get) };
}
