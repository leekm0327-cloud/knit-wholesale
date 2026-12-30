import { useMemo, useState } from "react";
import { wonNum } from "@/lib/format";
import { BASES, groupCells, salesChart, type Basis, type WholesaleProfit } from "@shared/wholesale-profit";

const MEASURES = { revenue: "매출", qty: "수량" } as const;
type Measure = keyof typeof MEASURES;
/** 눈금이 1, 2, 5로 끝나게 올린다. */
const ceiling = (n: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(n, 1))); return ([1, 2, 5, 10].find((k) => k * p >= n) ?? 10) * p; };
const compact = (n: number) => (n >= 10000 ? wonNum(Math.round(n / 1000) / 10) + "만" : wonNum(n));
const days = (d: { from: string; to: string }) => (Date.parse(d.to) - Date.parse(d.from)) / 86400000 + 1;

export function SalesChart({ d }: { d: WholesaleProfit }) {
  const [basis, setBasis] = useState<Basis>(days(d) <= 14 ? "day" : days(d) <= 120 ? "week" : "month"), [measure, setMeasure] = useState<Measure>("revenue");
  const [customer, setCustomer] = useState(""), [product, setProduct] = useState(""), [held, setHeld] = useState(""), [over, setOver] = useState("");
  const customers = useMemo(() => groupCells(d.lines.filter((l) => l.qty !== 0), "customer", "revenue"), [d]), products = useMemo(() => groupCells(d.lines.filter((l) => l.qty !== 0), "product", "revenue"), [d]);
  // 기간을 바꿔 고른 곳이 사라졌으면 전체로 본다.
  const who = basis !== "customer" && customers.some((g) => g.key === customer) ? customer : "", what = products.some((g) => g.key === product) ? product : "";
  const chart = useMemo(() => salesChart(d, basis, measure, who, what), [d, basis, measure, who, what]);
  const flat = basis === "customer", most = Math.max(...chart.buckets.map((b) => b.values.reduce((n, v) => n + Math.max(0, v), 0)), 1), max = flat ? most : ceiling(most);
  const shown = chart.buckets.find((b) => b.key === (over || held)), unit = measure === "qty" ? "개" : "원", won = measure === "revenue" ? "om-won" : undefined;
  const sum = (i: number) => chart.buckets.reduce((n, b) => n + b.values[i], 0), total = shown?.total ?? chart.buckets.reduce((n, b) => n + b.total, 0);
  const every = Math.ceil(chart.buckets.length / 6);
  const pick = (key: string) => setHeld(held === key ? "" : key);
  const bar = (b: (typeof chart.buckets)[number]) => ({ type: "button" as const, "aria-pressed": held === b.key, "aria-label": `${b.label} ${wonNum(b.total)}${unit}`, "data-on": shown?.key === b.key || undefined,
    onClick: () => pick(b.key), onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setOver(b.key); }, onPointerLeave: () => setOver("") });
  // shortcut: 반품으로 0보다 작아진 상품은 막대를 그리지 않는다. 숫자는 아래 목록과 표에 그대로 나온다.
  const parts = (values: number[]) => chart.series.map((s, i) => values[i] > 0 && <i key={s.name} data-slot={s.slot} style={{ [flat ? "width" : "height"]: `${(values[i] / max) * 100}%` }} />);
  return <section className="ov-block" aria-labelledby="wc-title">
    <h2 id="wc-title">제품별 {MEASURES[measure]}</h2>
    <div className="wc-tools">
      <label>기준<select value={basis} onChange={(e) => { setBasis(e.target.value as Basis); setHeld(""); }}>{Object.entries(BASES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
      <label>볼 것<select value={measure} onChange={(e) => setMeasure(e.target.value as Measure)}><option value="revenue">매출</option><option value="qty">수량</option></select></label>
      {!flat && <label>거래처<select value={who} onChange={(e) => setCustomer(e.target.value)}><option value="">전체 거래처</option>{customers.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}</select></label>}
      <label>제품<select value={what} onChange={(e) => setProduct(e.target.value)}><option value="">전체 제품</option>{products.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}</select></label>
    </div>
    {flat ? <ul className="wc-rows">{chart.buckets.map((b) => <li key={b.key}><button {...bar(b)}><span>{b.label}</span><span className="wc-track">{parts(b.values)}</span><em className={won}>{measure === "revenue" ? compact(b.total) : wonNum(b.total)}</em></button></li>)}</ul>
      : <div className="wc-plot"><div className={"wc-axis " + (won ?? "")} aria-hidden="true"><span>{compact(max)}</span><span>{compact(max / 2)}</span><span>0</span></div>
        <div className="wc-scroll"><div className="wc-cols" style={{ minWidth: chart.buckets.length * 9 }}>{chart.buckets.map((b, i) => <button key={b.key} {...bar(b)}><span className="wc-track">{parts(b.values)}</span>
          <small aria-hidden="true">{i % every === 0 && b.label.split("~")[0]}</small></button>)}</div></div></div>}
    <div className="wc-legend" aria-live="polite"><p><b>{shown ? shown.label : "기간 전체"}</b><em className={won}>{wonNum(total)}{unit}</em></p>
      <ul>{chart.series.map((s, i) => { const v = shown ? shown.values[i] : sum(i); return <li key={s.name} data-none={v === 0 || undefined}><i data-slot={s.slot} aria-hidden="true" /><span>{s.name}</span><em className={won}>{wonNum(v)}</em><small>{total > 0 ? Math.round((v / total) * 100) + "%" : ""}</small></li>; })}</ul></div>
    <p className="ov-quiet">막대를 누르면 그 {flat ? "거래처" : "기간"}의 제품별 {MEASURES[measure]}이 나옵니다.{measure === "qty" && " 원두 1kg 한 봉이 1개입니다."}</p>
    <details className="wc-table"><summary>표로 보기</summary><div><table className="ov-table"><thead><tr><th scope="col">{flat ? "거래처" : "기간"}</th><th scope="col">합계</th>{chart.series.map((s) => <th key={s.name} scope="col">{s.name}</th>)}</tr></thead>
      <tbody>{chart.buckets.filter((b) => b.total !== 0).map((b) => <tr key={b.key}><th scope="row">{b.label}</th><td>{wonNum(b.total)}</td>{b.values.map((v, i) => <td key={i}>{wonNum(v)}</td>)}</tr>)}</tbody></table></div></details>
  </section>;
}
