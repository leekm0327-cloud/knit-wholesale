import { createHmac } from "node:crypto";
import { z } from "zod";
import { dayPlus, kstDay } from "../shared/staff-alerts";

export class CoupangError extends Error { constructor(public code: string, message: string) { super(message); this.name = "CoupangError"; } }
export type CoupangConfig = { accessKey: string; secretKey: string; vendorId: string; issued: string };
export function coupangConfig(env: NodeJS.ProcessEnv = process.env): CoupangConfig | null {
  const accessKey = env.COUPANG_ACCESS_KEY?.trim() ?? "", secretKey = env.COUPANG_SECRET_KEY?.trim() ?? "", vendorId = env.COUPANG_VENDOR_ID?.trim() ?? "";
  if (!accessKey && !secretKey && !vendorId) return null;
  if (!/^[\x21-\x7e]+$/.test(accessKey) || !secretKey || !/^[A-Z0-9]{1,20}$/.test(vendorId))
    throw new CoupangError("configuration", "쿠팡 Access Key, Secret Key, 업체코드를 모두 확인해 주세요.");
  const issued = env.COUPANG_KEY_ISSUED?.trim() ?? "";
  return { accessKey, secretKey, vendorId, issued: /^\d{4}-\d{2}-\d{2}$/.test(issued) && Number.isFinite(Date.parse(issued)) ? issued : "" };
}
/** 키는 180일 동안 쓸 수 있다. 남은 날이 14일 이하일 때만 알린다. */
export function coupangKeyNotice(c: CoupangConfig, today: string) {
  if (!c.issued) return "쿠팡 키 발급일(COUPANG_KEY_ISSUED)이 없어 만료를 미리 알릴 수 없습니다.";
  const left = Math.round((Date.parse(dayPlus(c.issued, 180)) - Date.parse(today)) / 86400000);
  return left > 14 ? "" : left > 0 ? `쿠팡 API 키가 ${left}일 뒤 만료됩니다. 쿠팡 윙에서 다시 발급해 주세요.` : "쿠팡 API 키가 만료됐습니다. 쿠팡 윙에서 다시 발급해 주세요.";
}

const row = z.record(z.unknown());
export type CoupangRow = Record<string, unknown>;
const OPEN = "/v2/providers/openapi/apis/api", SELLER = "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products";

/** 조회만 한다. 쓰는 길을 두지 않는다. */
export function createCoupangClient(config: CoupangConfig, fetcher: typeof fetch = fetch, now = () => Date.now(), gapMs = 250) {
  const { vendorId } = config;
  let nextAt = 0, names: Map<string, string> | null = null;
  async function get(path: string, query: Record<string, string> = {}): Promise<Record<string, unknown>> {
    const wait = Math.max(0, nextAt - Date.now()); nextAt = Date.now() + wait + gapMs;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    // 서명한 글자와 보내는 글자가 같아야 한다.
    const qs = Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v).replaceAll("%3A", ":")}`).join("&");
    const date = new Date(now()).toISOString().slice(2, 19).replace(/[-:]/g, "") + "Z";
    const signature = createHmac("sha256", config.secretKey).update(date + "GET" + path + qs).digest("hex");
    let r: Response;
    try {
      r = await fetcher(`https://api-gateway.coupang.com${path}${qs && "?" + qs}`, { redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { Authorization: `CEA algorithm=HmacSHA256, access-key=${config.accessKey}, signed-date=${date}, signature=${signature}`, "X-Requested-By": vendorId } });
    } catch { throw new CoupangError("network", "쿠팡에 연결하지 못했습니다."); }
    // 쿠팡이 보낸 문구에는 키나 손님 정보가 섞일 수 있어 옮기지 않는다.
    if (!r.ok) throw new CoupangError(String(r.status), ({ 401: "쿠팡 키가 맞지 않거나 만료됐습니다.", 403: "쿠팡에 등록한 서버 IP와 API 권한을 확인해 주세요.", 429: "쿠팡 조회 요청이 많습니다." }[r.status] ?? "쿠팡 조회에 실패했습니다.") + ` (HTTP ${r.status})`);
    const body = row.safeParse(await r.json().catch(() => null));
    if (!body.success || body.data.code === "ERROR") throw new CoupangError("invalid_response", "쿠팡 응답을 읽지 못했습니다.");
    return body.data;
  }
  // 목록이 없는 응답을 '0건'으로 보지 않는다.
  const list = (v: unknown): CoupangRow[] => { const p = z.array(row).safeParse(v); if (!p.success) throw new CoupangError("invalid_response", "쿠팡 목록을 읽지 못했습니다."); return p.data; };
  async function byToken(path: string, query: Record<string, string>) {
    const out: CoupangRow[] = [];
    for (let token = "", page = 0; page < 100; page++) {
      const body = await get(path, { ...query, ...(token && { nextToken: token }) });
      out.push(...list(body.data));
      token = body.nextToken ? String(body.nextToken) : "";
      if (!token) return out;
    }
    throw new CoupangError("limit", "쿠팡 목록이 많아 다 읽지 못했습니다.");
  }
  async function byPage(path: string, query: Record<string, string>) {
    const out: CoupangRow[] = [];
    for (let page = 1; page <= 100; page++) {
      const data = row.parse((await get(path, { vendorId, ...query, pageNum: String(page) })).data ?? {});
      out.push(...list(data.content));
      if (page >= (Number(row.safeParse(data.pagination).data?.totalPages) || 0)) return out;
    }
    throw new CoupangError("limit", "쿠팡 문의가 많아 다 읽지 못했습니다.");
  }
  /** 오늘까지 28일을 7일씩. 문의와 교환은 한 번에 7일까지만 조회된다. */
  const weeks = () => [0, 7, 14, 21].map((n) => ({ from: dayPlus(kstDay(now()), -n - 6), to: dayPlus(kstDay(now()), -n) }));
  const month = () => ({ from: dayPlus(kstDay(now()), -29), to: kstDay(now()) });
  /** 그 달 1일부터 말일까지. 아직 오지 않은 날은 뺀다. */
  const span = (month: string, last: string) => { const end = dayPlus(dayPlus(month + "-28", 4).slice(0, 7) + "-01", -1); return { from: month + "-01", to: end < last ? end : last }; };
  return {
    /** 그 달의 모든 발주서. 반품이 끝난 주문은 쿠팡이 목록에서 뺀다. */
    async sheets(month: string) {
      const { from, to } = span(month, kstDay(now())), out: CoupangRow[] = [];
      for (const status of ["ACCEPT", "INSTRUCT", "DEPARTURE", "DELIVERING", "FINAL_DELIVERY", "NONE_TRACKING"])
        out.push(...await byToken(`${OPEN}/v5/vendors/${vendorId}/ordersheets`, { createdAtFrom: from + "+09:00", createdAtTo: to + "+09:00", status, maxPerPage: "50" }));
      return out;
    },
    /** 로켓그로스 주문. 한 번에 30일까지라 나눠 읽는다. 쿠팡은 끝 날짜의 주문을 빼고 주므로(2027-01-02 윙과 대조) 다음 날을 넣는다. */
    async growth(month: string) {
      const { from, to } = span(month, kstDay(now())), mid = month + "-15", out: CoupangRow[] = [], day = (d: string) => d.replaceAll("-", "");
      for (const [a, b] of to < mid ? [[from, dayPlus(to, 1)]] : [[from, mid], [mid, dayPlus(to, 1)]])
        out.push(...await byToken(`/v2/providers/rg_open_api/apis/api/v1/vendors/${vendorId}/rg/orders`, { paidDateFrom: day(a), paidDateTo: day(b) }));
      return out;
    },
    /** 쿠팡이 그 달에 매출로 확정하거나 환불한 내역. 어제까지만 조회된다. */
    async revenue(month: string) {
      const { from, to } = span(month, dayPlus(kstDay(now()), -1)), out: CoupangRow[] = [];
      if (to < from) return out;
      for (let token = "", page = 0; page < 100; page++) {
        const body = await get(`${OPEN}/v1/revenue-history`, { vendorId, recognitionDateFrom: from, recognitionDateTo: to, token, maxPerPage: "50" });
        out.push(...list(body.data));
        token = body.hasNext && body.nextToken ? String(body.nextToken) : "";
        if (!token) return out;
      }
      throw new CoupangError("limit", "쿠팡 매출 내역이 많아 다 읽지 못했습니다.");
    },
    async orders() {
      const { from, to } = month(), out: CoupangRow[] = [];
      for (const status of ["ACCEPT", "INSTRUCT"])
        out.push(...await byToken(`${OPEN}/v5/vendors/${vendorId}/ordersheets`, { createdAtFrom: from + "+09:00", createdAtTo: to + "+09:00", status, maxPerPage: "50" }));
      return out;
    },
    async returns() {
      const { from, to } = month(), out: CoupangRow[] = [];
      for (const status of ["RU", "UC", "PR"])
        out.push(...(await byToken(`${OPEN}/v6/vendors/${vendorId}/returnRequests`, { createdAtFrom: from, createdAtTo: to, status, maxPerPage: "50" })).map((r) => ({ ...r, asked: status })));
      return out;
    },
    async exchanges() {
      const out: CoupangRow[] = [];
      for (const w of weeks()) for (const status of ["RECEIPT", "PROGRESS"])
        out.push(...(await byToken(`${OPEN}/v4/vendors/${vendorId}/exchangeRequests`, { createdAtFrom: w.from + "T00:00:00", createdAtTo: w.to + "T23:59:59", status, maxPerPage: "50" })).map((r) => ({ ...r, asked: status })));
      return out;
    },
    async questions() {
      const out: CoupangRow[] = [];
      for (const w of weeks()) out.push(...await byPage(`${OPEN}/v5/vendors/${vendorId}/onlineInquiries`, { inquiryStartAt: w.from, inquiryEndAt: w.to, answeredType: "NOANSWER", pageSize: "50" }));
      return out;
    },
    async callCenter() {
      const out: CoupangRow[] = [];
      for (const w of weeks()) for (const status of ["NO_ANSWER", "TRANSFER"])
        out.push(...(await byPage(`${OPEN}/v5/vendors/${vendorId}/callCenterInquiries`, { inquiryStartAt: w.from, inquiryEndAt: w.to, partnerCounselingStatus: status, pageSize: "30" })).map((r) => ({ ...r, asked: status })));
      return out;
    },
    stock: () => byToken(`/v2/providers/rg_open_api/apis/api/v1/vendors/${vendorId}/rg/inventory/summaries`, {}),
    /** 옵션 번호별 상품 이름. 모르는 번호가 있을 때만 다시 읽는다. */
    async names(ids: string[]) {
      if (names && ids.every((id) => names!.has(id))) return names;
      const found = new Map<string, string>();
      for (const p of await byToken(SELLER, { vendorId, maxPerPage: "100" })) {
        const detail = row.parse((await get(`${SELLER}/${p.sellerProductId}`)).data ?? {});
        for (const i of list(detail.items ?? [])) for (const part of [i, i.rocketGrowthItemData, i.marketplaceItemData]) {
          const id = row.safeParse(part).data?.vendorItemId;
          if (id) found.set(String(id), [p.sellerProductName, i.itemName].filter(Boolean).join(" · "));
        }
      }
      for (const id of ids) if (!found.has(id)) found.set(id, "");
      return names = found;
    },
  };
}
export type CoupangClient = ReturnType<typeof createCoupangClient>;
