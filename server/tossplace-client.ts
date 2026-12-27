// 토스포스(토스플레이스 Open API)에서 매장 주문을 읽는다. 조회만 한다.
// 명세: https://docs.tossplace.com/reference/open-api/order/order-methods.html
import { kstYmdFromTs } from "../shared/orderDate";

export type TossOrder = Record<string, any>;
export type TossClient = { configured(): boolean; orders(fromYmd: string): Promise<TossOrder[]> };
const ORIGIN = "https://open-api.tossplace.com/api-public/openapi/v1/merchants/";

export function createTossClient(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): TossClient {
  const config = () => ({ access: env.TOSSPLACE_ACCESS_KEY?.trim() ?? "", secret: env.TOSSPLACE_SECRET_KEY?.trim() ?? "", merchant: env.TOSSPLACE_MERCHANT_ID?.trim() ?? "" });
  const configured = () => { const c = config(); return !!(c.access && c.secret && /^\d{1,18}$/.test(c.merchant)); };
  async function read(path: string): Promise<any> {
    const c = config();
    for (let attempt = 0; ; attempt++) {
      let r: Response;
      try {
        r = await fetcher(ORIGIN + c.merchant + path, { headers: { "x-access-key": c.access, "x-secret-key": c.secret, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(20000) });
      } catch { throw new Error("토스포스에 연결하지 못했습니다. 잠시 뒤 다시 확인해 주세요."); }
      if (r.status === 429 && attempt < 3) { await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1))); continue; }
      if (r.status === 401) throw new Error("토스포스 인증 키를 확인해 주세요. (HTTP 401)");
      if (r.status === 403) throw new Error("토스포스 앱에 이 매장의 주문·결제 조회 권한이 있는지 확인해 주세요. (HTTP 403)");
      if (r.status === 404) throw new Error("토스포스 매장 ID를 확인해 주세요. 매장고유번호와는 다른 값입니다. (HTTP 404)");
      if (!r.ok) throw new Error(`토스포스 조회에 실패했습니다. (HTTP ${r.status})`);
      const body = await r.json().catch(() => null);
      if (body?.resultType !== "SUCCESS" || !body.success) throw new Error("토스포스 응답을 확인하지 못했습니다.");
      return body.success;
    }
  }
  return {
    configured,
    /** 결제 내역이 그날 이후에 바뀐 주문을 모두 읽는다. 그날 이후에 받은 주문은 빠짐없이 들어 있다. */
    async orders(fromYmd) {
      if (!configured()) throw new Error("토스포스 연결 정보가 없습니다.");
      const from = new Date(`${fromYmd}T00:00:00+09:00`).toISOString();
      const found = new Map<string, TossOrder>();
      let cursor = "";
      for (let page = 0; ; page++) {
        if (page >= 300) throw new Error("토스포스 주문이 많아 다 읽지 못했습니다.");
        const q = new URLSearchParams({ from, size: "500", sortOrder: "ASC" });
        if (cursor) q.set("cursor", cursor);
        const part = await read(`/order/orders/by-cursor?${q}`);
        if (!Array.isArray(part.items)) throw new Error("토스포스 응답을 확인하지 못했습니다.");
        for (const o of part.items) found.set(String(o.id), o);
        if (!part.cursor) break;
        if (part.cursor === cursor) throw new Error("토스포스 주문을 끝까지 읽지 못했습니다.");
        cursor = part.cursor;
      }
      return Array.from(found.values());
    },
  };
}

export type StoreDaySum = {
  amount: number; orders: number;
  products: { category: string; product: string; qty: number; amount: number }[];
  hourly: { hour: number; category: string; qty: number; amount: number }[];
};
// 엑셀 올리기(AdminPosSales)와 같은 제외 규칙. 자리 번호나 포장 표시는 상품이 아니다.
const NOISE_CATEGORY = new Set(["Number", "Seat"]);
const NOISE_NAME = new Set(["매장", "포장", "홀", "테이크아웃"]);
const int = (v: unknown) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error("토스포스 금액을 읽지 못했습니다."); return n; };
const optionPrice = (list: any[]): number => (list ?? []).reduce((n, o) => n + int(o.priceValue ?? 0) * int(o.quantity ?? 1) + optionPrice(o.nestedOptionChoices), 0);
/** 시간대 표시가 없는 시각은 추측하지 않는다. 아홉 시간이 어긋나면 날짜가 바뀐다. */
function orderedAt(o: TossOrder): number {
  const raw = String(o.openedAt ?? o.createdAt ?? "");
  const at = /(Z|[+-]\d{2}:?\d{2})$/.test(raw) ? Date.parse(raw) : NaN;
  if (!Number.isFinite(at)) throw new Error("토스포스 주문 시각을 읽지 못했습니다.");
  return at;
}

/** 취소한 주문까지 포함해 주문이 하나라도 온 날 */
export const tossOrderDays = (orders: TossOrder[]) => new Set(orders.map((o) => kstYmdFromTs(orderedAt(o))));

/** 주문을 날짜별로 더한다. 주문한 날 기준이고, 취소한 주문은 뺀다. 할인은 상품 금액 비율로 나눈다. */
export function sumTossOrders(orders: TossOrder[]): Map<string, StoreDaySum> {
  const days = new Map<string, StoreDaySum & { p: Map<string, any>; h: Map<string, any> }>();
  for (const o of orders) {
    if (o.orderState !== "COMPLETED") continue;
    const price = o.chargePrice ?? {};
    let net = int(price.totalAmount) - int(price.tipAmount ?? 0) - int(price.serviceChargeAmount ?? 0);
    const payments: any[] = o.payments ?? [];
    if (net > 0 && payments.length > 0 && payments.every((p) => p.state === "CANCELLED")) continue;
    // 나눠 낸 결제 가운데 일부만 취소됐으면 남은 결제만큼만 판 것으로 본다.
    if (payments.some((p) => p.state === "CANCELLED")) {
      const paid = payments.reduce((n, p) => n + (p.state === "CANCELLED" ? 0 : int(p.amount ?? NaN)), 0);
      if (paid < int(price.totalAmount)) net = Math.max(0, net - (int(price.totalAmount) - paid));
    }
    const at = orderedAt(o), date = kstYmdFromTs(at), hour = new Date(at + 9 * 3600000).getUTCHours();
    const day = days.get(date) ?? { amount: 0, orders: 0, products: [], hourly: [], p: new Map(), h: new Map() };
    days.set(date, day);
    const lines = (o.lineItems ?? []).map((l: any) => {
      const quantity = int(l.quantity ?? 1), unit = l.itemPrice?.priceType === "UNIT";
      const gross = int(l.itemPrice?.priceValue ?? 0) * quantity / (int(l.itemPrice?.priceUnit ?? 1) || 1) + optionPrice(l.optionChoices) * (unit ? 1 : quantity);
      const off = (l.appliedDiscounts ?? []).reduce((n: number, d: any) => n + Math.abs(int(d.amount ?? 0)), 0);
      return { category: String(l.item?.category?.title ?? "").trim(), product: String(l.item?.title ?? "").trim(), qty: unit ? 1 : Math.round(quantity), weight: Math.max(0, gross - off) };
    });
    const whole = lines.reduce((n: number, l: any) => n + l.weight, 0);
    // 나눈 금액의 합이 주문 금액과 꼭 맞도록 남는 1원은 큰 상품부터 준다.
    const share = lines.map((l: any, i: number) => ({ i, exact: whole ? net * l.weight / whole : i === 0 ? net : 0 }));
    const cut: number[] = share.map((s: any) => Math.floor(s.exact));
    let left = net - cut.reduce((n, v) => n + v, 0);
    for (const s of [...share].sort((a: any, b: any) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)))) { if (left <= 0) break; cut[s.i]++; left--; }
    let sold = false;
    lines.forEach((l: any, i: number) => {
      if (!l.product || NOISE_CATEGORY.has(l.category) || NOISE_NAME.has(l.product)) return;
      sold = true; day.amount += cut[i];
      const add = (m: Map<string, any>, key: string, base: object) => { const v = m.get(key) ?? { ...base, qty: 0, amount: 0 }; v.qty += l.qty; v.amount += cut[i]; m.set(key, v); };
      add(day.p, JSON.stringify([l.category, l.product]), { category: l.category, product: l.product });
      add(day.h, JSON.stringify([hour, l.category]), { hour, category: l.category });
    });
    // 이름 없는 주문도 받은 돈은 매출이다. 빠뜨리지 않고 따로 보이게 한다.
    if (!sold && net > 0) {
      const key = JSON.stringify(["", "상품명 없음"]), p = day.p.get(key) ?? { category: "", product: "상품명 없음", qty: 0, amount: 0 }, h = day.h.get(JSON.stringify([hour, ""])) ?? { hour, category: "", qty: 0, amount: 0 };
      sold = true; day.amount += net; p.qty++; p.amount += net; h.qty++; h.amount += net; day.p.set(key, p); day.h.set(JSON.stringify([hour, ""]), h);
    }
    if (sold) day.orders++;
  }
  return new Map(Array.from(days, ([date, d]) => [date, { amount: d.amount, orders: d.orders, products: Array.from(d.p.values()), hourly: Array.from(d.h.values()) }]));
}
