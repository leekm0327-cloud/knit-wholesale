import { kstStamp } from "@shared/staff-alerts";
import type { BeanStock, SupplyRecord } from "@shared/supply-workflow";
import type { DashboardSummary } from "@shared/schema";

export type StockLevel = Pick<BeanStock, "productId" | "name" | "grams" | "minimumGrams">;
export function belowMinimum(row: StockLevel) {
  return row.grams !== null && row.minimumGrams !== null && row.grams < row.minimumGrams;
}

type Delivery = Pick<SupplyRecord, "expectedDate" | "status">;
export function arrival(row: Delivery, day: string) {
  if (!["ordered","partial"].includes(row.status) || !row.expectedDate) return "";
  return row.expectedDate < day ? "late" : row.expectedDate === day ? "today" : "";
}

export function shiftStage(day: string, end: string | undefined, now: number) {
  if (!end) return "근무 중";
  const minutes = (kstStamp(day, end) - now) / 60000;
  if (minutes <= 0) return "예정 종료 시각 지남";
  return minutes <= 30 ? "근무 종료 전" : "근무 중";
}

// Use the booked categories only. Never estimate wages from attendance or
// treat the absence of an expense category as a zero payroll.
const payLabels = new Set(["인건비","급여","급료","급료와임금","직원급여","임금","아르바이트비","알바비","일용급여","급여및임금","급여및상여","4대보험","퇴직급여"]);
export function payrollBreakdown(rows: DashboardSummary["expenseByCategory"]) {
  const matched = rows.filter(r => payLabels.has(r.category.replace(/\s+/g, "")));
  return {
    categories: matched.map(r => r.category),
    amount: matched.length && matched.every(r => Number.isFinite(r.amount))
      ? matched.reduce((sum, r) => sum + r.amount, 0) : null,
  };
}
