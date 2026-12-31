// #4 관리자 주문 → 카카오톡 발주 형식 텍스트 생성
// OEM 공장(클라리멘토)에 카카오톡으로 발주 내용을 전달할 때 쓰는 형식.
// 첨부된 카톡 화면 형식을 그대로 재현:
//
// 1. {상호명}
// - ★ 전용 패키지: {패키지 이름} (기본 봉투 아님)   ← 전용 패키지 거래처만
// - 주소: {주소}
// - 연락처: {담당자명} / {전화번호}
// - 품목:
// 1) {제품명} * {수량}
// 2) {제품명} * {수량}
//
// 제품명에는 이미 중량(예: "코튼 블렌드 1kg")이 포함되어 있으므로 별도 중량 표기는 하지 않는다.
import type { Order, OrderItem } from "./schema";
import { isDirectShip } from "./direct-ship";

interface CustomerSnapshot {
  businessName?: string;
  managerName?: string;
  phone?: string;
  bizRegNo?: string;
  taxEmail?: string;
  defaultAddress?: string;
  paymentMethod?: string;
}

// 주문 하나를 카카오톡 발주 형식 문자열로 변환
export function orderToKakaoText(order: Pick<Order, "customerSnapshot" | "items" | "note"> & { packageName?: string }, sequence = 1): string {
  let snap: CustomerSnapshot = {};
  try {
    snap = JSON.parse(order.customerSnapshot) as CustomerSnapshot;
  } catch {
    snap = {};
  }

  let items: OrderItem[] = [];
  try {
    items = JSON.parse(order.items) as OrderItem[];
  } catch {
    items = [];
  }

  // 니트커피가 직접 보내는 잎차는 공장에 전달하지 않는다.
  items = items.filter(it => !isDirectShip(it));
  const returns = items.filter(it => it.qty < 0);
  items = items.filter(it => it.qty > 0);
  const businessName = snap.businessName || "(상호명 없음)";
  const address = snap.defaultAddress || "-";
  const managerName = snap.managerName || "-";
  const phone = snap.phone || "-";

  const lines: string[] = [];
  lines.push(`${sequence}. ${businessName}`);
  if (order.packageName) lines.push(`- ★ 전용 패키지: ${order.packageName} (기본 봉투 아님)`);
  lines.push(`- 주소: ${address}`);
  lines.push(`- 연락처: ${managerName} / ${phone}`);

  if (items.length === 1) {
    // 품목이 하나면 카톡 예시처럼 한 줄로 표기
    const it = items[0];
    lines.push(`- 품목: ${it.name} * ${it.qty}`);
  } else {
    lines.push(`- 품목:`);
    items.forEach((it, idx) => {
      lines.push(`${idx + 1}) ${it.name} * ${it.qty}`);
    });
  }

  if (returns.length) lines.push(`- 반품·차감 확인 (발주 수량 제외): ${returns.map(it=>`${it.name} ${it.qty}`).join(", ")}`);
  // 공백만 있는 메모는 생략하되, 실제 메모의 한글·줄바꿈은 그대로 복사한다.
  if (order.note?.trim()) lines.push(`- 주문 메모: ${order.note}`);
  return lines.join("\n");
}
