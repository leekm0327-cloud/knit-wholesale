// 같은 서버와 같은 DB를 두 주소로 나눠 본다. 어느 화면이 어느 사이트에 있는지는 이 파일에서만 정한다.
export const WHOLESALE_ORIGIN = "https://wholesale.knitcoffee.co.kr";
export const HQ_ORIGIN = "https://hq.knitcoffee.co.kr";

/** all: 아직 나누지 않은 주소. 모든 메뉴가 보인다. */
export type Site = "hq" | "wholesale" | "all";
export type SiteStatus = { split: boolean; changedAt: number };

export function siteOf(host: string, split: boolean): Site {
  const name = host.toLowerCase();
  if (name === new URL(HQ_ORIGIN).host) return "hq";
  // 서버 기본 주소(railway.app)는 나눈 뒤에도 전체 메뉴를 보여 준다. 본사 주소가 막혔을 때 쓰는 문이다.
  return split && name === new URL(WHOLESALE_ORIGIN).host ? "wholesale" : "all";
}

/** 도매사이트에 두는 관리자 화면과 그 묶음. 여기에 없는 관리자 화면은 모두 본사에 있다. */
export const WHOLESALE_GROUPS = [
  { id: "sales", label: "주문 · 출고", paths: ["orders", "roastery-shipping/manage", "offer-list", "quotes", "order-summary"] },
  { id: "clients", label: "거래처", paths: ["customers", "chat", "inquiries", "visit-setups", "board", "customer-activity"] },
  { id: "settle", label: "정산", paths: ["balances", "transactions", "tax-invoices"] },
  { id: "catalog", label: "상품 · 안내", paths: ["products", "product-categories", "tea-catalog", "news", "popup-notices", "alimtalk"] },
];
const wholesaleRoots = WHOLESALE_GROUPS.flatMap((g) => [...g.paths.map((p) => "/admin/" + p.split("/")[0]), "/admin/workspace/" + g.id]);
/** 두 사이트에 모두 있는 화면. 사이트 나누기는 본사가 막혀도 되돌릴 수 있게 양쪽에 둔다. */
const shared = ["/", "/admin", "/admin/login", "/admin/sites"];

export function homeOf(path: string): "hq" | "wholesale" | "both" {
  const clean = path.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  if (shared.includes(clean)) return "both";
  // 거래처 화면, 직원 앱, 로스터리 화면은 지금 주소에 그대로 있다.
  if (!clean.startsWith("/admin/")) return "wholesale";
  return wholesaleRoots.some((r) => clean === r || clean.startsWith(r + "/")) ? "wholesale" : "hq";
}

/** 지금 사이트에 없는 화면이면 옮겨 갈 주소, 있으면 빈 값 */
export function movedOrigin(site: Site, path: string): string {
  const home = homeOf(path);
  if (site === "all" || home === "both" || home === site) return "";
  return home === "hq" ? HQ_ORIGIN : WHOLESALE_ORIGIN;
}
