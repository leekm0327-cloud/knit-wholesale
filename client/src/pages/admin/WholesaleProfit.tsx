import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { errMsg, won, wonNum } from "@/lib/format";
import { HideMoney, useHideMoney } from "@/lib/hide-money";
import { apiRequest } from "@/lib/queryClient";
import { SECTORS, SECTOR_LABEL, type Sector } from "@shared/schema";
import { SORTS, cheap, groupCells, isBean, missingOf, perKg, type ProfitCell, type ProfitCost, type ProfitGroup, type Sort, type WholesaleProfit as Data } from "@shared/wholesale-profit";
import { SalesChart } from "./SalesChart";
import "./owner-overview.css";
import "./wholesale-profit.css";

const API = "/api/admin/wholesale-profit";
const day = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const ymd = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
/** n달 떨어진 달의 1일과 말일. 이번 달이면 오늘까지 */
const monthOf = (d: string, n: number, today: string): Range => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + n, end = ymd(y, m + 1, 0); return { from: ymd(y, m, 1), to: end < today ? end : today }; };
type Range = { from: string; to: string };
const same = (a: Range, b: Range) => a.from === b.from && a.to === b.to;
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "");
const total = (costs: ProfitCost[]) => costs.reduce((n, c) => n + c.amount, 0);

/** 매출에서 이익까지 내려가는 한 줄. 안에 볼 것이 있으면 눌러서 펼친다. */
function Step({ label, amount, of, strong, children }: { label: string; amount: number; of: number; strong?: boolean; children?: ReactNode }) {
  const line = <><span>{label}</span><em className="om-won" data-loss={amount < 0 && strong ? true : undefined}>{wonNum(amount)}</em><small>{percent(amount, of)}</small></>;
  return <li data-strong={strong || undefined}>{children ? <details><summary>{line}</summary><div className="wp-inside">{children}</div></details> : <p>{line}</p>}</li>;
}

const sideName = (s: Sector) => (s === "wholesale" ? "도매" : SECTOR_LABEL[s]);
function Costs({ costs, share }: { costs: ProfitCost[]; share?: number }) {
  const client = useQueryClient(), side: Sector = share === undefined ? "wholesale" : "common", [note, setNote] = useState<{ text: string; undo?: number } | null>(null);
  const send = useMutation({
    mutationFn: async ({ path, body }: { path: string; body: object }) => (await apiRequest("POST", "/api/admin/cost-sides" + path, body)).json() as Promise<{ message: string; id?: number }>,
    onSuccess: (r) => setNote({ text: r.message, undo: r.id }), onError: (e) => setNote({ text: errMsg(e) }), onSettled: () => client.invalidateQueries(),
  });
  const change = (e: ProfitCost["entries"][number], to: Sector) => { if (confirm(`${day(e.date)} ${e.name || "이 비용"}을(를) ${sideName(side)}에서 ${sideName(to)}(으)로 바꿀까요?`)) send.mutate({ path: "/one", body: { id: e.id, from: side, to } }); };
  return <>{note && <p className="wp-note" role="status">{note.text} {note.undo && <button type="button" disabled={send.isPending} onClick={() => send.mutate({ path: "/undo/" + note.undo, body: {} })}>되돌리기</button>}</p>}
    <ul>{costs.map((c) => <li key={c.category}><details><summary><span>{c.category} <small>{c.entries.length}건</small></span>
    <em className="om-won">{wonNum(c.amount)}</em>{share !== undefined && <em className="om-won">{wonNum(Math.round(c.amount * share))}</em>}</summary>
    <ul className="wp-entries">{c.entries.map((e) => <li key={e.id}><span>{day(e.date)} {e.name || "적은 내용 없음"}</span><em className="om-won">{wonNum(e.amount)}</em>
      <select aria-label={`${day(e.date)} ${e.name} 구분`} value={side} disabled={send.isPending} onChange={(x) => change(e, x.target.value as Sector)}>{SECTORS.map((s) => <option key={s} value={s}>{sideName(s)}</option>)}</select></li>)}</ul></details></li>)}</ul></>;
}

/** 이익이 실제보다 커 보일 수 있는 이유 */
function warning(c: Pick<ProfitGroup, "qty" | "revenue" | "bought" | "cost" | "unpriced" | "missing">) {
  return [c.missing > 0 && `매입 기록 없음 ${wonNum(c.missing)}개`, c.unpriced > 0 && `매입가 미정 ${wonNum(c.unpriced)}개`, cheap(c) && "매입가가 판매가의 절반보다 낮음"].filter(Boolean).join(", ");
}
const one = (sum: number, qty: number) => (qty > 0 ? wonNum(Math.round(sum / qty)) : "없음");
function Cell({ c, name }: { c: ProfitCell; name: string }) {
  const warn = warning({ ...c, missing: missingOf(c) }), priced = c.bought - c.unpriced;
  return <li><span>{name}<small className="om-won">{c.qty !== 0 && `${wonNum(c.qty)}개 · 판매가 ${one(c.revenue, c.qty)}`}{priced > 0 && ` · 원가 ${one(c.cost, priced)}`}{c.qty > 0 && priced > 0 && ` · 개당 ${wonNum(Math.round(c.revenue / c.qty - c.cost / priced))} 남음`}</small>{warn && <small data-loss>{warn}</small>}</span>
    <em className="om-won">{wonNum(c.revenue - c.cost)}</em><small>{c.cost > 0 ? percent(c.revenue - c.cost, c.revenue) : ""}</small></li>;
}
const round = (n: number | null) => (n === null ? "없음" : wonNum(Math.round(n)));
const weight = (kg: number) => wonNum(Math.round(kg * 10) / 10) + "kg";
function Groups({ cells }: { cells: ProfitCell[] }) {
  const [by, setBy] = useState<"customer" | "product">("customer"), [sort, setSort] = useState<Sort>("left"), other = by === "customer" ? "product" : "customer";
  return <section className="ov-block" aria-labelledby="wp-where">
    <h2 id="wp-where">원가와 마진</h2>
    <div className="wp-tabs"><div role="group" aria-label="묶는 방법">{([["customer", "거래처별"], ["product", "제품별"]] as const).map(([k, label]) =>
      <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div>
      <select aria-label="순서" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></div>
    <p className="ov-quiet">남은 돈은 매출에서 원가(매입)를 뺀 금액이고, 비용은 아직 빼지 않았습니다. 이름을 누르면 {by === "customer" ? "제품" : "거래처"}마다 나눠 보여 줍니다.</p>
    <div className="wp-row wp-row-head" aria-hidden="true"><span>{by === "customer" ? "거래처" : "제품"}</span><span>판매량</span><span>kg당 판매가</span><span>kg당 원가</span><span>kg당 남는 돈</span><span>매출</span><span>남은 돈</span><span>마진율</span></div>
    <ul className="wp-groups">{groupCells(cells, by, sort).map((g) => {
      const warn = warning(g), k = perKg(g), bean = isBean(g);
      return <li key={by + g.key}><details><summary className="wp-row"><b><span>{g.name}</span>{warn && <small data-loss>{warn}</small>}</b>
        <span>{bean ? weight(g.kg) : g.qty ? wonNum(g.qty) + "개" : ""}</span>
        {(["price", "cost", "left"] as const).map((x) => <span key={x} data-kg={x} className="om-won">{bean && <><i>{{ price: "kg당 판매가 ", cost: "원가 ", left: "남는 돈 " }[x]}</i>{round(k[x])}</>}</span>)}
        <span data-kg="revenue" className="om-won"><i>매출 </i>{wonNum(g.revenue)}</span><em className="om-won" data-loss={g.revenue < g.cost || undefined}><span className="sr-only">남은 돈 </span>{wonNum(g.revenue - g.cost)}</em>
        <span data-kg="rate"><span className="sr-only">마진율 </span>{g.cost > 0 ? percent(g.revenue - g.cost, g.revenue) : ""}</span></summary>
        <ul className="wp-entries">{g.cells.map((c) => <Cell key={c.customerId + c.productKey} c={c} name={c[other]} />)}</ul></details></li>;
    })}</ul>
  </section>;
}

/** 원두 1kg을 팔았을 때 판매가에서 이익까지 */
function PerKg({ d, costs }: { d: Data; costs: number }) {
  const beans = groupCells(d.lines.filter(isBean), "product"), sum = (k: "kg" | "boughtKg" | "beanRevenue" | "beanCost") => beans.reduce((n, g) => n + g[k], 0);
  const all = { kg: sum("kg"), boughtKg: sum("boughtKg"), beanRevenue: sum("beanRevenue"), beanCost: sum("beanCost") }, k = perKg(all);
  if (k.price === null || k.cost === null || k.left === null) return null;
  // 비용은 원두와 다른 상품이 매출만큼 나눠 낸다.
  const spent = d.revenue > 0 ? (costs * all.beanRevenue) / d.revenue / all.kg : 0;
  return <section className="ov-block" aria-labelledby="wp-kg"><h2 id="wp-kg">원두 1kg을 팔면</h2>
    <ol className="wp-steps">
      <Step label="평균 판매가" amount={Math.round(k.price)} of={k.price} strong />
      <Step label="− 평균 원가" amount={Math.round(k.cost)} of={k.price} />
      <Step label="kg당 남는 돈" amount={Math.round(k.left)} of={k.price} strong />
      <Step label="− kg당 비용" amount={Math.round(spent)} of={k.price} />
      <Step label="kg당 이익" amount={Math.round(k.left - spent)} of={k.price} strong />
    </ol>
    <p className="ov-quiet">원두 {weight(all.kg)}의 평균이고 드립백과 잎차는 뺐습니다. 비율은 판매가를 100%로 본 것이라, 원가 줄은 원가율이고 남는 돈 줄은 마진율입니다.</p></section>;
}

function Result({ d, pick }: { d: Data; pick: (range: Range) => void }) {
  const left = d.revenue - d.beans, common = total(d.common), share = common ? d.commonShare / common : 0, store = total(d.common.filter((c) => c.store));
  const products = groupCells(d.lines, "product"), missing = products.reduce((n, p) => n + p.missing, 0), unpriced = products.reduce((n, p) => n + p.unpriced, 0), low = products.filter(cheap).length;
  const unsure = [missing > 0 && `매입 기록이 없는 상품 ${wonNum(missing)}개`, unpriced > 0 && `매입가가 미정인 상품 ${wonNum(unpriced)}개`, low > 0 && `매입가가 너무 낮은 상품 ${low}종`].filter(Boolean).join(", ");
  return <>
    <h2 className="sr-only">매출에서 이익까지</h2>
    <ol className="wp-steps wp-first">
      <Step label="매출" amount={d.revenue} of={d.revenue} strong />
      <Step label="− 원가(매입)" amount={d.beans} of={d.revenue} />
      <Step label="원가를 뺀 돈" amount={left} of={d.revenue} strong />
      <Step label="− 도매에만 쓴 비용" amount={total(d.direct)} of={d.revenue}>{d.direct.length > 0 && <Costs costs={d.direct} />}</Step>
      <Step label="− 공통 비용 중 도매 몫" amount={d.commonShare} of={d.revenue}>{d.common.length > 0 && <>
        <p className="ov-quiet">장부에 ‘공통’으로 적힌 비용 <span className="om-won">{won(common)}</span> 가운데 매출 비율인 {percent(d.commonShare, common) || "0%"}를 도매가 냅니다. 왼쪽이 전체 금액, 오른쪽이 도매 몫입니다. 항목을 펼치면 비용마다 구분을 바꿀 수 있습니다.</p>
        <Costs costs={d.common} share={share} /></>}</Step>
      <Step label="도매 이익" amount={d.profit} of={d.revenue} strong />
    </ol>
    <p className="ov-quiet">부가세를 뺀 금액이고 재무제표와 같습니다. 비율은 매출을 100%로 본 것입니다.{d.other !== 0 && <> 매출에는 기타매출에 도매로 적은 <span className="om-won">{won(d.other)}</span>이 들어 있습니다.</>}
      {!same(d, monthOf(d.from, 0, d.today)) && " 임대료나 이자처럼 한 달에 한 번 나가는 비용은 돈이 나간 날에 들어 있어, 달 중간에서 자른 기간은 이익이 크게 달라질 수 있습니다."}</p>
    {(unsure || d.asks > 0 || store > 0) && <ul className="wp-unsure" aria-label="아직 확정되지 않은 것">
      {store > 0 && <li>급여와 임대료 <span className="om-won">{won(store)}</span>이 공통에 남아 있어 도매 이익이 실제보다 작게 보입니다. <Link href="/admin/cost-sides">매장으로 옮기기</Link></li>}
      {unsure && <li>확인할 매입: {unsure}. 도매 이익이 실제보다 크게 보일 수 있습니다. <Link href="/admin/purchases">발주 관리</Link></li>}
      {d.asks > 0 && <li>답을 기다리는 비용 {d.asks}건은 아직 빠져 있습니다. <Link href="/admin/auto-ledger">비용 정하기</Link></li>}
    </ul>}
    {d.lines.length > 0 && <><PerKg d={d} costs={total(d.direct) + d.commonShare} /><SalesChart key={d.from + d.to} d={d} /><Groups cells={d.lines} /></>}
    <section className="ov-block" aria-labelledby="wp-months"><h2 id="wp-months">달마다 비교</h2>
      <table className="ov-table wp-months"><caption className="sr-only">월별 도매 손익</caption>
        <thead><tr><th scope="col">월</th><th scope="col">매출</th><th scope="col">원가를 뺀 돈</th><th scope="col">도매 이익</th></tr></thead>
        <tbody>{d.months.map((m) => <tr key={m.month}><th scope="row"><button type="button" aria-current={same(d, monthOf(m.month + "-01", 0, d.today)) || undefined} onClick={() => pick(monthOf(m.month + "-01", 0, d.today))}>{Number(m.month.slice(5))}월{m.storeInCommon && " *"}</button>{m.partial && <small>오늘까지</small>}</th>
          <td>{wonNum(m.revenue)}</td><td>{wonNum(m.revenue - m.beans)}<small>{percent(m.revenue - m.beans, m.revenue)}</small></td><td data-loss={m.profit < 0 || undefined}>{wonNum(m.profit)}<small>{percent(m.profit, m.revenue)}</small></td></tr>)}</tbody></table>
      {d.months.some((m) => m.storeInCommon) && <p className="ov-quiet">* 급여나 임대료가 공통에 남은 달입니다. 도매 이익은 다른 달과 바로 비교하지 말고 ‘원가를 뺀 돈’으로 비교해 주세요.</p>}
    </section>
  </>;
}

function Period({ d, pick }: { d: Data; pick: (range: Range) => void }) {
  const [draft, setDraft] = useState<Range>({ from: d.from, to: d.to }), { today } = d;
  const wrong = !draft.from || !draft.to ? "" : draft.from > draft.to ? "시작일이 종료일보다 늦습니다." : draft.to > today ? "오늘까지만 고를 수 있습니다." : (Date.parse(draft.to) - Date.parse(draft.from)) / 86400000 > 400 ? "기간은 400일 안에서 골라 주세요." : "";
  const quick: [string, Range][] = [["이번 달", monthOf(today, 0, today)], ["지난달", monthOf(today, -1, today)], ["최근 7일", { from: plus(today, -6), to: today }], ["최근 30일", { from: plus(today, -29), to: today }],
    ["최근 3개월", { from: monthOf(today, -2, today).from, to: today }], ["올해", { from: today.slice(0, 4) + "-01-01", to: today }]];
  // 한 달을 보고 있으면 한 달씩, 아니면 고른 날수만큼 옮긴다.
  const length = (Date.parse(d.to) - Date.parse(d.from)) / 86400000 + 1, whole = same(d, monthOf(d.from, 0, today));
  const move = (n: number): Range => { if (whole) return monthOf(d.from, n, today); const to = plus(d.to, n * length); return { from: plus(d.from, n * length), to: to > today ? today : to }; };
  return <div className="wp-period">
    <div role="group" aria-label="빠른 기간">{quick.map(([label, r], i) => <button key={label} type="button" aria-pressed={i === quick.findIndex((q) => same(d, q[1]))} onClick={() => pick(r)}>{label}</button>)}</div>
    <form onSubmit={(e) => { e.preventDefault(); if (!wrong) pick(draft); }}>
      <input type="date" aria-label="시작일" required max={today} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /><span>~</span>
      <input type="date" aria-label="종료일" required max={today} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
      {!same(draft, d) && <button type="submit" disabled={!!wrong}>이 기간 보기</button>}
    </form>
    {wrong && <p className="ov-caution" role="alert">{wrong}</p>}
    <div><button type="button" onClick={() => pick(move(-1))}>이전 {whole ? "달" : `${length}일`}</button><button type="button" disabled={d.to >= today} onClick={() => pick(move(1))}>다음 {whole ? "달" : `${length}일`}</button></div>
  </div>;
}

export default function WholesaleProfit() {
  const { user } = useAuth(), hide = useHideMoney(), [range, setRange] = useState<Range | null>(null);
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const q = useQuery<Data>({ queryKey: [API, range], enabled: owner, staleTime: 0, placeholderData: (before) => before,
    queryFn: async () => (await apiRequest("GET", API + (range ? `?from=${range.from}&to=${range.to}` : ""))).json() });
  const d = q.data;
  return <AdminLayout><div className="flow-page erp-page ov-page wp-page" data-hide-money={hide.on || undefined}>
    <div className="erp-page-heading"><div><h1>도매 손익</h1></div>{owner && <HideMoney {...hide} />}</div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">도매 손익을 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button>{range && <button onClick={() => setRange(null)}>이번 달 보기</button>}</div>
      : !d ? <p className="erp-empty" role="status">도매 손익을 읽는 중…</p> : <div aria-busy={q.isPlaceholderData}>
        <Period key={d.from + d.to} d={d} pick={setRange} />
        <Result d={d} pick={(r) => { setRange(r); window.scrollTo(0, 0); }} />
      </div>}
  </div></AdminLayout>;
}
