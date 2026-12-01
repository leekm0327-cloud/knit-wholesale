import type { FinancialStatementLine, Sector } from "./schema";

export const FINANCIAL_SOURCE_KEYS = ["revenue", "cogs", "sga", "nonOperating"] as const;
export type FinancialSourceKey = typeof FINANCIAL_SOURCE_KEYS[number];
export type FinancialMetric = FinancialSourceKey | "grossProfit" | "operatingProfit" | "netProfit" | "cogsRate" | "opRate";
export type FinancialComponent = { label: string; amount: number; count?: number; kind?: "allocation" | "source" | "calculation" };
export type FinancialBreakdown = {
  bySector: Partial<Record<Sector, Record<FinancialSourceKey, FinancialComponent[]>>>;
  totals: Record<FinancialSourceKey, FinancialComponent[]>;
  excluded: FinancialComponent[];
  receivables: FinancialComponent[];
  payables: FinancialComponent[];
};

type Group = { label: string; amount: number; count: number };
const sorted = (entries: Iterable<FinancialComponent>) => Array.from(entries).sort(
  (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.label.localeCompare(b.label, "ko"),
);
const empty = () => ({ revenue: [], cogs: [], sga: [], nonOperating: [] }) as Record<FinancialSourceKey, FinancialComponent[]>;

export function createFinancialBreakdown() {
  const buckets = new Map<Sector, Record<FinancialSourceKey, Map<string, Group>>>();
  const total = new Map<FinancialSourceKey, Map<string, Group>>();
  const excluded = new Map<string, Group>();
  const allocation = new Map<FinancialSourceKey, Map<Sector, number>>();
  const add = (bucket: Map<string, Group>, label: string, amount: number) => {
    const g = bucket.get(label) ?? { label, amount: 0, count: 0 };
    g.amount += amount;
    g.count++;
    bucket.set(label, g);
  };
  return {
    add(sector: Sector, key: FinancialSourceKey, label: string, amount: number) {
      let bucket = buckets.get(sector);
      if (!bucket) {
        bucket = { revenue: new Map(), cogs: new Map(), sga: new Map(), nonOperating: new Map() };
        buckets.set(sector, bucket);
      }
      add(bucket[key], label, amount);
      let all = total.get(key);
      if (!all) { all = new Map(); total.set(key, all); }
      add(all, label, amount);
    },
    exclude(label: string, amount: number) { add(excluded, label, amount); },
    spread(key: FinancialSourceKey, shares: Map<Sector, number>) { allocation.set(key, shares); },
    finish(receivables: FinancialComponent[], payables: FinancialComponent[]): FinancialBreakdown {
      const bySector: FinancialBreakdown["bySector"] = {};
      const totals = empty();
      const sources = new Set<Sector>(Array.from(buckets.keys()).concat(Array.from(allocation.values()).flatMap(shares => Array.from(shares.keys()))));
      for (const sector of Array.from(sources)) {
        const grouped = empty();
        const bucket = buckets.get(sector);
        for (const key of FINANCIAL_SOURCE_KEYS) {
          const shares = allocation.get(key);
          if (sector === "common" && shares) continue;
          grouped[key] = sorted(bucket?.[key].values() ?? []);
          const amount = shares?.get(sector);
          if (amount) grouped[key].push({ label: "공통비에서 배분된 금액", amount, kind: "allocation" });
        }
        bySector[sector] = grouped;
      }
      for (const key of FINANCIAL_SOURCE_KEYS) totals[key] = sorted(total.get(key)?.values() ?? []);
      return { bySector, totals, excluded: sorted(excluded.values()), receivables: sorted(receivables), payables: sorted(payables) };
    },
  };
}

export function financialCalculation(key: FinancialMetric, row: Omit<FinancialStatementLine,"sector"|"label">): { formula: string; items: FinancialComponent[] } | undefined {
  const part = (label: string, amount: number): FinancialComponent => ({ label, amount });
  switch (key) {
    case "grossProfit": return {formula:"매출액 − 매출원가",items:[part("매출액",row.revenue),part("차감 · 매출원가",-row.cogs)]};
    case "operatingProfit": return {formula:"매출총이익 − 판매관리비",items:[part("매출총이익",row.grossProfit),part("차감 · 판매관리비",-row.sga)]};
    case "netProfit": return {formula:"영업이익 − 영업외비용",items:[part("영업이익",row.operatingProfit),part("차감 · 영업외비용",-row.nonOperating)]};
    case "cogsRate": return {formula:"매출원가 ÷ 매출액 × 100",items:[part("분자 · 매출원가",row.cogs),part("분모 · 매출액",row.revenue)]};
    case "opRate": return {formula:"영업이익 ÷ 매출액 × 100",items:[part("분자 · 영업이익",row.operatingProfit),part("분모 · 매출액",row.revenue)]};
    default: return undefined;
  }
}
