import type { Express, Request, RequestHandler, Response } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { BONUS_FROM, HUB_CHANNELS, HUB_STAGES, hubChannels, type HubAsk, type HubChannel, type HubFile, type HubMonth, type HubOrder, type HubPerson, type HubSale, type HubSource, type HubStage, type HubTea, type OrderHub } from "../shared/order-hub";
import { cafe24StatusNames } from "../shared/cafe24";
import { smartstoreStatusNames } from "../shared/smartstore";
import { paidCafe24, paidSmartstore } from "../shared/sales-channels";
import { effectiveOrderYm, kstYmdFromTs } from "../shared/orderDate";
import { isDirectShip } from "../shared/direct-ship";
import { dayPlus } from "../shared/staff-alerts";
import type { createOnlineInbox } from "./online-inbox";
import type { OrderSite, SiteOrders } from "./company-sites";
import { createCoupangSales, type CoupangSale } from "./coupang-sales";
import { withCustomerShipping } from "./customer-shipping";
import { labelFile, type LabelClients } from "./order-labels";
import { fromAdmin } from "./sites";
import { workbook } from "./xlsx";

type DB = Database.Database;
type Inbox = Pick<ReturnType<typeof createOnlineInbox>, "raw" | "refresh" | "view">;
type TeaLine = { channel: HubChannel; month: string; name: string; net: number | null };
/** 2026년 12월 금액을 쿠팡 윙과 맞춰 봤다(2027-01-02). 다시 어긋나면 false로 두어 합계와 성과금에서 뺀다. */
export const coupangChecked = { on: true };
const KEEP = 2 * 60000, SALES_KEEP = 30 * 60000, VAT = 1.1, sites: OrderSite[] = ["partner", "teknita", "group-order"];
const siteHref: Record<OrderSite, string> = { partner: "https://partner.knitcoffee.co.kr/partnership/admin/orders/", teknita: "https://teknita.knitcoffee.co.kr/admin/", "group-order": "https://order.knitcoffee.co.kr/shop" };
const DIRECT = "직접 발송 대기";
const teaName = /테니타|teknita/i;
const time = (v: string | undefined) => { const t = Date.parse(v ?? ""); return Number.isFinite(t) ? t : null; };
const monthOf = (at: number) => kstYmdFromTs(at).slice(0, 7);
const won = (v: string | null) => v === null || v === "" ? null : Math.round(Number(v));

type Row = { id: number; orderNo: string; customerSnapshot: string; items: string; discountAmount: number; totalAmount: number; status: string; desiredDate: string | null;
  ecountDate: string | null; isStoreOrder: number; isSample: number; createdAt: number; assigned: number };
/** 도매사이트 주문. 보낸 것으로 볼지는 지금 출고 화면과 같은 기록으로 판단한다. */
export function wholesaleOrders(db: DB, months: string[]) {
  const since = Date.parse(months[months.length - 1] + "-01T00:00:00+09:00");
  // shortcut: 지난달 1일보다 먼저 들어온 미출고 주문은 로스터리 출고 화면에서 본다.
  const rows = db.prepare(`SELECT o.id,o.order_no AS orderNo,o.customer_snapshot AS customerSnapshot,o.items,o.discount_amount AS discountAmount,o.total_amount AS totalAmount,o.status,
    o.desired_date AS desiredDate,o.ecount_date AS ecountDate,o.is_store_order AS isStoreOrder,o.is_sample AS isSample,o.created_at AS createdAt,
    EXISTS(SELECT 1 FROM roastery_assignments a WHERE a.order_id=o.id) AS assigned
    FROM orders o WHERE o.status<>'cancelled' AND (o.status='pending' OR o.created_at>=? OR o.ecount_date>=?) ORDER BY o.id`).all(since, months[months.length - 1] + "-01") as Row[];
  const orders: HubOrder[] = [], tea: TeaLine[] = [], sales = new Map(months.map((m) => [m, { total: 0, count: 0 }]));
  let broken = 0;
  // 기록이 깨진 주문 하나 때문에 모든 판매처가 안 보이면 안 된다. 몇 건인지는 화면에 알린다.
  for (const o of rows) try {
    const items = JSON.parse(o.items) as { name: string; category?: string; qty: number; amount: number }[], month = effectiveOrderYm(o);
    const ship = o.status === "done" && (o.assigned || items.some(isDirectShip)) ? withCustomerShipping(db, { id: o.id, trackingNo: "" }).shipping?.state : "";
    const [stage, state]: [HubStage, string] = o.status === "pending" ? ["new", "확인 전"]
      // 잎차는 니트커피가 직접 보낸다. 송장을 적기 전에는 보낼 주문으로 둔다.
      : !o.assigned ? items.some(isDirectShip) && !o.isSample && !o.isStoreOrder && !ship ? ["ready", DIRECT] : ["sent", "처리 완료"]
      : ship === "partial_dispatch" ? ["ready", "일부 출고"]
      : ship === "review_required" || ship === "dispatch_review_required" ? ["ready", "출고 확인 필요"]
      : ship ? ["sent", "출고 완료"] : ["ready", "출고 대기"];
    const extra = [o.isSample && "샘플", o.isStoreOrder && "매장"].filter(Boolean).join(", ");
    orders.push({ id: "wholesale:" + o.id, no: o.orderNo, channel: "wholesale", stage, state, lines: items.map((i) => ({ name: i.name + (extra ? ` (${extra})` : ""), qty: i.qty })),
      at: o.createdAt, due: /^\d{4}-\d{2}-\d{2}$/.test(o.desiredDate ?? "") ? Date.parse(o.desiredDate + "T23:59:59+09:00") : null,
      client: String(JSON.parse(o.customerSnapshot).businessName ?? "") || undefined, href: "/admin/orders/" + o.id, amount: o.totalAmount });
    const sum = sales.get(month);
    if (!sum || o.isStoreOrder || o.isSample) continue;
    sum.total += o.totalAmount; sum.count++;
    // 정액 할인은 품목 금액의 비율로 나눠 뺀다.
    const goods = items.reduce((n, i) => n + i.amount, 0), rate = goods > 0 ? 1 - (o.discountAmount || 0) / goods : 1;
    for (const i of items) if (isDirectShip(i)) tea.push({ channel: "wholesale", month, name: i.name, net: i.amount * rate });
  } catch (e) { broken++; console.error("[order-hub] order", o.id, e instanceof Error ? e.name : "error"); }
  return { orders, tea, sales, broken };
}

/** 공식몰, 스마트스토어, 쿠팡. 온라인 처리함이 읽어 둔 내용을 그대로 쓴다. */
function onlineOrders(inbox: Inbox, sold: CoupangSale[]) {
  const view = inbox.view(), orders: HubOrder[] = [], asks: HubAsk[] = [], tea: TeaLine[] = [];
  const amounts = new Map<string, number | null>([...inbox.raw.smartstore.map((o) => ["smartstore:" + o.id, o.remainingAmount ?? o.amount] as const), ...inbox.raw.cafe24.map((o) => ["cafe24:" + o.id, won(o.currentAmount)] as const), ...sold.map((o) => ["coupang:" + o.id, o.amount] as const)]);
  const seen = new Set<string>(), claimed = new Set<string>();
  const add = (o: Omit<HubOrder, "amount">) => { if (!seen.has(o.id)) { seen.add(o.id); orders.push({ ...o, amount: amounts.get(o.id) ?? null }); } };
  const fresh = ["발주 확인 전", cafe24StatusNames.N10];
  // 한 주문에 보낼 것과 취소 요청이 함께 있으면 먼저 봐야 할 취소로 한 번만 센다.
  for (const kind of ["claim", "order", "question"] as const) for (const s of view.sources) if (s.kind === kind) for (const i of s.items) {
    const base = { id: `${s.channel}:${i.id}`, channel: s.channel, state: i.state, at: time(i.at) ?? 0, due: time(i.due), href: i.href };
    if (kind === "question") asks.push({ ...base, title: i.title });
    else if (i.ref && kind === "order" && claimed.has(i.ref)) continue;
    else { if (i.ref) claimed.add(i.ref); add({ ...base, lines: i.lines ?? [{ name: i.title, qty: null }], no: i.id, stage: kind === "claim" ? "claim" : fresh.some((f) => i.state.includes(f)) ? "new" : "ready" }); }
  }
  for (const o of inbox.raw.smartstore) if (["DELIVERING", "DELIVERED", "PURCHASE_DECIDED"].includes(o.status))
    add({ id: "smartstore:" + o.id, no: o.id, channel: "smartstore", stage: "sent", state: smartstoreStatusNames[o.status], lines: [{ name: o.name, qty: o.quantity }], at: time(o.paidAt) ?? 0, due: null, href: "/admin/smartstore-orders" });
  for (const o of inbox.raw.cafe24) { const sent = o.place === "shopn" ? [] : o.items.filter((i) => ["N30", "N40", "N50"].includes(i.status)); if (sent.length)
    add({ id: "cafe24:" + o.id, no: o.id, channel: "cafe24", stage: "sent", state: cafe24StatusNames[sent[0].status], lines: sent.map((i) => ({ name: i.name, qty: i.quantity })), at: time(o.orderedAt) ?? 0, due: null, href: "/admin/cafe24-orders" }); }
  for (const o of sold) {
    if (!["발주 확인 전", "발송 대기"].includes(o.state)) add({ id: "coupang:" + o.id, no: o.no, channel: "coupang", stage: "sent", state: o.state, lines: o.lines.map(({ name, qty }) => ({ name, qty })), at: o.at, due: null, href: "https://wing.coupang.com" });
    for (const l of o.lines) if (l.tea) tea.push({ channel: "coupang", month: monthOf(o.at), name: l.name, net: coupangChecked.on ? l.amount / VAT : null });
  }
  for (const o of paidSmartstore(inbox.raw.smartstore)) { const at = time(o.paidAt), amount = o.remainingAmount ?? o.amount;
    if (at && teaName.test(o.name)) tea.push({ channel: "smartstore", month: monthOf(at), name: o.name, net: amount === null ? null : amount / VAT }); }
  // 공식몰은 주문 한 건의 금액만 준다. 상품마다 나눌 수 없어 금액을 비워 둔다.
  for (const o of paidCafe24(inbox.raw.cafe24)) { const at = time(o.paidAt);
    if (at) for (const i of o.items) if (teaName.test(i.name)) tea.push({ channel: "cafe24", month: monthOf(at), name: i.name, net: null }); }
  const sources = (["cafe24", "smartstore", "coupang"] as const).map((channel): HubSource => {
    const own = view.sources.filter((s) => s.channel === channel), main = own.filter((s) => s.kind === "order" || s.kind === "claim"), pick = main.find((s) => s.state === "error") ?? main.find((s) => s.state !== "ok") ?? main[0];
    // 문의나 재고만 못 읽었으면 주문은 그대로 믿을 수 있다.
    const side = pick.state === "ok" && own.find((s) => s.state === "error");
    return { channel, state: pick.state, message: side ? `${side.kind === "question" ? "문의" : "재고"}를 읽지 못했습니다. ${side.message}` : pick.message, readAt: Math.min(...main.map((s) => s.readAt)) };
  });
  return { orders, asks, tea, sources, running: view.running };
}

function groupTea(lines: TeaLine[], month: string): HubTea[] {
  const out = new Map<string, HubTea>();
  if (month >= BONUS_FROM) for (const l of lines) if (l.month === month) {
    const key = `${l.channel}\n${l.name}`, t = out.get(key) ?? { channel: l.channel, name: l.name, count: 0, net: 0, unknown: 0 };
    t.count++; if (l.net === null) t.unknown++; else t.net += l.net;
    out.set(key, t);
  }
  return Array.from(out.values()).sort((a, b) => hubChannels.indexOf(a.channel) - hubChannels.indexOf(b.channel) || b.net - a.net);
}

export function createOrderHub(db: DB, inbox: Inbox, readSite: (id: OrderSite) => Promise<SiteOrders | "missing">, coupang: Parameters<typeof createCoupangSales>[0], now = () => Date.now()) {
  const thisMonths = () => { const month = kstYmdFromTs(now()).slice(0, 7); return [month, dayPlus(month + "-01", -1).slice(0, 7)]; };
  const sold = createCoupangSales(coupang, now, thisMonths);
  const feeds = new Map<OrderSite, { data: SiteOrders | "missing" | null; readAt: number; error: boolean }>();
  let running: Promise<unknown> | null = null, startedAt = 0, soldAt = 0;
  const refreshSites = (force: boolean) => {
    if (running || (!force && now() - startedAt <= KEEP)) return running;
    const sales = force || now() - soldAt > SALES_KEEP;
    startedAt = now(); if (sales) soldAt = startedAt;
    return running = Promise.all([sales && sold.refresh(), ...sites.map(async (id) => {
      try { feeds.set(id, { data: await readSite(id), readAt: now(), error: false }); }
      catch (e) { console.error("[order-hub]", id, e instanceof Error ? e.name : "error"); feeds.set(id, { data: null, readAt: 0, ...feeds.get(id), error: true }); }
    })]).finally(() => { running = null; });
  };
  return {
    refresh: (force = false) => Promise.all([inbox.refresh(force), refreshSites(force)]),
    view(owner: boolean): OrderHub {
      const today = kstYmdFromTs(now()), months = thisMonths(), [month] = months, rocket = sold.view();
      const wholesale = wholesaleOrders(db, months), online = onlineOrders(inbox, rocket.sales ?? []);
      const orders = [...wholesale.orders, ...online.orders], tea = [...wholesale.tea, ...online.tea];
      const sources: HubSource[] = [{ channel: "wholesale", state: wholesale.broken ? "error" : "ok", message: wholesale.broken ? `기록을 읽지 못한 주문 ${wholesale.broken}건이 빠졌습니다.` : "", readAt: now() }, ...online.sources];
      for (const id of sites) {
        const f = feeds.get(id), data = f?.data;
        sources.push({ channel: id, readAt: f?.readAt ?? 0, ...(!f ? { state: "wait" as const, message: "" } : f.error ? { state: "error" as const, message: "사이트에서 주문을 읽지 못했습니다." }
          : data === "missing" ? { state: "off" as const, message: "이 사이트에 주문 읽기를 올린 뒤 보입니다." } : { state: "ok" as const, message: (data as SiteOrders).open ? "" : "아직 주문을 받지 않습니다." }) });
        if (!data || data === "missing") continue;
        for (const o of data.orders) {
          orders.push({ id: `${id}:${o.no}`, no: o.no, channel: id, stage: o.stage, state: o.state, lines: o.lines, at: o.at, due: o.due, client: o.client, href: siteHref[id], amount: o.amount });
          for (const t of o.tea) tea.push({ channel: id, month: monthOf(o.at), ...t });
        }
      }
      const days = db.prepare("SELECT COALESCE(SUM(amount),0) AS total,COALESCE(SUM(orders),0) AS count,COUNT(*) AS days FROM online_sales_days WHERE channel=? AND substr(date,1,7)=?");
      const sale = (channel: HubChannel, m: string): HubSale => {
        if (channel === "wholesale") return { channel, ...wholesale.sales.get(m)!, note: "" };
        if (channel === "coupang") {
          if (!rocket.sales) return { channel, total: null, count: 0, note: rocket.error || "읽는 중입니다." };
          const own = rocket.sales.filter((o) => monthOf(o.at) === m);
          const total = own.reduce((n, o) => n + o.amount, 0);
          if (!coupangChecked.on) return { channel, total: null, count: own.length, note: `쿠팡 윙과 맞춰 보는 중이라 합계에서 뺐습니다. 지금 읽은 값은 ${own.length}건, ${total.toLocaleString("ko-KR")}원입니다.` };
          return { channel, total, count: own.length, note: rocket.error ? `${rocket.error} ${stamp(rocket.readAt)}에 읽은 금액입니다.` : "로켓그로스 포함" };
        }
        if (channel === "cafe24" || channel === "smartstore") {
          const r = days.get(channel, m) as { total: number; count: number; days: number }, past = m === month ? Number(today.slice(8)) - 1 : new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
          return !r.days ? { channel, total: null, count: 0, note: past ? "이 달 매출을 아직 읽지 않았습니다." : "어제까지의 매출을 내일부터 보여 줍니다." }
            : { channel, total: r.total, count: r.count, note: r.days < past ? `어제까지 ${past}일 중 ${r.days}일만 읽었습니다.` : "어제까지" };
        }
        const data = feeds.get(channel)?.data, source = sources.find((s) => s.channel === channel)!;
        if (!data || data === "missing") return { channel, total: null, count: 0, note: source.message || "읽는 중입니다." };
        const kept = data.orders.filter((o) => monthOf(o.at) === m);
        return { channel, total: kept.reduce((n, o) => n + o.amount, 0), count: kept.length, note: source.message };
      };
      return { now: now(), running: !!running || online.running, sources: hubChannels.map((c) => sources.find((s) => s.channel === c)!), asks: online.asks,
        // 거래처별 단가는 대표만 본다. 도매 주문 한 건의 금액을 수량으로 나누면 단가가 나오므로 매니저에게는 보내지 않는다.
        orders: orders.map((o) => owner || (o.channel !== "wholesale" && o.channel !== "partner") ? o : { ...o, amount: null }),
        months: months.map((m): HubMonth => ({ month: m, sales: hubChannels.map((c) => sale(c, m)), tea: groupTea(owner ? tea : tea.map((t) => t.channel === "wholesale" || t.channel === "partner" ? { ...t, name: "테니타 납품 전체" } : t), m) })) };
    },
  };
}

const stamp = (at: number | null) => at ? new Date(at + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "";
/** 일곱 곳의 주문을 한 파일로. 받는 분 정보와 금액은 넣지 않는다. */
export function allOrdersFile(view: OrderHub): HubFile {
  const left = view.sources.filter((s) => s.state !== "ok").map((s) => `${HUB_CHANNELS[s.channel].name}: ${s.state === "error" && s.readAt ? `지금은 읽지 못해 ${stamp(s.readAt)}에 읽은 주문을 담았습니다.` : s.message || "아직 읽는 중이라 빠졌습니다."}`);
  const rows = [...view.orders].sort((a, b) => b.at - a.at).flatMap((o) => o.lines.map((l) =>
    [HUB_CHANNELS[o.channel].name, HUB_CHANNELS[o.channel].kind, o.no, stamp(o.at), o.client ?? "", l.name, l.qty ?? "", HUB_STAGES[o.stage], o.state, stamp(o.due)]));
  return { name: `전체주문_${kstYmdFromTs(view.now)}.xlsx`, count: view.orders.length, left, data: workbook([
    { name: "모든 주문", rows: [["판매처", "구분", "주문번호", "주문 시각", "거래처", "상품", "수량", "단계", "상태", "발송 기한"], ...rows] },
    { name: "확인할 것", rows: [["내용"], ...left.map((t) => [t]), ["공식몰과 스마트스토어는 최근 30일 주문입니다."], ["쿠팡은 지난달 1일 이후 주문입니다."], ["도매사이트는 지난달 1일 이후 주문과 확인 전 주문입니다."]] },
  ]).toString("base64") };
}

/**
 * 누를 때만 읽고 메모리에서 파일을 만든다. 받는 분 정보는 DB와 기록에 남기지 않는다.
 * 처리는 하지 않는다. 처리는 지금 화면과 판매처에서 한다. 매니저도 모든 판매처의 매출을 본다(2027-01-02 대표 결정).
 */
export function registerOrderHub(app: Express, db: DB, auth: { admin: RequestHandler; owner: RequestHandler }, inbox: Inbox, labels: LabelClients & { coupang: Parameters<typeof createCoupangSales>[0] }, readSite: (id: OrderSite) => Promise<SiteOrders | "missing">,
  log: (req: Request, action: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS order_file_people(user_id INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS order_file_sent(key TEXT PRIMARY KEY,at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS order_hub_rate(id INTEGER PRIMARY KEY CHECK(id=1),rate REAL NOT NULL)");
  const hub = createOrderHub(db, inbox, readSite, labels.coupang, now), base = "/api/admin/order-hub";
  const safe = (fn: (req: Request, res: Response) => unknown): RequestHandler => (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    Promise.resolve().then(() => fn(req, res)).catch((e) => e instanceof z.ZodError ? res.status(400).json({ message: "입력한 내용을 확인해 주세요." }) : next(e));
  };
  const isOwner = (req: Request) => req.session.adminRole === "owner";
  const allowed = (req: Request) => isOwner(req) || !!db.prepare("SELECT 1 FROM order_file_people WHERE user_id=?").get(req.session.userId);
  const here: RequestHandler = (req, res, next) => fromAdmin(req, process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).origin : `${req.protocol}://${req.get("Host")}`) ? next() : void res.status(403).json({ message: "관리자 화면에서 눌러 주세요." });
  const people = () => (db.prepare("SELECT c.id,c.manager_name AS name,p.user_id IS NOT NULL AS allowed FROM customers c LEFT JOIN order_file_people p ON p.user_id=c.id WHERE c.role='admin' AND c.admin_role<>'owner' ORDER BY c.id").all() as any[])
    .map((p): HubPerson => ({ ...p, allowed: !!p.allowed }));

  app.get(base, auth.admin, safe((req, res) => {
    void hub.refresh(req.query.refresh === "1").catch(() => {});
    res.json({ ...hub.view(isOwner(req)), labels: allowed(req), owner: isOwner(req), rate: (db.prepare("SELECT rate FROM order_hub_rate").get() as { rate: number } | undefined)?.rate ?? null });
  }));
  app.post(base + "/file", auth.admin, here, safe(async (req, res) => {
    const file = allOrdersFile(hub.view(false));
    await log(req, "order_file.all", `전체 주문 엑셀 ${file.count}건 내려받음`);
    res.json(file);
  }));
  app.post(base + "/labels", auth.admin, here, safe(async (req, res) => {
    if (!allowed(req)) return res.status(403).json({ message: "대표가 허락한 사람만 받을 수 있습니다." });
    const file = await labelFile(db, hub.view(true), labels);
    await log(req, "order_file.labels", `CJ 접수 파일 ${file.count}건 내려받음(받는 분 정보 포함)`);
    res.json(file);
  }));
  // 계약 내용이라 비율을 공개 저장소에 적지 않는다. 대표가 화면에서 넣는다.
  app.put(base + "/rate", auth.owner, here, safe(async (req, res) => {
    const { rate } = z.object({ rate: z.number().positive().max(100) }).parse(req.body);
    db.prepare("INSERT OR REPLACE INTO order_hub_rate VALUES(1,?)").run(rate);
    await log(req, "order_file.rate", "테니타 성과금 비율 바꿈");
    res.json({ rate });
  }));
  app.get(base + "/people", auth.owner, safe((_req, res) => res.json(people())));
  app.put(base + "/people", auth.owner, here, safe(async (req, res) => {
    const { id, allowed } = z.object({ id: z.number().int(), allowed: z.boolean() }).parse(req.body), who = people().find((p) => p.id === id);
    if (!who) return res.status(404).json({ message: "매니저를 찾을 수 없습니다." });
    db.prepare(allowed ? "INSERT OR IGNORE INTO order_file_people VALUES(?)" : "DELETE FROM order_file_people WHERE user_id=?").run(id);
    await log(req, "order_file.people", `${who.name} CJ 접수 파일 ${allowed ? "허락" : "막음"}`);
    res.json(people());
  }));
}
