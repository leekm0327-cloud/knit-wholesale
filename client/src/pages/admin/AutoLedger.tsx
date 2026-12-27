import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { errMsg, won, wonNum } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { COST_SOURCES, LEDGER_START_LIMIT, type AutoLedgerStatus, type CostAction, type CostActionKind, type CostAsk, type CostAutoStatus, type CostPlace, type CostReaderStatus, type CostSource, type JobState, type StoreAutoStatus, type StoreDay } from "@shared/auto-ledger";
import { SECTORS, SECTOR_LABEL } from "@shared/schema";
import "./owner-overview.css";
import "./online-sales.css";
import "./auto-ledger.css";

const API = "/api/admin/auto-ledger";
const day = (ymd: string) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const clock = (h: number, m: number) => `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시${m ? ` ${m}분` : ""}`;
const when = (at: number) => new Date(at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const kindText: Record<CostActionKind, string> = { expense: "지출", personal: "개인 지출", exclude: "비용 아님", link: "이미 적은 지출", draw: "생활비로 가져옴", repay: "대신 낸 돈 돌려받음" };
type Send = (method: string, path: string, body?: object) => void;

function Flow({ name, from, state, on, children }: { name: string; from: string; state: string; on: boolean | "wait"; children?: ReactNode }) {
  return <div className="al-flow"><dt>{name}</dt><dd>{from}</dd><dd data-on={on === true || undefined} data-loss={on === "wait" || undefined}>{state}</dd><dd>{children}</dd></div>;
}
const jobText = (s: JobState) => (!s.enabled ? "꺼짐" : s.lastStatus === "fail" ? "읽지 못함" : "자동");

/** 켜기, 끄기, 시작일, 지금 확인. 매장 매출과 비용이 같은 모양을 쓴다. */
function Job({ id, s, busy, send, extra, body, blocked, warn, children }: {
  id: "store" | "cost"; s: JobState & { running: boolean; checkError: string; today: string }; busy: boolean; send: Send; extra?: ReactNode; body?: object;
  blocked?: string; warn: (from: string) => string; children?: ReactNode;
}) {
  const [from, setFrom] = useState(s.from || (warn(s.today.slice(0, 8) + "01") ? s.today : s.today.slice(0, 8) + "01"));
  const oldest = new Date(Date.parse(s.today) - LEDGER_START_LIMIT * 86400000).toISOString().slice(0, 10), caution = warn(from), off = busy || s.running;
  const error = s.checkError || (s.enabled && s.lastStatus === "fail" ? s.lastMessage : "");
  return <>
    <form className="os-form" onSubmit={(e) => { e.preventDefault(); if (!s.enabled && caution && !confirm(caution + "\n\n계속할까요?")) return; send("PUT", "/" + id, { enabled: true, from, ...body }); }}>
      {extra}
      <label className="os-from"><span>시작일</span><input type="date" required value={from} min={s.from && s.from < oldest ? s.from : oldest} onChange={(e) => setFrom(e.target.value)} /></label>
      <div className="os-acts">
        <button type="submit" disabled={off || !!blocked}>{s.enabled ? "바꾼 내용 저장" : "켜기"}</button>
        {s.enabled && <button type="button" disabled={off} onClick={() => send("PUT", "/" + id, { enabled: false, from: s.from, ...body })}>끄기</button>}
        <button type="button" disabled={off || !!blocked} onClick={() => send("POST", `/${id}/check`, {})}>{s.enabled ? "지금 확인하고 반영" : "먼저 확인만 하기"}</button>
      </div>
    </form>
    {s.running ? <p className="ov-quiet al-line" role="status">읽는 중입니다. 1분쯤 걸립니다.</p>
      : blocked ? <p className="ov-caution">{blocked}</p>
      : error ? <p className="ov-caution" role="alert">{error}</p>
      : <p className="ov-quiet al-line">{s.enabled ? `매일 ${clock(s.hour, s.minute)}에 넣습니다.${s.lastRunAt ? ` ${when(s.lastRunAt)} · ${s.lastMessage}` : ""}` : "켜기 전에는 장부를 바꾸지 않습니다."}</p>}
    {caution && !blocked && <p className="ov-caution">{caution}</p>}
    {children}
  </>;
}

function Store({ s, busy, send }: { s: StoreAutoStatus; busy: boolean; send: Send }) {
  const [all, setAll] = useState(false);
  const read = s.days.filter((d) => d.total !== null), odd = s.days.filter((d) => (s.enabled ? d.differs : d.total !== null && d.ledger !== null && d.total !== d.ledger));
  const act = (d: StoreDay, what: "apply" | "keep") => {
    if (what === "apply" && !confirm(`${day(d.date)} 매장 매출을 ${d.ledger === null ? "없음" : won(d.ledger)}에서 토스포스 금액 ${won(d.total!)}으로 바꿀까요?`)) return;
    send("POST", `/store/${d.date}/${what}`, { total: d.total, ledger: d.ledger });
  };
  return <section className="ov-block" aria-labelledby="al-store"><h2 id="al-store">매장 매출</h2>
    <Job id="store" s={s} busy={busy} send={send} warn={() => ""} blocked={s.connected ? "" : "토스포스 연결 정보가 아직 없습니다. 연결하기 전에는 지금처럼 POS 엑셀을 올려 주세요."}>
      {read.length > 0 && <p className="ov-quiet al-line">{day(read[read.length - 1].date)}부터 {day(read[0].date)}까지 읽음 · 토스포스 {won(read.reduce((n, d) => n + d.total!, 0))} · 장부 {won(read.reduce((n, d) => n + (d.ledger ?? 0), 0))}</p>}
      {odd.length > 0 && <table className="ov-table al-days"><caption className="sr-only">토스포스와 장부 금액이 다른 날</caption>
        <thead><tr><th scope="col">다른 날</th><th scope="col">토스포스</th><th scope="col">장부</th><th scope="col"><span className="sr-only">처리</span></th></tr></thead>
        <tbody>{(all ? odd : odd.slice(0, 7)).map((d) => <tr key={d.date}><th scope="row">{day(d.date)}</th><td>{wonNum(d.total!)}</td><td>{d.ledger === null ? "–" : wonNum(d.ledger)}</td>
          <td>{s.enabled && <span className="os-acts"><button type="button" disabled={busy} onClick={() => act(d, "apply")}>토스포스 금액으로</button><button type="button" disabled={busy} onClick={() => act(d, "keep")}>이대로 두기</button></span>}</td></tr>)}</tbody></table>}
      {odd.length > 7 && <button type="button" className="os-check" onClick={() => setAll(!all)}>{all ? "7일만 보기" : `나머지 ${odd.length - 7}일 보기`}</button>}
    </Job>
  </section>;
}

/** 비용 항목과 부문 고르기. keep이면 고르지 않은 쪽은 바꾸지 않는다. 매장 전용 항목을 고르면 부문도 따라간다. */
export function Pick({ label, value, categories, onChange, keep }: { keep?: boolean; label: string; value: { category: string; sector: string }; categories: CostAutoStatus["categories"]; onChange: (v: { category: string; sector: string }) => void }) {
  return <>
    <select aria-label={`${label} 비용 항목`} value={value.category} onChange={(e) => { const c = categories.find((x) => x.name === e.target.value); onChange({ category: e.target.value, sector: c && c.sector !== "common" ? c.sector : value.sector }); }}>
      <option value="">{keep ? "항목 그대로" : "비용 항목"}</option>{categories.map((c) => <option key={c.name}>{c.name}</option>)}</select>
    <select aria-label={`${label} 부문`} value={value.sector} onChange={(e) => onChange({ ...value, sector: e.target.value })}>{keep && <option value="">부문 그대로</option>}{SECTORS.map((x) => <option key={x} value={x}>{SECTOR_LABEL[x]}</option>)}</select>
  </>;
}

/** 저절로 넣은 것을 가게별로 나누는 곳. 고른 것만 바뀌고 나머지는 그대로다. */
function Place({ p, categories, busy, send }: { p: CostPlace; categories: CostAutoStatus["categories"]; busy: boolean; send: Send }) {
  const [picked, setPicked] = useState<number[]>([]), [to, setTo] = useState({ category: "", sector: "" });
  const ids = picked.filter((id) => p.items.some((i) => i.id === id)), every = ids.length === p.items.length, ordered = p.items.filter((i) => i.supply).map((i) => i.id), unseen = p.items.filter((i) => i.auto).length;
  const sum = p.items.reduce((n, i) => n + (ids.includes(i.id) ? i.amount : 0), 0);
  const go = (kind: "expense" | "personal" | "keep") => { send("POST", "/cost/places/move", { ids, kind, ...(kind === "expense" ? { category: to.category, ...(to.sector ? { sector: to.sector } : {}) } : {}) }); setPicked([]); };
  return <li><details className="al-place"><summary><b>{p.name}</b><span>{won(p.items.reduce((n, i) => n + i.amount, 0))}</span><small>{p.items.length}건 · {unseen ? `아직 안 본 것 ${unseen}건` : "모두 확인함"}{p.ask ? " · 매번 묻기" : ""}{ordered.length ? ` · 발주 기록과 맞음 ${ordered.length}건` : ""}</small></summary>
    <label className="al-keep"><input type="checkbox" checked={every} disabled={busy} onChange={() => setPicked(every ? [] : p.items.map((i) => i.id))} />모두 고르기</label>
    {ordered.length > 0 && <span className="os-acts al-ordered"><button type="button" disabled={busy} onClick={() => setPicked(ordered)}>발주 기록과 맞는 {ordered.length}건 고르기</button></span>}
    <ul className="al-items">{p.items.map((i) => <li key={i.id}><label><input type="checkbox" checked={ids.includes(i.id)} disabled={busy} onChange={() => setPicked(ids.includes(i.id) ? ids.filter((x) => x !== i.id) : [...ids, i.id])} />
      <span>{Number(i.at.slice(4, 6))}월 {Number(i.at.slice(6, 8))}일 {i.at.slice(8, 10)}:{i.at.slice(10, 12)}<small>{i.kind === "personal" ? "개인 지출" : `${i.category} · ${SECTOR_LABEL[i.sector as keyof typeof SECTOR_LABEL] ?? i.sector}`}{i.auto ? "" : " · 확인함"}</small>{i.supply && <small className="al-supply">발주 {i.supply.body.replace(/\s*\n\s*/g, ", ")}{i.supply.destination ? ` · ${i.supply.destination}` : ""}</small>}</span><b>{wonNum(i.amount)}</b></label></li>)}</ul>
    {ids.length > 0 && <div className="al-pick al-move" role="group" aria-label={`${p.name} 고른 것 바꾸기`}><span>{ids.length}건 {won(sum)}</span>
      <Pick label={`${p.name} 고른 것`} value={to} categories={categories} onChange={setTo} keep />
      <span className="os-acts"><button type="button" disabled={busy || !(to.category || to.sector)} onClick={() => go("expense")}>고른 대로 바꾸기</button>
        <button type="button" disabled={busy} onClick={() => go("personal")}>개인 지출로</button><button type="button" disabled={busy} onClick={() => go("keep")}>지금 분류가 맞음</button></span></div>}
    <label className="al-keep"><input type="checkbox" checked={p.ask} disabled={busy} onChange={(e) => send("POST", "/cost/places/ask", { id: p.items[0].id, on: e.target.checked })} />다음부터 저절로 넣지 않고 매번 묻기</label>
  </details></li>;
}
/** 발주 품목으로 본 추천. 묶음을 펼쳐 품목을 보고, 아닌 것은 빼고 한 번에 바꾼다. */
function Suggested({ s, busy, send }: { s: CostAutoStatus; busy: boolean; send: Send }) {
  const [off, setOff] = useState<number[]>([]);
  const rows = s.places.flatMap((p) => p.items.filter((i) => i.suggest).map((i) => ({ ...i, name: p.name, to: i.suggest! })));
  if (!rows.length) return null;
  const on = rows.filter((r) => !off.includes(r.id)), sum = (x: typeof rows) => won(x.reduce((n, r) => n + r.amount, 0));
  const groups = Array.from(new Set(rows.map((r) => `${r.to.category} · ${SECTOR_LABEL[r.to.sector]}`))).map((title) => ({ title, rows: rows.filter((r) => `${r.to.category} · ${SECTOR_LABEL[r.to.sector]}` === title) }));
  return <div className="al-suggest"><h3>추천 분류 {rows.length}건</h3>
    <p className="ov-quiet">직원 발주 품목을 보고 고른 분류와, 부문이 공통으로 잘못 옮겨진 매장 원부자재입니다. 눌러서 확인하고, 아닌 것은 체크를 풀어 주세요. 발주에 ‘팝업’이라고 적힌 것 말고는 매장에서 쓴 것으로 봅니다.</p>
    <ul>{groups.map((g) => { const picked = g.rows.filter((r) => !off.includes(r.id)), moved = g.rows.filter((r) => r.category !== r.to.category || r.sector !== r.to.sector).length;
      return <li key={g.title}><details className="al-place"><summary><b>{g.title}</b><span>{sum(picked)}</span><small>{picked.length}건 · {moved ? `분류 바뀜 ${moved}건` : "지금 분류 그대로"}</small></summary>
        <ul className="al-items">{g.rows.map((r) => <li key={r.id}><label><input type="checkbox" checked={!off.includes(r.id)} disabled={busy} onChange={() => setOff(off.includes(r.id) ? off.filter((x) => x !== r.id) : [...off, r.id])} />
          <span>{r.supply ? r.supply.body.replace(/\s*\n\s*/g, ", ") : r.name}<small>{Number(r.at.slice(4, 6))}월 {Number(r.at.slice(6, 8))}일{r.supply ? ` · ${r.name}` : ""} · 지금 {r.category} {SECTOR_LABEL[r.sector as keyof typeof SECTOR_LABEL] ?? r.sector}</small></span><b>{wonNum(r.amount)}</b></label></li>)}</ul></details></li>; })}</ul>
    <span className="os-acts al-follow"><button type="button" disabled={busy || !on.length} onClick={() => send("POST", "/cost/places/follow", { items: on.map((r) => ({ id: r.id, ...r.to })) })}>추천대로 {on.length}건 바꾸기</button></span></div>;
}
function Places({ s, busy, send }: { s: CostAutoStatus; busy: boolean; send: Send }) {
  const [all, setAll] = useState(false);
  if (!s.places.length) return null;
  return <div className="al-list"><h3>카드로 넣은 것 나누기</h3>
    <p className="ov-quiet">쿠팡처럼 살 때마다 용도가 다른 곳은 여기서 여러 건을 골라 한 번에 바꿀 수 있습니다. 직원 발주 기록과 금액이 같고 날짜가 가까우면 품목을 함께 보여 줍니다.</p>
    <Suggested s={s} busy={busy} send={send} />
    <ul>{(all ? s.places : s.places.slice(0, 8)).map((p) => <Place key={p.name} p={p} categories={s.categories} busy={busy} send={send} />)}</ul>
    {s.places.length > 8 && <button type="button" className="os-check" onClick={() => setAll(!all)}>{all ? "8곳만 보기" : `나머지 ${s.places.length - 8}곳 보기`}</button>}</div>;
}

function Ask({ a, categories, busy, send }: { a: CostAsk; categories: CostAutoStatus["categories"]; busy: boolean; send: Send }) {
  const [to, setTo] = useState<{ category: string; sector: string }>({ category: a.category, sector: a.sector }), [remember, setRemember] = useState(a.remember !== false), [amount, setAmount] = useState("");
  const paid = Number(amount.replace(/\D/g, "")), short = !!a.foreign && !paid, label = `${day(a.date)} ${a.name}`;
  const go = (kind: CostActionKind, more: object = {}) => send("POST", `/cost/${a.source}/${a.id}`, { kind, category: kind === "expense" ? to.category : "", sector: to.sector, remember, seen: a.amount, ...(paid ? { amount: paid } : {}), ...more });
  return <li className="al-ask">
    <div className="al-what"><b>{a.name}</b><span>{a.refund ? "취소 " : ""}{a.foreign ? `${a.amount.toLocaleString("ko-KR")} ${a.foreign}` : won(a.amount)}</span>
      <small>{day(a.date)} · {COST_SOURCES[a.source]} {a.tail} · {a.reason}</small>
      {a.similar && <small>{day(a.similar.date)} {a.similar.memo || a.similar.category} · {a.similar.category}</small>}</div>
    <div className="al-pick">
      {a.foreign && <input inputMode="numeric" aria-label={`${label} 원화 금액`} placeholder="원화 금액" value={paid ? paid.toLocaleString("ko-KR") : ""} onChange={(e) => setAmount(e.target.value)} />}
      <Pick label={label} value={to} categories={categories} onChange={setTo} />
      <span className="os-acts">
        {a.similar && <button type="button" disabled={busy} onClick={() => go("link", { expenseId: a.similar!.id })}>이미 적은 지출</button>}
        <button type="button" disabled={busy || !to.category || short} onClick={() => go("expense")}>지출로 넣기</button>
        <button type="button" disabled={busy} data-hint={a.suggest === "exclude" || undefined} onClick={() => go("exclude")}>비용 아님</button>
        <button type="button" disabled={busy || short} onClick={() => go("personal")}>개인 지출</button>
        {a.source === "bank" && !a.refund && <button type="button" disabled={busy} onClick={() => go("draw")}>생활비로 가져옴</button>}
      </span>
      {a.remember !== null && <label className="al-keep"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />다음부터 이대로</label>}
    </div>
  </li>;
}

function Costs({ s, busy, send }: { s: CostAutoStatus; busy: boolean; send: Send }) {
  const [sources, setSources] = useState<CostSource[]>(s.sources), [all, setAll] = useState(false);
  const shown = all ? s.asks : s.asks.slice(0, 20);
  const warn = (from: string) => {
    const w = s.enabled ? [] : s.written.filter((d) => d.date >= from), n = w.reduce((x, d) => x + d.count, 0);
    return n ? `${day(from)}부터 이미 적은 지출이 ${n}건, ${won(w.reduce((x, d) => x + d.amount, 0))} 있습니다. 금액과 날짜가 같으면 알아서 연결하지만, 급여처럼 여러 건을 합쳐 적었다면 두 번 들어갑니다. 그 뒤로 시작일을 잡아 주세요.` : "";
  };
  return <section className="ov-block" aria-labelledby="al-cost"><h2 id="al-cost">비용</h2>
    <Job key={s.sources.join()} id="cost" s={s} busy={busy} send={send} body={{ sources }} warn={warn} blocked={!s.connected ? "바로빌 통장 연결이 필요합니다. 통장 내역 화면에서 연결해 주세요." : !sources.length ? "통장과 카드 중 하나는 골라 주세요." : ""}
      extra={<fieldset><legend>읽는 곳</legend>{(["bank", "card"] as const).map((x) => <label key={x}>
        <input type="checkbox" checked={sources.includes(x)} onChange={(e) => setSources((["bank", "card"] as const).filter((k) => (k === x ? e.target.checked : sources.includes(k))))} />
        <span>{COST_SOURCES[x]}{x === "card" && s.cards !== null && <small className="al-count">{s.cards}장</small>}</span></label>)}</fieldset>}>
      {sources.includes("card") && !s.cards && <p className="ov-quiet al-line">아직 읽은 카드가 없습니다. 아래에서 카드를 등록해 주세요.</p>}
      {!s.enabled && s.ready.count > 0 && <p className="ov-quiet al-line">켜면 최근 30일 기준 {s.ready.count}건, {won(s.ready.amount)}이 저절로 들어갑니다. 시작일 이후 것만 넣습니다.</p>}
    </Job>
    {s.connected && <Register />}
    {s.asks.length > 0 && <div className="al-list"><h3>정할 것 {s.asks.length}건</h3>
      <p className="ov-quiet">한 번 정하면 같은 곳은 다음부터 저절로 들어갑니다. 쇼핑몰처럼 살 때마다 용도가 다른 곳은 ‘다음부터 이대로’를 꺼 주세요.</p>
      <ul>{shown.map((a) => <Ask key={`${a.source}${a.id}`} a={a} categories={s.categories} busy={busy || s.running} send={send} />)}</ul>
      {s.asks.length > 20 && <button type="button" className="os-check" onClick={() => setAll(!all)}>{all ? "20건만 보기" : `나머지 ${s.asks.length - 20}건 보기`}</button>}</div>}
    <Places s={s} busy={busy || s.running} send={send} />
    {s.recent.length > 0 && <details className="al-done"><summary>최근 처리한 것 {s.recent.length}건</summary>
      <table className="ov-table al-recent"><caption className="sr-only">최근 처리한 비용</caption>
        <thead><tr><th scope="col">내역</th><th scope="col">금액</th><th scope="col">분류</th><th scope="col"><span className="sr-only">되돌리기</span></th></tr></thead>
        <tbody>{s.recent.map((a) => <Done key={a.id} a={a} busy={busy || s.running} send={send} />)}</tbody></table></details>}
  </section>;
}
/** 카드사와 은행 정보는 바로빌 창에서만 적는다. 창은 누른 즉시 열어야 휴대폰에서 막히지 않는다. */
function Register() {
  const open = useMutation({ mutationFn: async ({ source, w }: { source: CostSource; w: Window | null }) => {
    if (!w) throw new Error("새 창이 막혔습니다. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요.");
    w.opener = null;
    try { w.location.href = (await (await apiRequest("POST", `${API}/manage/${source}`, {})).json()).url; } catch (e) { w.close(); throw e; }
  } });
  const go = (source: CostSource) => open.mutate({ source, w: window.open("about:blank", "_blank") });
  return <div className="al-register"><p className="os-acts">
      <button type="button" disabled={open.isPending} onClick={() => go("card")}>카드 등록</button>
      <button type="button" disabled={open.isPending} onClick={() => go("bank")}>통장 추가</button></p>
    <p className="ov-quiet">바로빌 창이 열립니다. 카드는 수집대상을 ‘승인내역’으로 골라 주세요. 등록한 뒤에는 바꿀 수 없습니다. 등록한 카드와 통장마다 바로빌 충전금에서 월 요금이 빠집니다.</p>
    {open.error && <p className="ov-caution" role="alert">{errMsg(open.error)}</p>}</div>;
}
function Done({ a, busy, send }: { a: CostAction; busy: boolean; send: Send }) {
  return <tr><th scope="row">{a.name}<small>{day(a.date)} · {COST_SOURCES[a.source]} {a.tail}</small></th><td>{wonNum(a.amount)}</td>
    <td>{a.category || kindText[a.kind]}<small>{a.kind === "link" ? "이미 적은 지출" : a.auto ? "자동" : "직접 정함"}</small></td>
    <td><span className="os-acts"><button type="button" disabled={busy} aria-label={`${a.name} 되돌리기`} onClick={() => send("POST", `/cost/actions/${a.id}/undo`, {})}>되돌리기</button></span></td></tr>;
}

/** Claude가 비용을 읽을 때 쓰는 열쇠. 원문은 만든 직후 한 번만 보인다. */
function Reader() {
  const path = "/api/admin/cost-reader", qc = useQueryClient(), [copied, setCopied] = useState(false);
  const q = useQuery<CostReaderStatus>({ queryKey: [path], staleTime: 0 });
  const act = useMutation({ mutationFn: async (method: "POST" | "DELETE") => (await apiRequest(method, path)).json() as Promise<CostReaderStatus & { key?: string }>,
    onSuccess: ({ expiresAt, lastReadAt }) => { setCopied(false); qc.setQueryData([path], { expiresAt, lastReadAt }); } });
  const key = act.data?.key, live = !!q.data?.expiresAt;
  const copy = async () => { try { await navigator.clipboard.writeText(key!); setCopied(true); } catch { setCopied(false); } };
  return <section className="ov-block" aria-labelledby="al-reader"><h2 id="al-reader">Claude 읽기 열쇠</h2>
    <p className="ov-quiet al-line">카드 내역, 지출, 직원 발주 기록과 도매 주문, 입금과 미수금, 원두 매입과 지급을 읽기만 합니다. 고치거나 지울 수 없습니다. 카드번호, 급여 받는 사람과 발주한 직원 이름은 보내지 않고, 거래처는 상호만 보냅니다.</p>
    <p className="os-acts al-register">
      <button type="button" disabled={act.isPending} onClick={() => (!live || confirm("새로 만들면 지금 열쇠는 바로 끊깁니다. 계속할까요?")) && act.mutate("POST")}>{live ? "새로 만들기" : "열쇠 만들기"}</button>
      {live && <button type="button" disabled={act.isPending} onClick={() => act.mutate("DELETE")}>끊기</button>}</p>
    {live && <p className="ov-quiet al-line">{when(q.data!.expiresAt!)}에 저절로 끊깁니다. {q.data!.lastReadAt ? `마지막으로 읽은 때는 ${when(q.data!.lastReadAt)}입니다.` : "아직 읽은 적이 없습니다."}</p>}
    {key && <div className="al-key"><code>{key}</code><p className="os-acts"><button type="button" onClick={copy}>{copied ? "복사했습니다" : "복사"}</button></p>
      <p className="ov-caution">이 화면을 벗어나면 다시 볼 수 없습니다. 대화창에는 붙여 넣지 말고 Claude 환경 설정의 네트워크 비밀값에만 넣어 주세요.</p></div>}
    {(act.error || q.error) && <p className="ov-caution" role="alert">{errMsg(act.error || q.error)}</p>}
  </section>;
}

export default function AutoLedger() {
  const { user } = useAuth();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const qc = useQueryClient();
  const q = useQuery<AutoLedgerStatus>({ queryKey: [API], enabled: owner, staleTime: 0, refetchInterval: (x) => (x.state.data?.store.running || x.state.data?.cost.running ? 2000 : false) });
  const change = useMutation({
    mutationFn: async (v: { method: string; path: string; body?: object }) => (await apiRequest(v.method, API + v.path, v.body)).json(),
    onSettled: () => Promise.all([API, "/api/admin/overview", "/api/admin/store-sales", "/api/admin/expenses"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });
  const send: Send = (method, path, body) => change.mutate({ method, path, body });
  const s = q.data;
  return <AdminLayout><div className="flow-page erp-page ov-page al-page">
    <div className="erp-page-heading"><div><h1>매출·비용 자동 반영</h1></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">자동 반영 상태를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !s ? <p className="erp-empty" role="status">불러오는 중…</p> : <>
      <dl className="al-flows" aria-label="매출과 비용이 들어오는 길">
        <Flow name="도매 매출" from="도매사이트 주문" state="자동" on />
        <Flow name="온라인 매출" from="온라인몰, 스마트스토어" state={!s.online.enabled ? "꺼짐" : s.online.failed ? "읽지 못함" : "자동"} on={!s.online.enabled ? false : s.online.failed ? "wait" : true}><Link href="/admin/online-sales">{s.online.enabled ? "보기" : "켜러 가기"}</Link></Flow>
        <Flow name="매장 매출" from="토스포스" state={s.store.connected ? jobText(s.store) : "연결 전"} on={s.store.enabled ? (s.store.lastStatus === "fail" ? "wait" : true) : false}>{s.store.days.some((d) => d.differs) && `다른 날 ${s.store.days.filter((d) => d.differs).length}일`}</Flow>
        <Flow name="원두 원가" from="공장 발주" state="자동" on />
        <Flow name="급여, 임대료, 공과금" from="통장 출금" state={s.cost.sources.includes("bank") ? jobText(s.cost) : "꺼짐"} on={s.cost.enabled && s.cost.sources.includes("bank") ? (s.cost.lastStatus === "fail" ? "wait" : true) : false}>{s.cost.enabled && s.cost.asks.length > 0 && `정할 것 ${s.cost.asks.length}건`}</Flow>
        <Flow name="카드 사용" from="카드 승인내역" state={s.cost.sources.includes("card") ? jobText(s.cost) : "꺼짐"} on={s.cost.enabled && s.cost.sources.includes("card") ? (s.cost.lastStatus === "fail" ? "wait" : true) : false} />
      </dl>
      {change.error && <p className="ov-caution os-error" role="alert">{errMsg(change.error)}</p>}
      <Costs s={s.cost} busy={change.isPending} send={send} />
      <Store s={s.store} busy={change.isPending} send={send} />
      <Reader />
      <p className="ov-quiet al-note">카드대금, 본인 계좌 이체, 공장 지급은 비용으로 넣지 않습니다. 이미 다른 곳에서 잡히기 때문입니다.
        카드 매출 수수료와 판매처 수수료는 입금 전에 빠져 통장에 나오지 않으므로 <Link href="/admin/money">지출</Link>에 직접 적어 주세요. 쿠팡과 Partner 매출은 아직 들어오지 않습니다.</p>
    </>}
  </div></AdminLayout>;
}
