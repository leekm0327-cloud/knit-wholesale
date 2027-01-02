import type { Express, RequestHandler } from "express";
import type { InboxChannel, InboxItem, InboxKind, InboxSource, OnlineInbox } from "../shared/online-inbox";
import { cafe24StatusNames, type Cafe24Connection, type Cafe24OrderPage } from "../shared/cafe24";
import type { SmartstoreConnection, SmartstoreOrder, SmartstoreQuestion } from "../shared/smartstore";
import { dayPlus, kstDay } from "../shared/staff-alerts";
import { coupangConfig, CoupangError, coupangKeyNotice, createCoupangClient, type CoupangClient, type CoupangConfig, type CoupangRow } from "./coupang-client";

export type InboxClients = {
  smartstore: { status(): SmartstoreConnection; list(q: { date: string; page: number }): Promise<{ orders: SmartstoreOrder[]; hasMore: boolean }>; openQuestions(): Promise<SmartstoreQuestion[]> };
  cafe24: { status(): Cafe24Connection; list(q: { start: string; end: string; page: number }): Promise<Cafe24OrderPage> };
};
const KEEP = 5 * 60000, DAYS = 30, LOW_DAYS = 14;
const WING = "https://wing.coupang.com", NAVER = "https://sell.smartstore.naver.com";
const text = (v: unknown) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const rows = (v: unknown) => Array.isArray(v) ? v as CoupangRow[] : [];
/** 쿠팡 시각은 한국 시각이고 시간대 표시가 없다. */
const kst = (v: unknown) => { const t = text(v).replace(" ", "T"); return !t || /(Z|[+-]\d{2}:\d{2})$/.test(t) ? t : (t.length === 10 ? t + "T23:59:59" : t) + "+09:00"; };
const clip = (v: string) => { const t = v.replace(/\s+/g, " ").trim(); return t.length > 300 ? t.slice(0, 300) + "…" : t; };
/** 문의는 들어온 지 하루가 지나면 늦은 일로 본다. */
const answerBy = (at: string) => Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at) + 86400000).toISOString() : undefined;
const qty = (name: string, n: unknown) => `${name || "상품명 확인 필요"} · ${n ?? "—"}개`;

const naverClaims: Record<string, string> = { CANCEL_REQUEST: "취소 요청", CANCELING: "취소 처리 중", ADMIN_CANCELING: "직권 취소 중", RETURN_REQUEST: "반품 요청", EXCHANGE_REQUEST: "교환 요청",
  COLLECTING: "수거 중", COLLECT_DONE: "수거 완료", EXCHANGE_REDELIVERING: "교환 재배송 중", PURCHASE_DECISION_HOLDBACK: "구매 확정 보류" };
export function smartstoreItems(orders: SmartstoreOrder[]): Record<"order" | "claim", InboxItem[]> {
  const out: Record<"order" | "claim", InboxItem[]> = { order: [], claim: [] };
  for (const o of orders) {
    const base = { id: o.id, title: qty(o.name, o.remainingQuantity ?? o.quantity), lines: [{ name: o.name, qty: o.remainingQuantity ?? o.quantity }], note: o.option || undefined, at: o.paidAt, href: "/admin/smartstore-orders" };
    // 철회되거나 일부만 취소된 주문은 남은 수량을 보내야 하므로 보낼 주문으로 센다.
    if (naverClaims[o.claimStatus]) out.claim.push({ ...base, state: naverClaims[o.claimStatus] });
    else if (o.status === "PAYED" && o.remainingQuantity !== 0) out.order.push({ ...base, state: o.placeStatus === "OK" ? "발송 대기" : "발주 확인 전", due: o.shippingDueDate || undefined });
  }
  return out;
}
export function cafe24Items(orders: Cafe24OrderPage["orders"]): Record<"order" | "claim", InboxItem[]> {
  const out: Record<"order" | "claim", InboxItem[]> = { order: [], claim: [] };
  // 카페24로 함께 모인 스마트스토어 주문은 스마트스토어에서 센다.
  for (const o of orders) if (o.place !== "shopn") {
    const add = (kind: "order" | "claim", items: typeof o.items) => items.length && out[kind].push({ id: o.id, state: Array.from(new Set(items.map((i) => cafe24StatusNames[i.status] ?? i.status))).join(", "),
      title: items.map((i) => qty(i.name, i.quantity)).join(", "), lines: items.map((i) => ({ name: i.name, qty: i.quantity })), note: items.map((i) => i.option).filter(Boolean).join(", ") || undefined, at: o.orderedAt, href: "/admin/cafe24-orders" });
    add("order", o.items.filter((i) => ["N10", "N20", "N21", "N22"].includes(i.status)));
    add("claim", o.items.filter((i) => /^(C[0-3]|R[0-3]|E[0-3])/.test(i.status)));
  }
  return out;
}

const asked: Record<string, string> = { RU: "출고 중지 요청", UC: "반품 접수", PR: "쿠팡 확인 요청", RECEIPT: "교환 접수", PROGRESS: "교환 진행 중" };
export const coupangReads: { key: string; kind: InboxKind; read: (c: CoupangClient) => Promise<InboxItem[]> }[] = [
  { key: "coupang-orders", kind: "order", read: async (c) => (await c.orders()).map((o) => {
    const items = rows(o.orderItems), due = items.map((i) => kst(i.estimatedShippingDate)).filter(Boolean).sort()[0];
    return { id: text(o.shipmentBoxId), ref: text(o.orderId), state: o.status === "INSTRUCT" ? "발송 대기" : "발주 확인 전", title: items.map((i) => qty(text(i.vendorItemName), i.shippingCount)).join(", ") || "상품명 확인 필요", lines: items.map((i) => ({ name: text(i.vendorItemName), qty: Number(i.shippingCount) || null })), at: kst(o.paidAt || o.orderedAt), due, href: WING };
  }) },
  { key: "coupang-claims", kind: "claim", read: async (c) => [
    ...(await c.returns()).map((r) => ({ id: text(r.receiptId), ref: text(r.orderId), state: asked[text(r.asked)], title: rows(r.returnItems).map((i) => qty(text(i.vendorItemName), i.cancelCount)).join(", ") || `주문 ${text(r.orderId)}`, lines: rows(r.returnItems).map((i) => ({ name: text(i.vendorItemName), qty: Number(i.cancelCount) || null })),
      note: text(r.cancelReasonCategory2) || text(r.cancelReasonCategory1) || undefined, at: kst(r.createdAt), href: WING })),
    ...(await c.exchanges()).map((r) => ({ id: "e" + text(r.exchangeId), ref: text(r.orderId), state: asked[text(r.asked)], title: `주문 ${text(r.orderId)}`, at: kst(r.createdAt), href: WING }))] },
  { key: "coupang-questions", kind: "question", read: async (c) => [
    ...(await c.questions()).map((q) => ({ id: text(q.inquiryId), state: "상품 문의", title: clip(text(q.content)), at: kst(q.inquiryAt), due: answerBy(kst(q.inquiryAt)), href: WING })),
    ...(await c.callCenter()).map((q) => ({ id: "c" + text(q.inquiryId), state: q.asked === "TRANSFER" ? "고객센터 이관" : "고객센터 문의", title: clip(text(q.content)), note: text(q.itemName) || undefined, at: kst(q.inquiryAt), due: answerBy(kst(q.inquiryAt)), href: WING }))] },
  { key: "coupang-stock", kind: "stock", read: async (c) => {
    const low = (await c.stock()).map((r) => {
      const left = (r.inventoryDetails as CoupangRow | undefined)?.totalOrderableQuantity, sold = Number((r.salesCountMap as CoupangRow | undefined)?.SALES_COUNT_LAST_THIRTY_DAYS) || 0;
      // 수량을 모르는 상품을 품절이나 정상으로 넘기지 않는다.
      if (typeof left !== "number") throw new CoupangError("invalid_response", "쿠팡 재고 수량을 읽지 못했습니다.");
      return { id: text(r.vendorItemId), left, sold };
    }).filter((r) => r.left <= 0 || r.left < r.sold / 30 * LOW_DAYS);
    // 이름을 못 읽어도 재고는 보여 준다.
    const names = low.length ? await c.names(low.map((r) => r.id)).catch(() => null) : null;
    return low.map((r) => ({ id: r.id, state: r.left <= 0 ? "품절" : `${Math.floor(r.left / (r.sold / 30))}일분 남음`, title: names?.get(r.id) || `옵션 ${r.id}`, note: `판매 가능 ${r.left}개 · 최근 30일 ${r.sold}개 판매`, at: "", href: WING }));
  } },
];

export function createOnlineInbox(clients: InboxClients, coupang: { config: CoupangConfig | null; error: string; client: CoupangClient | null }, now = () => Date.now()) {
  type Kept = { items: InboxItem[]; readAt: number; error: string };
  const kept = new Map<string, Kept>();
  // 통합 주문 목록이 금액과 보낸 주문까지 보려고 같은 조회 결과를 함께 쓴다. 메모리에만 있다.
  const raw: { smartstore: SmartstoreOrder[]; cafe24: Cafe24OrderPage["orders"] } = { smartstore: [], cafe24: [] };
  const meta: { key: string; channel: InboxChannel; kind: InboxKind }[] = [
    ...(["smartstore", "cafe24"] as const).flatMap((channel) => (["order", "claim"] as const).map((kind) => ({ key: `${channel}-${kind}`, channel, kind }))),
    { key: "smartstore-question", channel: "smartstore", kind: "question" },
    ...coupangReads.map(({ key, kind }) => ({ key, channel: "coupang" as const, kind })),
  ];
  const offReason = (channel: InboxChannel) => {
    if (channel === "coupang") return coupang.client ? "" : coupang.error || "쿠팡 API 키를 서버에 넣으면 읽습니다.";
    const s = clients[channel].status();
    return channel === "cafe24" ? s.state === "connected" ? "" : s.message : s.state === "not_configured" ? s.message : "";
  };
  // 한 곳이 실패해도 나머지는 보여 준다. 실패한 곳은 마지막으로 읽은 내용을 남기고 실패를 적는다.
  async function read(keys: string[], fn: () => Promise<InboxItem[][]>) {
    try {
      const found = await fn();
      keys.forEach((key, i) => kept.set(key, { items: Array.from(new Map(found[i].map((x) => [x.id, x])).values()), readAt: now(), error: "" }));
    } catch (e) {
      const known = e instanceof Error && "code" in e;
      if (!known) console.error("[online-inbox]", keys.join(), e instanceof Error ? e.name : "error");
      for (const key of keys) kept.set(key, { items: [], readAt: 0, ...kept.get(key), error: known ? (e as Error).message : "판매처 응답을 읽지 못했습니다." });
    }
  }
  async function readSmartstore() {
    if (offReason("smartstore")) return;
    await read(["smartstore-question"], async () => [(await clients.smartstore.openQuestions()).map((q) => ({ id: q.id, state: q.type, title: clip(q.text) || "내용 확인 필요", note: q.product || undefined, at: q.at, due: answerBy(q.at), href: NAVER }))]);
    await read(["smartstore-order", "smartstore-claim"], async () => {
      const orders: SmartstoreOrder[] = [], today = kstDay(now());
      for (let n = 0; n < DAYS; n++) for (let page = 1; ; page++) {
        const part = await clients.smartstore.list({ date: dayPlus(today, -n), page });
        orders.push(...part.orders);
        if (!part.hasMore) break;
      }
      raw.smartstore = orders; const s = smartstoreItems(orders); return [s.order, s.claim];
    });
  }
  async function readCafe24() {
    if (offReason("cafe24")) return;
    await read(["cafe24-order", "cafe24-claim"], async () => {
      const orders: Cafe24OrderPage["orders"] = [], today = kstDay(now());
      for (let page = 1; ; page++) {
        const part = await clients.cafe24.list({ start: dayPlus(today, 1 - DAYS), end: today, page });
        orders.push(...part.orders);
        if (!part.hasMore) break;
      }
      raw.cafe24 = orders; const s = cafe24Items(orders); return [s.order, s.claim];
    });
  }
  async function readCoupang() {
    if (coupang.client) for (const r of coupangReads) await read([r.key], async () => [await r.read(coupang.client!)]);
  }
  let running: Promise<unknown> | null = null, startedAt = 0;
  return {
    raw,
    refresh(force = false) {
      if (!running && (force || now() - startedAt > KEEP)) {
        startedAt = now();
        running = Promise.all([readSmartstore(), readCafe24(), readCoupang()]).finally(() => { running = null; });
      }
      return running;
    },
    view(): OnlineInbox {
      return { running: !!running, now: now(), notice: coupang.config ? coupangKeyNotice(coupang.config, kstDay(now())) : "",
        sources: meta.map((m): InboxSource => {
          const off = offReason(m.channel), k = kept.get(m.key);
          if (off) return { ...m, state: "off", message: off, readAt: 0, items: [] };
          return { ...m, state: !k ? "wait" : k.error ? "error" : "ok", message: k?.error ?? "", readAt: k?.readAt ?? 0, items: k?.items ?? [] };
        }) };
    },
  };
}

/** 조회만 한다. 읽은 내용은 서버 메모리에만 두고 DB에 적지 않는다. 처리는 각 주문 화면과 판매처에서 한다. */
export function registerOnlineInbox(app: Express, admin: RequestHandler, clients: InboxClients) {
  let config: CoupangConfig | null = null, error = "";
  try { config = coupangConfig(); } catch (e) { error = (e as Error).message; }
  const coupang = config && createCoupangClient(config), inbox = createOnlineInbox(clients, { config, error, client: coupang });
  app.get("/api/admin/online-inbox", admin, (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    void inbox.refresh(req.query.refresh === "1");
    res.json(inbox.view());
  });
  return { ...inbox, coupang };
}
