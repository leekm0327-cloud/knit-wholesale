// 매출·비용 자동 반영. 매장 매출(토스포스)과 비용(통장, 카드)을 장부로 옮긴다. 온라인 매출은 online-sales가 맡는다.
import type { Sector } from "./schema";

/** 다시 확인하는 기간. 이 안에서 생긴 환불은 판 날의 매출에서 저절로 빠진다. */
export const STORE_RECHECK_DAYS = 14;
/** 시작일로 고를 수 있는 가장 오래된 날. 통장 조회가 93일까지라 여유를 둔다. */
export const LEDGER_START_LIMIT = 85;

export type JobState = { enabled: boolean; from: string; hour: number; minute: number; lastRunAt: number; lastStatus: string; lastMessage: string };

export type StoreDayState =
  | "before"    // 시작일 전이거나 꺼져 있음. 비교만 한다
  | "unread"    // 토스포스를 아직 읽지 못함
  | "none"      // 양쪽 모두 매출 없음
  | "waiting"   // 다음에 넣을 날
  | "auto"      // 토스포스 금액이 들어가 있음
  | "same"      // 엑셀이나 손으로 넣은 금액이 토스포스와 같음
  | "hand"      // 다른 금액이 적혀 있어 건드리지 않음
  | "removed";  // 자동으로 넣은 매출을 직접 지움
export type StoreDay = { date: string; state: StoreDayState; total: number | null; orders: number; ledger: number | null; differs: boolean };
export type StoreAutoStatus = JobState & { connected: boolean; running: boolean; checkError: string; today: string; days: StoreDay[] };

export type CostSource = "bank" | "card";
export const COST_SOURCES: Record<CostSource, string> = { bank: "통장", card: "카드" };
export type CostAsk = {
  source: CostSource; id: number; date: string; amount: number; name: string; tail: string;
  refund: boolean;                                   // 카드 취소. 장부에는 빼는 금액으로 적는다
  foreign: string;                                   // 외화 결제면 통화. 원화 금액을 직접 적어야 한다
  reason: string; category: string; sector: Sector; suggest: "expense" | "exclude" | "personal";
  remember: boolean | null;                          // '다음부터 이대로'의 처음 값. null이면 이 한 건의 일이라 기억하지 않는다
  similar: { id: number; date: string; memo: string; category: string } | null; // 이미 적은 것으로 보이는 지출
};
/** draw: 대표가 생활비로 가져간 돈. repay: 대표가 대신 낸 돈을 돌려준 것. 둘 다 비용이 아니다. */
export type CostActionKind = "expense" | "personal" | "exclude" | "link" | "draw" | "repay";
export type CostAction = {
  id: number; source: CostSource; date: string; amount: number; name: string; tail: string;
  kind: CostActionKind; category: string; sector: string; auto: boolean; at: number;
};
/** 카드 결제와 금액이 같고 날짜가 가까운 직원 발주 기록 */
export type SupplyMatch = { date: string; vendor: string; body: string; destination: string };
/** 카드로 저절로 넣은 것을 가게별로 묶은 것. 용도가 섞이는 곳을 한꺼번에 나눌 때 쓴다. */
export type CostPlaceItem = { id: number; at: string; amount: number; kind: "expense" | "personal"; category: string; sector: string; auto: boolean; supply: SupplyMatch | null;
  suggest: { category: string; sector: Sector } | null }; // 발주 품목으로 본 추천 분류. 지금과 같으면 그대로 두라는 뜻
export type CostPlace = { name: string; ask: boolean; items: CostPlaceItem[] }; // ask: 매번 묻기로 한 곳
export type CostAutoStatus = JobState & {
  sources: CostSource[]; connected: boolean; running: boolean; checkError: string; today: string;
  cards: number | null;                              // 바로빌에서 마지막으로 본 카드 수
  asks: CostAsk[]; ready: { count: number; amount: number };
  recent: CostAction[];
  places: CostPlace[];
  written: { date: string; count: number; amount: number }[]; // 자동으로 넣지 않은 지출. 겹치는지 알려 준다
  categories: { name: string; sector: string }[];
};
/** 비용 읽기 열쇠. 없거나 끊겼으면 expiresAt이 null. */
export type CostReaderStatus = { expiresAt: number | null; lastReadAt: number | null };
export type AutoLedgerStatus = {
  store: StoreAutoStatus; cost: CostAutoStatus;
  online: { enabled: boolean; failed: boolean; until: string | null };
};
