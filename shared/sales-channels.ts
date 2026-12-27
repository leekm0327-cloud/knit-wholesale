import type { Cafe24Order } from "./cafe24";
import type { SmartstoreOrder } from "./smartstore";

// 파는 곳과, 그 매출이 이 관리자까지 이어진 정도. 연결을 새로 만들면 link와 note를 같이 고친다.
export type ChannelLink = "auto" | "file" | "manual" | "none" | "soon";
export const CHANNEL_LINK: Record<ChannelLink, { label: string }> = {
  auto: { label: "자동" },
  file: { label: "파일을 올리면 반영" },
  manual: { label: "매출은 직접 입력" },
  none: { label: "들어오지 않음" },
  soon: { label: "판매 준비 중" },
};
export type SalesChannel = {
  id: string; name: string; link: ChannelLink; note: string;
  site?: string;                              // 손님이 보는 곳
  manage: { label: string; href: string };    // 처리하는 곳
  live?: "cafe24" | "smartstore";             // 최근 주문을 바로 읽을 수 있는 곳
};
/** sector는 재무제표의 부문과 같다. 부문 매출은 재무제표 숫자를 그대로 쓴다. */
export const channelGroups: { sector: string; label: string; channels: SalesChannel[] }[] = [
  { sector: "store", label: "매장", channels: [
    { id: "store", name: "니트커피 매장", link: "file", note: "토스포스 자동 반영을 켜거나 POS 파일을 올리면 매출이 됩니다", manage: { label: "POS 매출", href: "/admin/pos-sales" } },
    { id: "group-order", name: "단체주문", link: "soon", note: "체험용이라 주문을 받기 전입니다", site: "https://order.knitcoffee.co.kr", manage: { label: "매장 화면", href: "https://order.knitcoffee.co.kr/shop" } },
  ] },
  { sector: "online", label: "온라인", channels: [
    { id: "cafe24", name: "니트커피 온라인몰", link: "manual", note: "주문은 바로 보입니다", site: "https://knitcoffee.co.kr", manage: { label: "주문", href: "/admin/cafe24-orders" }, live: "cafe24" },
    { id: "smartstore", name: "스마트스토어", link: "manual", note: "주문은 바로 보입니다", site: "https://smartstore.naver.com/knitcoffee", manage: { label: "주문", href: "/admin/smartstore-orders" }, live: "smartstore" },
    { id: "coupang", name: "쿠팡", link: "none", note: "쿠팡 윙에서 확인합니다", manage: { label: "쿠팡 윙", href: "https://wing.coupang.com" } },
    { id: "teknita", name: "테니타 온라인몰", link: "soon", note: "주문을 받기 전입니다", manage: { label: "사이트", href: "https://teknita.knitcoffee.co.kr" } },
  ] },
  { sector: "wholesale", label: "사업자", channels: [
    { id: "wholesale", name: "Wholesale", link: "auto", note: "주문이 곧 매출이 됩니다", site: "https://wholesale.knitcoffee.co.kr", manage: { label: "주문", href: "/admin/orders" } },
    { id: "partner", name: "Partner", link: "none", note: "발주와 회원이 따로 쌓입니다", manage: { label: "사이트", href: "https://partner.knitcoffee.co.kr" } },
  ] },
];
export const otherPlaces: { title: string; items: { label: string; href?: string }[] }[] = [
  { title: "알리는 곳", items: [
    { label: "니트커피 인스타그램", href: "https://www.instagram.com/knitcoffee_official/" }, { label: "테니타 인스타그램", href: "https://www.instagram.com/teknita_official/" },
    { label: "카카오톡 채널", href: "https://pf.kakao.com/_xiLQFG" }, { label: "구글 지도", href: "https://business.google.com" },
    { label: "네이버 광고", href: "https://ads.naver.com" }, { label: "구글 광고", href: "https://ads.google.com" }, { label: "쿠팡 광고", href: "https://advertising.coupang.com" },
  ] },
  { title: "자료를 두는 곳", items: [
    { label: "구글 드라이브", href: "https://drive.google.com" }, { label: "메일", href: "https://mail.google.com" },
    { label: "구글 캘린더", href: "https://calendar.google.com" }, { label: "Claude 아티팩트", href: "https://claude.ai/artifacts" },
  ] },
  { title: "받쳐 주는 곳", items: [
    { label: "Railway", href: "https://railway.com/dashboard" }, { label: "카페24", href: "https://eclogin.cafe24.com/Shop/" }, { label: "GitHub", href: "https://github.com" },
  ] },
];

/** 위에서부터 하나씩 고친다. 끝난 표시는 DB owner_steps에 남는다. */
export const improvementSteps = [
  { key: "online-sales", title: "온라인몰과 스마트스토어 매출 자동 반영", effect: "손으로 적는 일과 누락이 없어집니다" },
  { key: "business-entry", title: "사업자 입구 하나로 정리", effect: "Partner와 Wholesale 중 어디로 갈지 헷갈리지 않습니다" },
  { key: "shared-storage", title: "회사 보관함 하나로 모으기", effect: "계약서와 사진이 개인 계정에 묶이지 않습니다" },
  { key: "partner-sales", title: "Partner 매출 합계 잇기", effect: "사업자 매출 전체가 한 화면에 보입니다" },
  { key: "price-origin", title: "상품과 가격의 원본 하나로", effect: "가격을 한 번만 고치면 됩니다" },
] as const;
export type StepState = { key: string; doneAt: number | null };

export type RecentOrders = { count: number; amount: number };
const once = <T extends { id: string }>(rows: T[]) => Array.from(new Map(rows.map((r) => [r.id, r])).values());

// 취소나 반품이 끝난 상품. 모든 상품이 여기에 들면 매출로 세지 않는다.
const cafe24Void = new Set(["C40", "C47", "C48", "C49", "R40"]);
/** 결제가 끝난 주문만 남긴다. 카페24로 함께 모인 스마트스토어 주문은 스마트스토어에서 세므로 뺀다. */
export function paidCafe24(orders: Cafe24Order[], skipSmartstore = true): Cafe24Order[] {
  return once(orders).filter((o) => o.paid === "T" && o.cancelled !== "T" && !(skipSmartstore && o.place === "shopn")
    && !(o.items.length > 0 && o.items.every((i) => cafe24Void.has(i.status))));
}
export function sumCafe24(orders: Cafe24Order[]): RecentOrders {
  const paid = paidCafe24(orders);
  return { count: paid.length, amount: paid.reduce((n, o) => n + (Number(o.currentAmount ?? o.amount) || 0), 0) };
}
const smartstoreVoid = new Set(["PAYMENT_WAITING", "CANCELED", "RETURNED", "CANCELED_BY_NOPAYMENT"]);
export const paidSmartstore = (rows: SmartstoreOrder[]) => once(rows).filter((r) => !smartstoreVoid.has(r.status) && r.remainingAmount !== 0);
/** 네이버는 상품 단위로 준다. 상품은 취소를 뺀 남은 금액을 더하고, 배송비는 같은 묶음에서 한 번만 더한다. */
export function sumSmartstore(rows: SmartstoreOrder[]): RecentOrders {
  const kept = paidSmartstore(rows), shipping = new Map<string, number>();
  for (const r of kept) {
    const key = r.packageId || r.id;
    shipping.set(key, Math.max(shipping.get(key) ?? 0, r.shippingFee || 0));
  }
  return {
    count: new Set(kept.map((r) => r.orderId)).size,
    amount: kept.reduce((n, r) => n + (r.remainingAmount ?? r.amount ?? 0), 0) + Array.from(shipping.values()).reduce((n, v) => n + v, 0),
  };
}
