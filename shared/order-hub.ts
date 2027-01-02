/** 통합 주문 화면의 판매처. 도매와 소매를 한 목록에서 본다. */
export const HUB_CHANNELS = {
  wholesale: { name: "도매사이트", kind: "도매" }, partner: { name: "파트너몰", kind: "도매" },
  cafe24: { name: "공식몰", kind: "소매" }, smartstore: { name: "스마트스토어", kind: "소매" }, coupang: { name: "쿠팡", kind: "소매" },
  teknita: { name: "테니타", kind: "소매" }, "group-order": { name: "단체주문", kind: "소매" },
} as const;
export type HubChannel = keyof typeof HUB_CHANNELS;
export const hubChannels = Object.keys(HUB_CHANNELS) as HubChannel[];
export const HUB_STAGES = { new: "새 주문", ready: "보낼 주문", claim: "취소·반품", sent: "보낸 주문" } as const;
export type HubStage = keyof typeof HUB_STAGES;

/** qty가 null이면 판매처가 수량을 알려 주지 않은 것이다. */
export type HubLine = { name: string; qty: number | null };
export type HubOrder = {
  id: string; no: string; channel: HubChannel; stage: HubStage; state: string;
  lines: HubLine[]; at: number; due: number | null; client?: string; href: string;
  /** 부가세 포함 금액. 매니저에게 도매 금액은 보내지 않는다(거래처별 단가를 알 수 있다). 모르면 null */
  amount: number | null;
};
export type HubAsk = { id: string; channel: HubChannel; state: string; title: string; at: number; due: number | null; href: string };
/** ok: 읽음, wait: 읽는 중, off: 아직 연결 전, error: 읽지 못함(예전 내용을 보여 준다) */
export type HubSource = { channel: HubChannel; state: "ok" | "wait" | "off" | "error"; message: string; readAt: number };
/** total이 null이면 아직 셀 수 없는 곳이다. 0원과 구분한다. */
export type HubSale = { channel: HubChannel; total: number | null; count: number; note: string };
/** 테니타 상품만 판매처와 상품으로 묶은 것. unknown은 금액을 정확히 나눌 수 없어 합계에서 뺀 주문 수 */
export type HubTea = { channel: HubChannel; name: string; count: number; net: number; unknown: number };
export type HubMonth = { month: string; sales: HubSale[]; tea: HubTea[] };
export type OrderHub = { now: number; running: boolean; sources: HubSource[]; orders: HubOrder[]; asks: HubAsk[]; months: HubMonth[] };

/** 성과금은 이 날 이후 판매분부터 센다. */
export const BONUS_FROM = "2027-01";
/** 원 미만은 버린다. */
export const bonusOf = (net: number, rate: number) => Math.floor(Math.round(net) * rate / 100);

/** 파일을 내려받을 때 함께 오는 결과. left는 담지 못한 것과 그 이유 */
export type HubFile = { name: string; data: string; count: number; left: string[] };
export type HubPerson = { id: number; name: string; allowed: boolean };
