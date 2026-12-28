import type { OverviewInput, OverviewTask, OwnerOverview } from "./owner-overview";

/** 토탈 대시보드의 한 줄. 할 일과 입력 상태는 반드시 한 파트에만 속한다. */
export type OverviewPart = {
  id: string; label: string;
  sector?: string;     // 재무제표 부문. 있으면 매출과 손익을 보여 준다
  menu: string;        // 펼쳤을 때 이어 줄 관리자 메뉴 묶음
  tasks: string[]; inputs: string[];
};
export const overviewParts: OverviewPart[] = [
  { id: "store", label: "매장", sector: "store", menu: "store", tasks: ["store-failed", "store-differs"], inputs: ["store", "pos"] },
  { id: "online", label: "온라인", sector: "online", menu: "online", tasks: ["online-failed", "online-differs", "reviews"], inputs: ["online"] },
  { id: "wholesale", label: "도매", sector: "wholesale", menu: "sales", tasks: ["orders", "inquiries", "chat", "visits"], inputs: [] },
  { id: "supply", label: "발주 · 재고", menu: "purchase", tasks: ["supply", "unpriced"], inputs: ["purchases", "stock"] },
  { id: "people", label: "직원 · 일정", menu: "people", tasks: ["leave", "schedule"], inputs: [] },
  { id: "finance", label: "정산", menu: "finance", tasks: ["cost-failed", "cost-ask", "invoices", "deposits", "expenses"], inputs: ["bank", "expenses"] },
];

export type PartNote = { key: string; text: string; href: string; urgent: boolean };
const inputNote = (i: OverviewInput): PartNote =>
  ({ key: "input-" + i.key, text: i.date ? `${i.label} ${i.days}일 전까지 입력` : `${i.label} 기록 없음`, href: "#" + i.href, urgent: false });
/** 줄 오른쪽에 적을 것. 급한 일, 나머지 할 일, 밀린 입력 순서다. 받은 순서(급한 일 먼저)를 지킨다. */
export function partNotes(part: OverviewPart, d: Pick<OwnerOverview, "tasks" | "inputs">): PartNote[] {
  const tasks: OverviewTask[] = (d.tasks ?? []).filter((t) => part.tasks.includes(t.key));
  const late = (d.inputs ?? []).filter((i) => i.late && part.inputs.includes(i.key)
    // 이번 달 지출이 아예 없다는 할 일이 있으면 같은 말을 두 번 하지 않는다.
    && !(i.key === "expenses" && tasks.some((t) => t.key === "expenses")));
  return [...tasks.map((t) => ({ key: t.key, text: `${t.title} ${t.count}건`, href: t.href, urgent: t.urgent })), ...late.map(inputNote)];
}
