// 비용 항목 줄이기. 세부 항목을 큰 묶음으로 합친다. 합치는 것끼리는 비용 구분과 부가세가 같아야 손익이 1원도 바뀌지 않는다.
import type { CostType, Sector } from "./schema";

/** 이 날짜부터의 지출만 새 항목으로 바꾼다. 그 전 지출은 옛 항목 그대로 둔다(2027-01-02 대표 결정). */
export const COST_ITEMS_FROM = "2027-01-01";
export const COST_ITEMS: { name: string; sector: Sector; costType: CostType; vatIncluded: 0 | 1; from: string[] }[] = [
  { name: "원부자재·포장", sector: "common", costType: "cogs", vatIncluded: 1, from: ["원부자재", "식자재(매장)", "포장·부자재", "생산 외주(도매)"] },
  { name: "소모품·수리", sector: "store", costType: "sga", vatIncluded: 1, from: ["소모품·비품", "수선비", "시설관리·보안", "장비 리스·할부"] },
  { name: "인건비", sector: "store", costType: "sga", vatIncluded: 0, from: ["급여", "4대보험", "퇴직급여"] },
  { name: "회식·직원 복지", sector: "common", costType: "sga", vatIncluded: 1, from: ["교육훈련비"] },
  { name: "임대료·관리비", sector: "store", costType: "sga", vatIncluded: 1, from: ["임대료", "관리비"] },
  { name: "공과금·통신·구독", sector: "common", costType: "sga", vatIncluded: 1, from: ["공과금", "통신비", "소프트웨어·구독료", "POS 이용료"] },
  { name: "수수료·배송비", sector: "common", costType: "sga", vatIncluded: 1, from: ["지급수수료", "물류비"] },
  { name: "차량·교통비", sector: "common", costType: "sga", vatIncluded: 1, from: ["차량비", "여비교통비"] },
  { name: "마케팅·콘텐츠", sector: "common", costType: "sga", vatIncluded: 1, from: [] },
  // 접대비는 부가세를 돌려받지 못하고 한도가 따로 있어 회식과 합치지 않는다.
  { name: "거래처 접대비", sector: "common", costType: "sga", vatIncluded: 0, from: [] },
  { name: "기타", sector: "common", costType: "sga", vatIncluded: 1, from: [] },
  { name: "이자비용", sector: "common", costType: "nonop", vatIncluded: 0, from: [] },
  { name: "자산 취득(장비)", sector: "common", costType: "none", vatIncluded: 0, from: [] },
  { name: "세금·개인", sector: "common", costType: "none", vatIncluded: 0, from: ["부가세·세금 납부", "사업주 개인"] },
];

export type CostItemsPlan = {
  from: string; before: number; after: number;
  groups: { name: string; costType: CostType; isNew: boolean; from: string[]; count: number; amount: number }[];
  kept: string[];                                   // 묶음에 없어서 그대로 두는 항목
  count: number; amount: number; rules: number;     // 바뀔 지출과 자동 분류 규칙
  blocked: string;                                  // 합치면 손익이 달라지는 이유. 없으면 빈 글
  applied: { id: number; at: number; count: number } | null;
};
