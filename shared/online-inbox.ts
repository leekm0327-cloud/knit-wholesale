/** 온라인 처리함. 판매처에서 읽은 '아직 처리하지 않은 일'만 담는다. 손님 이름, 연락처, 주소는 넣지 않는다. */
export const INBOX_CHANNELS = { smartstore: "스마트스토어", coupang: "쿠팡", cafe24: "공식몰" } as const;
export const INBOX_KINDS = { order: "보낼 주문", claim: "취소·반품·교환", question: "답할 문의", stock: "쿠팡 창고 재고" } as const;
export type InboxChannel = keyof typeof INBOX_CHANNELS;
export type InboxKind = keyof typeof INBOX_KINDS;
export type InboxItem = {
  id: string; state: string; title: string; note?: string;
  lines?: { name: string; qty: number | null }[];   // 상품과 수량. 통합 주문 목록과 엑셀이 쓴다
  ref?: string;        // 쿠팡 주문번호. 같은 주문의 취소 요청을 찾는다
  at: string;          // 들어온 시각. 재고는 빈 값
  due?: string;        // 이때까지 처리. 지나면 늦은 일로 위에 올린다
  href: string;        // 처리하는 화면
};
export type InboxSource = {
  key: string; channel: InboxChannel; kind: InboxKind;
  state: "off" | "wait" | "ok" | "error";   // off: 연결 전, wait: 아직 안 읽음
  message: string; readAt: number;          // 마지막으로 다 읽은 때. 실패하면 그때 읽은 items를 그대로 둔다
  items: InboxItem[];
};
export type OnlineInbox = { running: boolean; now: number; notice: string; sources: InboxSource[] };
