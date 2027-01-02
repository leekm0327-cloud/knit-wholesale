import { useEffect, useState, type FormEvent } from "react";
import { Link, Redirect, useLocation, useRoute } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Wordmark } from "@/components/Logo";
import { localTime } from "@/components/orders/OnlineOrderView";
import { adminModules, adminNavigation } from "@/lib/admin-navigation";
import { useAuth } from "@/lib/auth";
import { errMsg } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { BONUS_FROM, bonusOf, HUB_CHANNELS, HUB_STAGES, hubChannels, type HubAsk, type HubChannel, type HubFile, type HubMonth, type HubOrder, type HubPerson, type HubSource, type HubStage, type OrderHub as Hub } from "@shared/order-hub";
import "./order-hub.css";

const KEY = ["/api/admin/order-hub"], API = KEY[0];
type Data = Hub & { labels: boolean; owner: boolean; rate: number | null };
const load = async (force = false): Promise<Data> => (await apiRequest("GET", API + (force ? "?refresh=1" : ""))).json();
const MENU = [["", "오늘"], ["orders", "주문"], ["flow", "현황"], ["sales", "매출"], ["more", "더보기"]] as const;
const won = (n: number) => Math.round(n).toLocaleString("ko-KR") + "원";
const when = (at: number) => at ? localTime(new Date(at).toISOString()) : "";
const isLate = (x: { due: number | null; stage?: HubStage }, now: number) => x.stage !== "sent" && x.due !== null && x.due < now;
const goods = (o: HubOrder) => o.lines.map((l) => l.qty === null ? l.name : `${l.name} ${l.qty}개`).join(", ");
const urgent = (now: number) => <T extends { due: number | null; at: number; stage?: HubStage }>(a: T, b: T) => Number(isLate(b, now)) - Number(isLate(a, now)) || (a.due ?? Infinity) - (b.due ?? Infinity) || b.at - a.at;
type Filter = { kind: string; channel: string };
const fits = (f: Filter) => (x: { channel: HubChannel }) => (!f.kind || HUB_CHANNELS[x.channel].kind === f.kind) && (!f.channel || x.channel === f.channel);

const Tab = ({ on, onClick, children, n }: { on: boolean; onClick: () => void; children: React.ReactNode; n?: number }) =>
  <button type="button" aria-pressed={on} onClick={onClick}><span>{children}</span>{!!n && <b>{n}</b>}</button>;
const Where = ({ c }: { c: HubChannel }) => <span className="ch">{HUB_CHANNELS[c].name}<small> {HUB_CHANNELS[c].kind}</small></span>;
const State = ({ text, late, stage }: { text: string; late: boolean; stage?: HubStage }) => <span className={`state ${late ? "late" : stage === "sent" ? "done" : stage === "claim" ? "late" : "wait"}`}>{late ? `늦음 · ${text}` : text}</span>;

function Places({ filter, set }: { filter: Filter; set: (f: Filter) => void }) {
  return <>
    <div className="tabs" role="group" aria-label="도매와 소매">{["", "도매", "소매"].map((k) => <Tab key={k} on={filter.kind === k} onClick={() => set({ kind: k, channel: "" })}>{k || "도매·소매 모두"}</Tab>)}</div>
    <div className="tabs" role="group" aria-label="판매처"><Tab on={!filter.channel} onClick={() => set({ ...filter, channel: "" })}>모든 판매처</Tab>
      {hubChannels.filter((c) => !filter.kind || HUB_CHANNELS[c].kind === filter.kind).map((c) => <Tab key={c} on={filter.channel === c} onClick={() => set({ ...filter, channel: c })}>{HUB_CHANNELS[c].name}</Tab>)}</div>
  </>;
}

/** 못 읽은 곳이 있으면 0건으로 오해하지 않게 늘 목록 위에 적는다. */
function Missing({ sources }: { sources: HubSource[] }) {
  const left = sources.filter((s) => s.state !== "ok");
  return left.length ? <p className="note missing">빠진 곳: {left.map((s) => `${HUB_CHANNELS[s.channel].name}(${{ off: "연결 전", wait: "읽는 중", error: s.readAt ? `${when(s.readAt)}에 읽은 내용` : "읽지 못함", ok: "" }[s.state]})`).join(", ")}</p> : null;
}

function Order({ o, now, owner, open, toggle }: { o: HubOrder; now: number; owner: boolean; open: boolean; toggle: () => void }) {
  const late = isLate(o, now), inside = o.href.startsWith("/");
  const go = <>처리 화면 열기</>;
  return <li className="row">
    <button type="button" className="line" aria-expanded={open} onClick={toggle}>
      <Where c={o.channel} /><span className="what">{goods(o)}<small>{[o.client, o.due ? `${when(o.due)}까지` : `${when(o.at)} 들어옴`].filter(Boolean).join(" · ")}</small></span>
      <State text={o.state} late={late} stage={o.stage} /><span className="num">{o.amount === null ? "" : won(o.amount)}</span>
    </button>
    {open && <div className="open"><dl>
      <div><dt>주문번호</dt><dd>{o.no}</dd></div><div><dt>들어온 때</dt><dd>{when(o.at)}</dd></div>
      <div><dt>기한</dt><dd>{o.due ? `${when(o.due)}까지` : "정해진 기한 없음"}</dd></div>{o.client && <div><dt>거래처</dt><dd>{o.client}</dd></div>}
    </dl>
      {owner && <p>{inside ? <Link className="go" href={o.href} onClick={() => sessionStorage.setItem("knit.openOrder", o.id.split(":")[1])}>{go}</Link> : <a className="go" href={o.href} target="_blank" rel="noopener noreferrer">{go}</a>}</p>}
    </div>}
  </li>;
}
function OrderList({ rows, now, owner }: { rows: HubOrder[]; now: number; owner: boolean }) {
  const [open, setOpen] = useState(""), [many, setMany] = useState(100);
  return <><ul>{rows.slice(0, many).map((o) => <Order key={o.id} o={o} now={now} owner={owner} open={open === o.id} toggle={() => setOpen(open === o.id ? "" : o.id)} />)}</ul>
    {rows.length > many && <p><button type="button" className="plain" onClick={() => setMany(many + 100)}>{rows.length - many}건 더 보기</button></p>}</>;
}
const Group = ({ title, n, children }: { title: string; n?: number; children: React.ReactNode }) => <section className="group"><h2>{title}{n !== undefined && <small> {n}</small>}</h2>{children}</section>;
const ViewOnly = ({ owner }: { owner: boolean }) => owner ? null : <p className="note">보기만 하는 화면입니다.</p>;

function Today({ d, owner }: { d: Data; owner: boolean }) {
  const [filter, set] = useState<Filter>({ kind: "", channel: "" }), fit = fits(filter);
  const todo = d.orders.filter((o) => o.stage !== "sent" && fit(o)).sort(urgent(d.now)), asks = d.asks.filter(fit).sort(urgent(d.now));
  const late = [...todo, ...asks].filter((x) => isLate(x, d.now)).length, claims = todo.filter((o) => o.stage === "claim"), send = todo.filter((o) => o.stage !== "claim");
  return <><h1>오늘</h1><p className="lead">처리할 일 {todo.length + asks.length}건{late > 0 && <> · <b>늦은 일 {late}건</b></>}</p><ViewOnly owner={owner} /><Missing sources={d.sources} /><Places filter={filter} set={set} />
    {claims.length > 0 && <Group title="취소·반품" n={claims.length}><OrderList rows={claims} now={d.now} owner={owner} /></Group>}
    {send.length > 0 && <Group title="보낼 주문" n={send.length}><OrderList rows={send} now={d.now} owner={owner} /></Group>}
    {asks.length > 0 && <Group title="답할 문의" n={asks.length}><ul>{asks.map((a) => <Ask key={a.id} a={a} now={d.now} owner={owner} />)}</ul></Group>}
    {!todo.length && !asks.length && <p className="empty">{d.running ? "판매처에서 읽는 중입니다." : "처리할 일이 없습니다."}</p>}</>;
}
const Ask = ({ a, now, owner }: { a: HubAsk; now: number; owner: boolean }) => <li className="row"><div className="line"><Where c={a.channel} />
  <span className="what">{a.title}<small>{a.state} · {when(a.at)}</small></span><State text="답변 전" late={isLate(a, now)} />
  {owner ? <a className="num go" href={a.href} target="_blank" rel="noopener noreferrer" aria-label={`${HUB_CHANNELS[a.channel].name}에서 답하기`}>답하기</a> : <span className="num" />}</div></li>;

const save = (f: HubFile) => {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
};
function Files({ labels }: { labels: boolean }) {
  const [busy, setBusy] = useState(""), [done, setDone] = useState<{ title: string; file: HubFile } | null>(null), [error, setError] = useState("");
  const take = async (path: string, title: string) => {
    setBusy(path); setError(""); setDone(null);
    try { const file = await (await apiRequest("POST", API + path)).json() as HubFile; if (file.count || path === "/file") save(file); setDone({ title, file }); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  };
  return <div className="files"><div><button type="button" className="main" disabled={!!busy} onClick={() => take("/file", "전체 주문 엑셀")}>{busy === "/file" ? "만드는 중" : "전체 주문 엑셀"}</button>
    {labels && <button type="button" disabled={!!busy} onClick={() => take("/labels", "CJ 접수 파일")}>{busy === "/labels" ? "받는 분을 읽는 중" : "CJ 접수 파일"}</button>}</div>
    {labels && <p className="note">CJ 접수 파일에는 매장에서 보낼 주문의 받는 분 정보가 들어 있습니다. 누가 받았는지 활동 로그에 남습니다.</p>}
    <div role="status">{done && <><p>{done.file.count ? `${done.title}에 ${done.file.count}건을 담았습니다.` : done.title === "CJ 접수 파일" ? "지금 매장에서 보낼 주문이 없어 파일을 만들지 않았습니다." : "담을 주문이 없습니다."}</p>{done.file.left.length > 0 && <details open><summary>빠지거나 확인할 것 {done.file.left.length}건</summary><ul>{done.file.left.map((t, i) => <li key={i}>{t}</li>)}</ul></details>}</>}</div>
    {error && <p role="alert" className="late-text">{error}</p>}</div>;
}

type Stage = HubStage | "todo" | "late";
const inStage = (o: HubOrder, s: Stage, now: number) => s === "todo" ? o.stage !== "sent" : s === "late" ? isLate(o, now) : o.stage === s;
function Orders({ d, owner, stage, setStage, filter, setFilter }: { d: Data; owner: boolean; stage: Stage; setStage: (s: Stage) => void; filter: Filter; setFilter: (f: Filter) => void }) {
  const [q, setQ] = useState(""), base = d.orders.filter(fits(filter)), word = q.trim().toLowerCase();
  const rows = base.filter((o) => inStage(o, stage, d.now) && `${o.no} ${goods(o)} ${o.client ?? ""}`.toLowerCase().includes(word)).sort(stage === "sent" ? (a, b) => b.at - a.at : urgent(d.now));
  return <><h1>주문</h1><p className="lead">도매와 소매 주문을 한 목록에서 봅니다.</p><ViewOnly owner={owner} /><Missing sources={d.sources} /><Files labels={d.labels} />
    <div className="bar"><div className="tabs" role="group" aria-label="처리 상태">{(["todo", "new", "ready", "claim", "late", "sent"] as Stage[]).map((s) => <Tab key={s} on={stage === s} onClick={() => setStage(s)} n={s === "sent" ? 0 : base.filter((o) => inStage(o, s, d.now)).length}>{s === "todo" ? "처리 전" : s === "late" ? "늦음" : HUB_STAGES[s]}</Tab>)}</div>
      <label className="find">주문번호, 상품, 거래처 찾기<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    <Places filter={filter} set={setFilter} />
    <section className="group tight">{rows.length ? <OrderList key={stage + filter.kind + filter.channel} rows={rows} now={d.now} owner={owner} /> : <p className="empty">여기에는 주문이 없습니다.</p>}</section>
    {stage === "sent" && <p className="note">공식몰과 스마트스토어는 최근 30일, 도매와 쿠팡은 지난달 1일 이후 주문입니다.</p>}</>;
}

function Flow({ d, owner, show }: { d: Data; owner: boolean; show: (s: Stage, channel: string) => void }) {
  const count = (s: Stage, c?: HubChannel) => d.orders.filter((o) => (!c || o.channel === c) && inStage(o, s, d.now)).length;
  const label: Record<HubSource["state"], string> = { ok: "", wait: "읽는 중", off: "연결 전", error: "읽지 못함" };
  return <><h1>현황</h1><p className="lead">주문이 어디까지 왔는지 한눈에 봅니다.</p><ViewOnly owner={owner} /><Missing sources={d.sources} />
    <Group title="주문 흐름"><ol className="flow">{([["new", "들어옴", "판매처마다 발주 확인"], ["ready", "보낼 준비", "송장 입력, 로스터리 출고"], ["sent", "보냄", ""], ["claim", "취소·반품", "환불은 대표가 승인"]] as const).map(([s, name, hand]) =>
      <li key={s}><button type="button" onClick={() => show(s, "")}><span>{name}</span><b>{count(s)}</b></button>{hand && <small>사람이 하는 일: {hand}</small>}</li>)}</ol></Group>
    <Group title="판매처별 주문"><table><thead><tr><th scope="col">판매처</th>{["새 주문", "보낼 주문", "취소·반품", "늦음"].map((t) => <th scope="col" key={t}>{t}</th>)}</tr></thead><tbody>
      {d.sources.map((s) => <tr key={s.channel}><th scope="row"><Where c={s.channel} /></th>{s.state === "off" || (s.state !== "ok" && !s.readAt) ? <td colSpan={4} className="off">{label[s.state]}</td>
        : (["new", "ready", "claim", "late"] as Stage[]).map((t) => { const n = count(t, s.channel); return <td key={t}>{n ? <button type="button" className={t === "late" ? "late-text" : ""} aria-label={`${HUB_CHANNELS[s.channel].name} ${t === "late" ? "늦음" : HUB_STAGES[t as HubStage]} ${n}건 보기`} onClick={() => show(t, s.channel)}>{n}</button> : <span className="zero">0</span>}</td>; })}</tr>)}</tbody></table></Group>
    <Group title="판매처 연결"><ul className="links">{d.sources.map((s) => <li key={s.channel}>{HUB_CHANNELS[s.channel].name}<small className={s.state === "error" ? "late-text" : ""}>{[label[s.state], s.message, s.readAt && s.state !== "off" ? `${when(s.readAt)} 확인` : ""].filter(Boolean).join(" · ")}</small></li>)}</ul></Group></>;
}

const monthName = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월`;
/** 계약 내용이라 비율은 코드에 두지 않고 대표가 넣는다. */
function Rate({ now }: { now: number | null }) {
  const cache = useQueryClient(), [value, setValue] = useState(now === null ? "" : String(now)), [error, setError] = useState("");
  const save = async (e: FormEvent) => { e.preventDefault(); setError(""); try { await apiRequest("PUT", API + "/rate", { rate: Number(value) }); await cache.invalidateQueries({ queryKey: KEY }); } catch (x) { setError(errMsg(x)); } };
  return <form className="rate" onSubmit={save}><label>성과금 비율(%)<input type="number" min="0.1" max="100" step="0.1" required value={value} onChange={(e) => setValue(e.target.value)} /></label><button type="submit" >저장</button>{error && <p className="late-text" role="alert">{error}</p>}</form>;
}
function Sales({ d }: { d: Data }) {
  const [at, setAt] = useState(0), m: HubMonth = d.months[at], known = m.sales.filter((s) => s.total !== null), total = known.reduce((n, s) => n + s.total!, 0);
  const net = m.tea.reduce((n, t) => n + t.net, 0), unknown = m.tea.reduce((n, t) => n + t.unknown, 0);
  return <><h1>매출</h1><p className="lead">모든 판매처의 매출과 테니타 성과금 근거입니다.</p>
    <div className="tabs" role="group" aria-label="기간">{d.months.map((x, i) => <Tab key={x.month} on={i === at} onClick={() => setAt(i)}>{monthName(x.month)}</Tab>)}</div>
    <Group title="판매처별 매출"><ul>{m.sales.map((s) => <li className="row sale" key={s.channel}><Where c={s.channel} /><span>{s.total === null ? "" : `주문 ${s.count}건`}{s.note && <small>{s.note}</small>}</span><span className="num">{s.total === null ? <span className="zero">아직 없음</span> : won(s.total)}</span></li>)}
      <li className="row sale total"><span className="ch">읽은 곳 합계</span><span>{known.length}곳</span><span className="num">{won(total)}</span></li></ul>
      <p className="note">부가세와 배송비가 들어간 금액입니다. 취소와 반품은 뺐습니다. 매장 판매와 무료 샘플은 들어 있지 않습니다.</p></Group>
    <Group title="테니타 성과금 근거">{m.month < BONUS_FROM ? <p className="empty">2027년 1월 판매분부터 셉니다.</p> : <>
      <dl><div><dt>테니타 상품 매출</dt><dd>{won(net)}</dd></div>{d.rate === null ? <div><dt>예상 금액</dt><dd>비율을 넣으면 계산합니다.</dd></div> : <div><dt>{d.rate}% 예상 금액</dt><dd><strong>{won(bonusOf(net, d.rate))}</strong></dd></div>}<div><dt>확정 금액</dt><dd>아직 계산할 수 없음<small>납품은 입금된 달, 온라인은 구매가 확정된 달로 나눠야 하는데 주문마다 그 날짜가 아직 기록되지 않습니다.</small></dd></div></dl>
      {d.owner && <Rate now={d.rate} />}
      {m.tea.length ? <ul>{m.tea.map((t) => <li className="row sale" key={t.channel + t.name}><Where c={t.channel} /><span>{t.name}<small>주문 {t.count}건{t.unknown > 0 && `, 금액 확인 필요 ${t.unknown}건`}</small></span><span className="num">{t.unknown === t.count ? "확인 필요" : won(t.net)}</span></li>)}</ul> : <p className="empty">테니타 상품 주문이 없습니다.</p>}
      <p className="note">판매처가 아니라 상품으로 나눕니다. 어느 곳에서 팔려도 테니타 상품이면 여기에 들어갑니다. 부가세, 배송비, 할인은 뺐습니다.{unknown > 0 && ` 금액을 상품별로 나눌 수 없는 ${unknown}건은 합계에서 뺐습니다.`} 스마트스토어와 공식몰은 최근 30일 주문만 셉니다. 쿠팡 로켓그로스의 반품은 늦게 빠지거나 빠지지 않을 수 있습니다.</p></>}</Group></>;
}

// 단가, 입금, 매입은 대표만 본다. 여기서 감출 뿐이고 지금 화면의 권한은 그대로다.
const moneyPaths = ["/admin/transactions", "/admin/purchases", "/admin/suppliers", "/admin/quotes", "/admin/offer-list", "/admin/products"];
function More({ owner }: { owner: boolean }) {
  const items = adminNavigation.filter((i) => owner || (!i.owner && i.group !== "finance" && !moneyPaths.includes(i.path)));
  return <><h1>더보기</h1><p className="lead">지금 쓰는 관리 메뉴 {items.length}개가 그대로 열립니다.</p>{owner && <People />}
    {adminModules.map((m) => { const own = items.filter((i) => i.group === m.id); return own.length > 0 && <Group key={m.id} title={m.label}><ul className="links">{own.map((i) => <li key={i.path}><Link href={i.path}>{i.label}</Link></li>)}</ul></Group>; })}</>;
}
function People() {
  const cache = useQueryClient(), key = [API + "/people"], [error, setError] = useState("");
  const { data } = useQuery<HubPerson[]>({ queryKey: key, queryFn: async () => (await apiRequest("GET", key[0])).json() });
  const set = async (id: number, allowed: boolean) => { setError(""); try { cache.setQueryData(key, await (await apiRequest("PUT", key[0], { id, allowed })).json()); } catch (e) { setError(errMsg(e)); } };
  return <Group title="CJ 접수 파일을 받을 사람"><p className="note">받는 분의 이름, 전화번호, 주소가 들어 있는 파일입니다. 대표는 항상 받을 수 있습니다.</p>
    {data?.map((p) => <label className="person" key={p.id}><input type="checkbox" checked={p.allowed} onChange={(e) => set(p.id, e.target.checked)} />{p.name}</label>)}{data?.length === 0 && <p className="empty">등록된 매니저가 없습니다.</p>}{error && <p role="alert" className="late-text">{error}</p>}</Group>;
}

export default function OrderHub() {
  const { user, isLoading, authUnknown, logout } = useAuth(), [, go] = useLocation(), [, params] = useRoute("/admin/next/:view?"), view = params?.view ?? "", cache = useQueryClient();
  const admin = user?.role === "admin", owner = admin && user.adminRole === "owner";
  const [stage, setStage] = useState<Stage>("todo"), [filter, setFilter] = useState<Filter>({ kind: "", channel: "" }), [forcing, setForcing] = useState(false);
  const { data: d, error } = useQuery<Data>({ queryKey: KEY, queryFn: () => load(), enabled: admin, staleTime: 0, refetchInterval: (q) => q.state.data?.running ? 3000 : 5 * 60000 });
  useEffect(() => { window.scrollTo(0, 0); document.title = "니트커피 본사"; }, [view]);
  if (isLoading || authUnknown) return <div className="hub"><p className="empty" role="status">불러오는 중입니다.</p></div>;
  if (!admin) return <Redirect to="/admin/login" />;
  if (!MENU.some(([v]) => v === view)) return <Redirect to="/admin/next" />;
  const refresh = async () => { setForcing(true); try { cache.setQueryData(KEY, await load(true)); } catch { /* 아래 안내에 나온다 */ } finally { setForcing(false); } };
  const show = (s: Stage, channel: string) => { setStage(s); setFilter({ kind: "", channel }); go("/admin/next/orders"); };
  return <div className="hub">
    <header><Link href="/admin/next" className="brand"><Wordmark />본사</Link>
      <nav aria-label="본사 메뉴">{MENU.map(([v, name]) => <Link key={v} href={"/admin/next" + (v && "/" + v)} aria-current={view === v ? "page" : undefined}><span>{name}</span></Link>)}</nav></header>
    <main>
      <div className="checked"><span role="status">{d ? d.running ? "판매처에서 읽는 중" : `${when(d.now)} 확인` : ""}</span><button type="button" className="plain" disabled={forcing || d?.running} onClick={refresh}>다시 읽기</button></div>
      {error && <p role="alert" className="late-text">{d ? "새로 읽지 못해 앞서 읽은 내용을 보여 줍니다. " : ""}{errMsg(error)}</p>}
      {view === "more" ? <More owner={!!owner} /> : !d ? !error && <p className="empty" role="status">주문을 모으는 중입니다.</p>
        : view === "orders" ? <Orders d={d} owner={!!owner} stage={stage} setStage={setStage} filter={filter} setFilter={setFilter} />
        : view === "flow" ? <Flow d={d} owner={!!owner} show={show} /> : view === "sales" ? <Sales d={d} /> : <Today d={d} owner={!!owner} />}
    </main>
    <footer><span>{user.managerName} · {owner ? "대표" : "매니저"}</span><button type="button" className="plain" onClick={async () => { await logout(); go("/admin/login"); }}>로그아웃</button></footer>
  </div>;
}
