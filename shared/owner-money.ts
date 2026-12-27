// 대표 개인 가계부. 사업 장부와 따로 두고, 둘 사이를 오간 돈만 연결한다.
import type { CostAsk } from "./auto-ledger";

/** 자동으로 들어온 개인 지출이 처음 담기는 분류. 화면에서 분류를 바꾸면 그 가게를 기억한다. */
export const UNSORTED = "카드";
/** 회사 통장에서 생활비로 가져온 돈을 담는 수입 분류 */
export const DRAW_CATEGORY = "회사에서 가져온 돈";

export type OwnerEntry = {
  id: number; date: string; name: string; amount: number; categoryId: number;
  company: boolean;                                // 회사 카드나 통장에서 나간 개인 지출. 회사에서 가져온 돈에도 더한다
};
export type OwnerTaken = { actionId: number; date: string; name: string; amount: number; kind: "draw" | "personal" };
export type OwnerFront = { id: number; date: string; name: string; amount: number; category: string; repaid: boolean };
export type OwnerMoneySums = {
  taken: number;                                   // 회사에서 가져온 돈 = 생활비 이체 + 회사 돈으로 쓴 개인 지출
  other: number;                                   // 그 밖에 들어온 돈
  spent: number;                                   // 생활비로 쓴 돈. 회사 대신 낸 돈은 넣지 않는다
  fronted: number;                                 // 이 달에 회사 대신 내고 아직 돌려받지 못한 돈
};
export type OwnerMoney = OwnerMoneySums & {
  month: string; today: string;
  previousSpent: number | null;                    // 이번 달이면 지난달 같은 날까지. 기록이 없으면 null
  categories: { id: number; name: string }[];      // 지출 분류
  entries: OwnerEntry[]; takenList: OwnerTaken[]; incomes: { id: number; date: string; name: string; amount: number }[];
  fronts: OwnerFront[];                            // 이 달 것과, 지난달에서 넘어온 돌려받지 못한 것
  asks: (CostAsk & { repayable: boolean })[];      // 대표 돈으로 보이는 것만
  otherAsks: number;                               // 매출·비용 자동 반영에서 정할 나머지
  booked: { actionId: number; date: string; name: string; amount: number }[]; // 사업 비용으로 들어간 본인 계좌 이체
  costCategories: { name: string; sector: string }[];
};
export const moneyLeft = (m: OwnerMoneySums) => m.taken + m.other - m.spent - m.fronted;
