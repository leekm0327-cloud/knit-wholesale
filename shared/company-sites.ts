import { HQ_ORIGIN, WHOLESALE_ORIGIN } from "./sites";

/** 회사가 쓰는 모든 사이트의 위계. 본사 '사이트' 화면이 이 순서대로 보여 준다. 사이트를 새로 열거나 닫으면 여기를 고친다. */
export type CompanySite = {
  id: string; name: string; url: string;
  phase: string;                             // 지금 어디까지 열었는지. 단계가 바뀌면 고친다
  check?: true;                              // 서버가 열리는지 확인하는 우리 사이트
  totals?: true;                             // 서버가 건수와 금액만 받아 오는 우리 사이트
  live?: "cafe24" | "smartstore";            // 최근 주문을 판매처에서 바로 읽는 곳
  tasks?: string[];                          // 토탈 대시보드의 할 일 가운데 이 사이트에서 생긴 것
  manage?: { label: string; href: string };  // 처리하는 곳
};
export const siteBranches: { title: string; sites: CompanySite[] }[] = [
  { title: "니트커피 손님", sites: [
    { id: "cafe24", name: "니트커피 공식몰", url: "https://knitcoffee.co.kr", phase: "판매 중", check: true, live: "cafe24", tasks: ["reviews"], manage: { label: "주문", href: "/admin/cafe24-orders" } },
    { id: "group-order", name: "단체주문", url: "https://order.knitcoffee.co.kr", phase: "체험용", check: true, totals: true, manage: { label: "매장 화면", href: "https://order.knitcoffee.co.kr/shop" } },
    { id: "smartstore", name: "스마트스토어", url: "https://smartstore.naver.com/knitcoffee", phase: "판매 중", live: "smartstore", manage: { label: "주문", href: "/admin/smartstore-orders" } },
    { id: "coupang", name: "쿠팡", url: "https://wing.coupang.com", phase: "쿠팡 윙에서 확인", manage: { label: "쿠팡 윙", href: "https://wing.coupang.com" } },
  ] },
  { title: "테니타 손님", sites: [
    { id: "teknita", name: "테니타 온라인몰", url: "https://teknita.knitcoffee.co.kr", phase: "판매 준비 중", check: true },
  ] },
  { title: "사업자", sites: [
    { id: "partner", name: "Partner", url: "https://partner.knitcoffee.co.kr", phase: "카드 결제 준비 중", check: true, totals: true, manage: { label: "관리자", href: "https://partner.knitcoffee.co.kr/partnership/admin/" } },
    { id: "wholesale", name: "Wholesale", url: WHOLESALE_ORIGIN, phase: "판매 중", check: true, tasks: ["orders", "inquiries", "chat", "visits"], manage: { label: "주문", href: "/admin/orders" } },
  ] },
  { title: "함께 일하는 사람", sites: [
    { id: "hq", name: "본사", url: HQ_ORIGIN, phase: "대표 전용", check: true, manage: { label: "토탈 대시보드", href: "/admin/overview" } },
    { id: "staff", name: "직원 앱", url: WHOLESALE_ORIGIN + "/#/staff", phase: "도매 주소에 있음", tasks: ["leave", "schedule"], manage: { label: "직원 관리", href: "/admin/staff" } },
  ] },
];

/** up: 열림, down: 안 열림, unsure: 답은 왔지만 정상인지 알 수 없음 */
export type SiteCheck = "up" | "down" | "unsure";
export const SITE_CHECK_LABEL: Record<SiteCheck, string> = { up: "열림", down: "안 열림", unsure: "직접 확인" };
/** 다른 사이트가 보낸 최근 7일 합계와 그곳에서 처리할 일. open: 지금 주문을 받는지 */
export type SiteTotals = { open: boolean; count: number; amount: number; tasks: { title: string; count: number; href: string }[] };
export type CompanySites = {
  checkedAt: number; today: string;
  checks: Record<string, SiteCheck>;
  /** 최근 7일 도매 주문. 매장 내부 주문, 샘플, 취소는 뺀다. 부가세 포함 금액이다. */
  wholesale: { count: number; amount: number } | null;
  /** 단체주문과 Partner가 보낸 합계. 읽지 못한 곳은 null */
  totals: Record<string, SiteTotals | null>;
};
