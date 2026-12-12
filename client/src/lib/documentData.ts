import type { Order, OrderItem } from "@shared/schema";

export function readLines(value: string): OrderItem[] {
  try {
    const lines = JSON.parse(value);
    if (Array.isArray(lines) && lines.every(line =>
      typeof line?.name === "string" && line.name.trim() &&
      [line.qty, line.unitPrice, line.amount].every(Number.isFinite)
    )) return lines;
  } catch { /* 과거 주문 중 일부는 품목이 손상되어 있을 수 있다. */ }
  return [];
}

export function readInvoice(order: Order) {
  const items = readLines(order.items);
  if (!items.length || ![order.supplyAmount, order.vat, order.totalAmount].every(Number.isFinite)) return null;
  try {
    const snap = JSON.parse(order.customerSnapshot);
    if (!snap || typeof snap !== "object" || Array.isArray(snap) ||
        typeof snap.businessName !== "string" || !snap.businessName.trim()) return null;
    for (const key of ["managerName", "phone", "bizRegNo", "defaultAddress"]) {
      if (snap[key] != null && typeof snap[key] !== "string") return null;
    }
    return { items, snap };
  } catch { return null; }
}

export function missingDocument(error: unknown) {
  return error instanceof Error && /^(404|410)(:|$)/.test(error.message);
}

// 인쇄 완료 이벤트를 보내지 않는 브라우저에서도 제목을 복원한다.
let restoreTitle: (() => void) | undefined;
export async function printDocument(title: string) {
  const target = document.querySelector(".print-area");
  if (!target) return;
  await document.fonts?.ready;
  if (!target.isConnected) return;
  restoreTitle?.();
  const previous = document.title;
  const name = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim();
  document.title = name;
  function restore() {
    window.clearTimeout(timer);
    window.removeEventListener("afterprint", restore);
    if (document.title === name) document.title = previous;
    restoreTitle = undefined;
  }
  restoreTitle = restore;
  window.addEventListener("afterprint", restore);
  const timer = window.setTimeout(restore, 30000);
  try { window.print(); } catch (err) { restore(); throw err; }
}
