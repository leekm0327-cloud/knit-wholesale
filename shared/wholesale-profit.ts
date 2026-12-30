// 도매 손익 화면. 날짜, 거래처, 상품이 만나는 칸마다 매출과 매입을 두고, 화면에서 원하는 기준으로 묶는다.
export type ProfitCell = {
  customerId: number; customer: string; productKey: string; product: string;
  qty: number; revenue: number;    // 주문. 부가세를 뺀 금액
  bought: number; cost: number;    // 발주. 부가세를 뺀 금액
  unpriced: number;                // 발주에는 있지만 매입가를 아직 정하지 않은 수량
  kg: number; boughtKg: number;    // 원두만 센 무게. boughtKg는 매입가가 있는 것만
};
export type ProfitLine = ProfitCell & { date: string };
export type ProfitEntry = { id: number; date: string; name: string; amount: number };
/** amount는 부가세를 뺀 금액. store: 매장 비용으로 보기로 한 급여와 임대료 */
export type ProfitCost = { category: string; amount: number; store: boolean; entries: ProfitEntry[] };
export type ProfitMonth = { month: string; revenue: number; beans: number; profit: number; partial: boolean; storeInCommon: boolean };
export type WholesaleProfit = {
  from: string; to: string; today: string;
  revenue: number; other: number;  // other: 매출 중 도매 주문이 아니라 기타매출에 도매로 적은 것
  beans: number; lines: ProfitLine[];
  direct: ProfitCost[]; common: ProfitCost[]; commonShare: number; // commonShare: 공통 비용 중 도매가 나눠 낸 금액
  profit: number; months: ProfitMonth[];
  asks: number;                    // 비용 자동 반영에서 대표의 답을 기다리는 건수. 아직 손익에 없다
};
/** beanRevenue, beanCost: 드립백과 잎차를 뺀 원두 금액. kg당 금액을 낼 때 쓴다 */
export type ProfitGroup = Omit<ProfitCell, "customerId" | "customer" | "productKey" | "product"> & { key: string; name: string; beanRevenue: number; beanCost: number; missing: number; cells: ProfitCell[] };

const SUMS = ["qty", "revenue", "bought", "cost", "unpriced", "kg", "boughtKg"] as const;
export const isBean = (c: { kg: number; boughtKg: number }) => c.kg !== 0 || c.boughtKg !== 0;
/** 판 수량보다 매입 기록이 적으면 그만큼 비용이 빠져 이익이 커 보인다. */
export const missingOf = (c: ProfitCell) => Math.max(0, c.qty - c.bought);
/** 매입가가 판매가의 절반도 안 되면 잘못 적었을 수 있다. */
export const cheap = (c: { qty: number; revenue: number; bought: number; cost: number }) =>
  c.qty > 0 && c.bought > 0 && c.cost > 0 && c.cost / c.bought < c.revenue / c.qty / 2;
/** 원두 1kg의 평균 판매가와 매입가. 한쪽이라도 기록이 없으면 남는 돈을 낼 수 없다. */
export function perKg(g: { kg: number; boughtKg: number; beanRevenue: number; beanCost: number }) {
  const price = g.kg > 0 ? g.beanRevenue / g.kg : null, cost = g.boughtKg > 0 ? g.beanCost / g.boughtKg : null;
  return { price, cost, left: price !== null && cost !== null ? price - cost : null };
}

export const SORTS = { left: "남은 돈 많은 순", thin: "kg당 적게 남는 순", revenue: "매출 많은 순", kg: "판매량 많은 순" } as const;
export type Sort = keyof typeof SORTS;
export function groupCells(lines: ProfitCell[], by: "customer" | "product", sort: Sort = "left"): ProfitGroup[] {
  const cells = new Map<string, ProfitCell>(), found = new Map<string, ProfitGroup>();
  // 날짜를 먼저 합친다. 주문과 발주의 날짜가 하루 달라도 매입이 빠진 것으로 보지 않는다.
  for (const l of lines) {
    const key = l.customerId + "|" + l.productKey, c = cells.get(key);
    if (!c) cells.set(key, { ...l }); else for (const k of SUMS) c[k] += l[k];
  }
  for (const c of Array.from(cells.values())) {
    const key = by === "customer" ? String(c.customerId) : c.productKey;
    const g = found.get(key) ?? { key, name: c[by], qty: 0, revenue: 0, bought: 0, cost: 0, unpriced: 0, kg: 0, boughtKg: 0, beanRevenue: 0, beanCost: 0, missing: 0, cells: [] };
    for (const k of SUMS) g[k] += c[k];
    if (isBean(c)) { g.beanRevenue += c.revenue; g.beanCost += c.cost; }
    g.missing += missingOf(c); g.cells.push(c); found.set(key, g);
  }
  const left = (x: { revenue: number; cost: number }) => x.revenue - x.cost, groups = Array.from(found.values());
  for (const g of groups) g.cells.sort((a, b) => left(b) - left(a));
  const score = (g: ProfitGroup) => (sort === "revenue" ? g.revenue : sort === "kg" ? g.kg : sort === "thin" ? -(perKg(g).left ?? Infinity) : left(g));
  return groups.sort((a, b) => score(b) - score(a) || left(b) - left(a));
}

export const BASES = { day: "일별", week: "주별", month: "월별", weekday: "요일별", customer: "거래처별" } as const;
export type Basis = keyof typeof BASES;
export type SalesChart = { series: { name: string; slot: number }[]; buckets: { key: string; label: string; values: number[]; total: number }[] };
export const TOP = 5;
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const weekdayOf = (d: string) => (new Date(d).getUTCDay() + 6) % 7; // 월요일이 0
const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** 상품을 쌓은 막대. 매출이 큰 다섯 상품은 거래처를 골라도 같은 색을 쓰고, 나머지는 '그 밖'으로 모은다. */
export function salesChart(d: { from: string; to: string; lines: ProfitLine[] }, basis: Basis, measure: "revenue" | "qty", customerId = "", productKey = ""): SalesChart {
  const sold = d.lines.filter((l) => l.qty !== 0 || l.revenue !== 0);
  const top = groupCells(sold, "product", "revenue").slice(0, TOP), slot = new Map(top.map((g, i) => [g.key, i]));
  const picked = sold.filter((l) => (!customerId || String(l.customerId) === customerId) && (!productKey || l.productKey === productKey));
  const one = productKey ? picked[0] ?? sold.find((l) => l.productKey === productKey) : undefined;
  const series = one ? [{ name: one.product, slot: slot.get(productKey) ?? TOP }]
    : [...top.map((g, i) => ({ name: g.name, slot: i })), ...(sold.some((l) => !slot.has(l.productKey)) ? [{ name: "그 밖", slot: TOP }] : [])];
  const buckets = new Map<string, SalesChart["buckets"][number]>(), open = (key: string, label: string) => { if (!buckets.has(key)) buckets.set(key, { key, label, values: series.map(() => 0), total: 0 }); };
  const keyOf = (l: ProfitLine) => basis === "customer" ? String(l.customerId) : basis === "month" ? l.date.slice(0, 7) : basis === "weekday" ? String(weekdayOf(l.date)) : basis === "week" ? plus(l.date, -weekdayOf(l.date)) : l.date;
  // 팔지 않은 날도 빈칸으로 둔다.
  if (basis === "weekday") Array.from("월화수목금토일").forEach((w, i) => open(String(i), w));
  else if (basis !== "customer") for (let day = d.from; day <= d.to; day = plus(day, 1)) {
    const key = keyOf({ date: day } as ProfitLine); open(key, basis === "month" ? `${Number(key.slice(5))}월` : basis === "week" ? `${short(key < d.from ? d.from : key)}~${short(plus(key, 6) > d.to ? d.to : plus(key, 6))}` : short(key));
  }
  for (const l of picked) {
    const key = keyOf(l); if (basis === "customer") open(key, l.customer);
    const b = buckets.get(key)!, at = one ? 0 : slot.get(l.productKey) ?? TOP;
    b.values[Math.min(at, series.length - 1)] += l[measure]; b.total += l[measure];
  }
  const list = Array.from(buckets.values());
  return { series, buckets: basis === "customer" ? list.sort((a, b) => b.total - a.total) : list };
}
