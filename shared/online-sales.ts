// 온라인 매출 자동 반영. 판매처에서 읽은 하루 합계를 기타매출의 온라인 매출로 옮긴다.
export const ONLINE_CHANNELS = { cafe24: "온라인몰", smartstore: "스마트스토어" } as const;
export type OnlineChannel = keyof typeof ONLINE_CHANNELS;
export const onlineChannelKeys = Object.keys(ONLINE_CHANNELS) as OnlineChannel[];
/** 다시 확인하는 기간. 이 안에서 생긴 취소와 환불은 판 날의 매출에서 저절로 빠진다. */
export const RECHECK_DAYS = 30;
/** 시작일로 고를 수 있는 가장 오래된 날 */
export const START_LIMIT_DAYS = 90;

export type OnlineDayState =
  | "before"    // 시작일 전이거나 꺼져 있음. 비교만 한다
  | "unread"    // 판매처 금액을 아직 다 읽지 못함
  | "none"      // 판매처 매출도 장부 매출도 없음
  | "waiting"   // 다음에 반영할 날
  | "auto"      // 판매처 금액이 그대로 들어가 있음
  | "hand"      // 직접 적은 금액이 있어 건드리지 않음
  | "older"     // 판매처 구성을 바꾸기 전에 넣은 매출. 저절로 고치지 않음
  | "linked"    // 통장 정산에 연결돼 금액을 바꾸지 않음
  | "removed";  // 자동으로 넣은 매출을 직접 지움
export type OnlineDay = {
  date: string; state: OnlineDayState;
  amounts: Record<OnlineChannel, number | null>; orders: number;
  total: number | null;    // 판매처 합계. 하나라도 못 읽었으면 null
  ledger: number | null;   // 장부의 온라인 매출. 없으면 null
  differs: boolean;        // 대표가 봐야 하는 차이
  otherPaid: number;
};
export type OnlineSalesStatus = {
  enabled: boolean; from: string; channels: OnlineChannel[]; hour: number; minute: number;
  lastRunAt: number; lastStatus: string; lastMessage: string;
  running: { done: number; total: number } | null; checkError: string;
  today: string; days: OnlineDay[];
  connected: Record<OnlineChannel, { ok: boolean; message: string }>;
};
