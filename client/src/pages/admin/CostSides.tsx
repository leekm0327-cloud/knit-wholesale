import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { errMsg, won, wonNum } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { sideProfit, type CostSide, type CostSideGroup, type CostSides as Data } from "@shared/cost-sides";
import "./owner-overview.css";
import "./online-sales.css";
import "./cost-sides.css";

const API = "/api/admin/cost-sides";
const day = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const monthName = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`;
const step = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const profit = (n: number) => (n < 0 ? <span data-loss>손실 {wonNum(-n)}</span> : <span>이익 {wonNum(n)}</span>);
const dates = (g: CostSideGroup) => (g.first === g.last ? day(g.first) : `${day(g.first)}~${day(g.last)}`) + (g.ids.length > 1 ? ` ${g.ids.length}건` : "");

function Compare({ d, to }: { d: Data; to: (g: CostSideGroup) => CostSide }) {
  const before = sideProfit(d.lines), after = sideProfit(d.lines, d.groups.map((g) => ({ pool: g.pool, net: g.net, to: to(g) })));
  return <table className="ov-table cd-compare"><caption className="sr-only">옮기기 전과 후의 손익</caption>
    <thead><tr><th scope="col">{day(d.from)}~{day(d.to)}</th><th scope="col">지금</th><th scope="col">옮긴 뒤</th></tr></thead>
    <tbody>{([["도매", "wholesale"], ["매장", "store"], ["전체", "total"]] as const).map(([label, k]) =>
      <tr key={k}><th scope="row">{label}</th><td>{profit(before[k])}</td><td><b>{profit(after[k])}</b></td></tr>)}</tbody></table>;
}

function Month({ d, busy, move, undo }: { d: Data; busy: boolean; move: (body: object) => void; undo: (id: number) => void }) {
  const [picked, setPicked] = useState<Record<string, CostSide>>({}), [asking, setAsking] = useState(false);
  const to = (g: CostSideGroup): CostSide => picked[g.key] ?? (g.sure ? "store" : "keep");
  const set = (g: CostSideGroup, side: CostSide) => { setPicked({ ...picked, [g.key]: side }); setAsking(false); };
  const sure = d.groups.filter((g) => g.sure), check = d.groups.filter((g) => !g.sure), chosen = d.groups.filter((g) => to(g) !== "keep");
  const sum = (side: CostSide) => chosen.filter((g) => to(g) === side).reduce((n, g) => n + g.amount, 0), stock = chosen.some((g) => to(g) === "stock");
  const later = chosen.filter((g) => to(g) === "store" && g.next === "auto").length, again = chosen.filter((g) => to(g) === "store").length - later;
  const next = (g: CostSideGroup) => (to(g) !== "store" ? "" : g.next === "auto" ? " · 다음부터 저절로 매장" : " · 다음에도 매번 확인");
  return <>
    <Compare d={d} to={to} />
    <p className="ov-quiet">부가세를 뺀 금액입니다. 매장으로 옮기면 매장과 도매 중 어디 비용인지만 바뀌고 전체 손익은 그대로입니다.{stock ? " 재고로 둔 재료는 이번 달 비용에서 빠져 전체 손익도 달라집니다." : ""}</p>
    {d.groups.length === 0 && <p className="erp-empty">공통에 남은 급여, 임대료, 매장 재료가 없습니다.</p>}
    {sure.length > 0 && <section className="ov-block cd-block" aria-labelledby="cd-sure"><h2 id="cd-sure">매장으로 옮길 비용</h2>
      <ul className="cd-list">{sure.map((g) => <li key={g.key}><label><input type="checkbox" checked={to(g) === "store"} disabled={busy} onChange={(e) => set(g, e.target.checked ? "store" : "keep")} />
        <span><b>{g.name}</b><small>{g.category} · {dates(g)}</small><small>{g.reason}{next(g)}</small></span><em>{wonNum(g.amount)}</em></label></li>)}</ul></section>}
    {check.length > 0 && <section className="ov-block cd-block" aria-labelledby="cd-check"><h2 id="cd-check">확인할 비용</h2>
      <p className="ov-quiet">어디에 쓴 돈인지 분명하지 않아 고르기 전에는 옮기지 않습니다. 아직 쓰지 않은 재료는 재고로 두면 이번 달 비용에서 빠집니다. 재료를 쓰면 쓴 만큼 지출에 직접 적어 주세요.</p>
      <ul className="cd-list">{check.map((g) => <li key={g.key}><div><span><b>{g.name}</b><small>{g.category} · {dates(g)}</small><small>{g.reason}{next(g)}</small></span><em>{wonNum(g.amount)}</em>
        <select aria-label={`${g.name} 옮길 곳`} value={to(g)} disabled={busy} data-picked={to(g) !== "keep" || undefined} onChange={(e) => set(g, e.target.value as CostSide)}>
          <option value="keep">공통에 그대로</option><option value="store">매장으로</option>{g.canStock && <option value="stock">재고로 두기</option>}</select></div></li>)}</ul></section>}
    {d.rest.length > 0 && <details className="cd-rest"><summary>공통에 그대로 두는 비용 {won(d.rest.reduce((n, r) => n + r.amount, 0))}</summary>
      <ul>{d.rest.map((r) => <li key={r.category}><span>{r.category} {r.count}건</span><em>{wonNum(r.amount)}</em></li>)}</ul>
      <p className="ov-quiet">매출 비율대로 매장과 도매가 나눠 냅니다.</p></details>}
    {d.undo && <p className="ov-quiet cd-undo">마지막으로 옮긴 것 {d.undo.count}건 {won(d.undo.amount)} <button type="button" disabled={busy} onClick={() => { if (confirm(`마지막으로 옮긴 ${d.undo!.count}건을 되돌릴까요? 함께 바꾼 자동 분류도 되돌립니다.`)) undo(d.undo!.id); }}>되돌리기</button></p>}
    {chosen.length > 0 && <div className="cd-bar" role="group" aria-label="고른 비용 옮기기">
      <p><b>{[sum("store") !== 0 && `매장으로 ${won(sum("store"))}`, stock && `재고로 ${won(sum("stock"))}`].filter(Boolean).join(" · ")}</b>
        <small>{asking ? `다음부터 ${later}곳은 저절로 매장으로 들어갑니다.${again ? ` ${again}곳은 매번 확인합니다.` : ""}` : `${chosen.length}곳을 골랐습니다`}</small></p>
      <span className="os-acts">{asking ? <><button type="button" disabled={busy} onClick={() => setAsking(false)}>더 볼게요</button>
        <button type="button" data-go disabled={busy} onClick={() => move({ month: d.month, moves: chosen.map((g) => ({ key: g.key, to: to(g), ids: g.ids, amount: g.amount })) })}>{busy ? "옮기는 중…" : "확인했고, 옮기기"}</button></>
        : <button type="button" data-go disabled={busy} onClick={() => setAsking(true)}>옮기기</button>}</span></div>}
  </>;
}

export default function CostSides() {
  const { user } = useAuth(), client = useQueryClient();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const [month, setMonth] = useState(""), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const q = useQuery<Data>({ queryKey: [API, month], enabled: owner, staleTime: 0, gcTime: 0,
    queryFn: async () => (await apiRequest("GET", API + (month ? `?month=${month}` : ""))).json() });
  const send = useMutation({
    mutationFn: async ({ path, body }: { path: string; body: object }) => (await apiRequest("POST", API + path, body)).json() as Promise<{ message: string }>,
    onSuccess: (r) => setNote({ text: r.message }), onError: (e) => setNote({ text: errMsg(e), bad: true }),
    onSettled: async () => { window.scrollTo(0, 0); await client.invalidateQueries(); },
  });
  const d = q.data, go = (n: number) => { setNote(null); setMonth(step(d!.month, n)); };
  return <AdminLayout><div className="flow-page erp-page ov-page cd-page">
    <div className="erp-page-heading"><div><h1>매장 비용 옮기기</h1></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">비용을 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !d ? <p className="erp-empty" role="status">비용을 읽는 중…</p> : <>
        <nav className="cd-month" aria-label="달 고르기"><button type="button" disabled={send.isPending} onClick={() => go(-1)}>이전 달</button><b>{monthName(d.month)}</b>
          <button type="button" disabled={send.isPending || d.month >= d.thisMonth} onClick={() => go(1)}>다음 달</button></nav>
        {note && <p className={note.bad ? "ov-caution" : "cd-note"} role={note.bad ? "alert" : "status"}>{note.text}</p>}
        <Month key={`${d.month}-${q.dataUpdatedAt}`} d={d} busy={send.isPending || q.isFetching} move={(body) => send.mutate({ path: "/move", body })} undo={(id) => send.mutate({ path: "/undo/" + id, body: {} })} />
      </>}
  </div></AdminLayout>;
}
