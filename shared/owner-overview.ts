import type { StepState } from "./sales-channels";

export type OverviewFigures = { revenue: number; cost: number; netProfit: number };
export type OverviewSector = { sector: string; label: string; revenue: number; netProfit: number; previousRevenue: number };
export type OverviewMonth = OverviewFigures & { month: string; partial: boolean };
export type OverviewMoney = {
  from: string; to: string; previousFrom: string; previousTo: string;
  current: OverviewFigures; previous: OverviewFigures;
  sectors: OverviewSector[]; months: OverviewMonth[];
  receivables: number; payables: number;
  owner: { taken: number; owed: number }; // 대표가 가져간 돈과 대표에게 돌려줄 돈. 손익에 넣지 않는다
};
export type OverviewTask = { key: string; title: string; reason: string; count: number; href: string; urgent: boolean };
export type OverviewInput = { key: string; label: string; date: string | null; days: number | null; late: boolean; href: string };
export type OverviewToday = {
  staff: string[]; lowStock: string[]; receiving: number;
  events: { date: string; title: string; href: string }[];
};
/** 한 자료를 읽지 못해도 나머지는 보여 준다. 읽지 못한 칸은 null이다. */
export type OwnerOverview = {
  checkedAt: number; today: string;
  money: OverviewMoney | null; tasks: OverviewTask[] | null; inputs: OverviewInput[] | null; now: OverviewToday | null;
  steps: StepState[] | null;
  autoChannels: string[]; // 매출이 저절로 들어오는 판매처
};

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
/** 이번 달 1일~오늘과, 지난달 1일~같은 날짜(지난달이 짧으면 말일) */
export function overviewPeriods(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const lastOfPrevious = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  return {
    from: iso(y, m - 1, 1), to: today,
    previousFrom: iso(y, m - 2, 1), previousTo: iso(y, m - 2, Math.min(d, lastOfPrevious)),
    trendFrom: iso(y, m - 6, 1),
  };
}
