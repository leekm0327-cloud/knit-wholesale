// 공통에 적힌 매장 비용을 매장으로 옮기는 화면. 옮긴 뒤의 손익은 재무제표와 같은 방법으로 미리 계산한다.
import type { FinancialStatement, Sector } from "./schema";

/** store: 매장으로, stock: 재고로 두고 이번 달 비용에서 빼기, keep: 공통에 그대로 */
export type CostSide = "store" | "stock" | "keep";
export type CostPool = "cogs" | "sga" | "nonOperating";
export type CostSideGroup = {
  key: string; name: string; category: string; pool: CostPool;
  ids: number[]; amount: number; net: number;        // amount: 장부에 적힌 금액, net: 손익에 잡히는 금액(부가세 제외)
  first: string; last: string;
  sure: boolean;                                     // 매장 비용이 분명한 것. 아니면 대표가 고른다
  reason: string; canStock: boolean;
  next: "auto" | "ask";                              // 매장으로 옮기면 다음부터 저절로 매장으로 들어가는지
};
export type CostSideRest = { category: string; count: number; amount: number };
export type CostSideLines = Pick<FinancialStatement["lines"][number], "sector" | "revenue" | "cogs" | "sga" | "nonOperating">[];
export type CostSides = {
  month: string; from: string; to: string; thisMonth: string;
  groups: CostSideGroup[]; rest: CostSideRest[]; lines: CostSideLines;
  undo: { id: number; at: number; count: number; amount: number } | null;
};
export const STOCK_ITEM = "재료 재고";

export type SideProfit = { store: number; wholesale: number; total: number };
/** 고른 대로 옮겼을 때의 손익. 남은 공통 비용은 재무제표처럼 매출 비율로 나누고, 반올림 차이는 매출이 가장 큰 부문에 둔다. */
export function sideProfit(lines: CostSideLines, moves: { pool: CostPool; net: number; to: CostSide }[] = []): SideProfit {
  const of = (s: Sector) => lines.find((l) => l.sector === s);
  const targets = lines.filter((l) => l.sector !== "common").map((l) => l.sector);
  if (!targets.includes("store")) targets.unshift("store");
  const revenue = (s: Sector) => of(s)?.revenue ?? 0, sum = targets.reduce((n, s) => n + revenue(s), 0);
  const biggest = targets.reduce((a, b) => (revenue(b) > revenue(a) ? b : a), "store" as Sector);
  const profit = new Map<Sector, number>(targets.map((s) => [s, revenue(s)])), add = (s: Sector, n: number) => profit.set(s, (profit.get(s) ?? 0) + n);
  let left = 0;
  for (const pool of ["cogs", "sga", "nonOperating"] as const) {
    for (const s of targets) add(s, -(of(s)?.[pool] ?? 0));
    let common = of("common")?.[pool] ?? 0;
    for (const m of moves) if (m.pool === pool && m.to !== "keep") { common -= m.net; if (m.to === "store") add("store", -m.net); }
    if (sum <= 0) { left -= common; continue; }
    let rest = common;
    for (const s of targets) if (s !== biggest) { const part = Math.round((common * revenue(s)) / sum); add(s, -part); rest -= part; }
    add(biggest, -rest);
  }
  left += of("common")?.revenue ?? 0;
  return { store: profit.get("store") ?? 0, wholesale: profit.get("wholesale") ?? 0, total: Array.from(profit.values()).reduce((a, b) => a + b, 0) + left };
}
