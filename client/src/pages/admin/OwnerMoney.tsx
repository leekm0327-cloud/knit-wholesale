import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { errMsg, won } from "@/lib/format";
import { HideMoney, useHideMoney } from "@/lib/hide-money";
import { apiRequest } from "@/lib/queryClient";
import { COST_SOURCES, type CostActionKind } from "@shared/auto-ledger";
import { moneyLeft, UNSORTED, type OwnerEntry, type OwnerMoney as Money } from "@shared/owner-money";
import { Pick } from "./AutoLedger";
import "./owner-overview.css";
import "./owner-money.css";

const API = "/api/admin/owner-money";
const day = (ymd: string) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const monthPlus = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
type Send = (method: string, path: string, body?: object) => void;
type Ask = Money["asks"][number];
const Won = ({ n }: { n: number }) => <span className="om-won">{won(n)}</span>;

/** 이름과 금액 한 줄. 내역이 있으면 눌러서 펼친다. */
function Fold({ label, amount, children }: { label: string; amount: number; children?: ReactNode }) {
  return children ? <details className="om-fold"><summary><span>{label}<ChevronDown size={14} aria-hidden="true" /></span><Won n={amount} /></summary>{children}</details>
    : <p className="om-row"><span>{label}</span><Won n={amount} /></p>;
}
const Item = ({ date, name, amount, children }: { date: string; name: string; amount: number; children?: ReactNode }) =>
  <li><time dateTime={date}>{day(date)}</time><span>{name || "이름 없음"}</span><Won n={amount} />{children && <div className="om-acts">{children}</div>}</li>;

function Question({ a, d, busy, send }: { a: Ask; d: Money; busy: boolean; send: Send }) {
  const [to, setTo] = useState<{ category: string; sector: string } | null>(null), [paid, setPaid] = useState("");
  const krw = Number(paid.replace(/\D/g, "")), short = !!a.foreign && !krw;
  // 본인 이체는 그때마다 뜻이 달라 기억하지 않는다. 가게는 다음부터 그대로 넣는다.
  const go = (kind: CostActionKind, more: object = {}) => send("POST", `/asks/${a.source}/${a.id}`, { kind, seen: a.amount, remember: kind === "personal" && a.source === "card" && a.remember !== false, ...(krw ? { amount: krw } : {}), ...more });
  const options: [string, string, () => void][] = [
    ...(a.source === "bank" ? [["생활비로 가져옴", "회사 이익 그대로", () => go("draw")]] as [string, string, () => void][] : []),
    ...(a.repayable ? [["대신 낸 돈 돌려받음", "받을 돈에서 뺌", () => go("repay")]] as [string, string, () => void][] : []),
    ...(a.source === "bank" ? [["회사 돈을 옮겨 둠", "양쪽 다 그대로", () => go("exclude")]] as [string, string, () => void][]
      : [["개인으로 씀", "내 생활비에 넣음", () => go("personal")]] as [string, string, () => void][]),
    ["사업 비용", "회사 이익에서 뺌", () => setTo(to ? null : { category: a.category, sector: a.sector })],
  ];
  return <li className="om-ask">
    <p className="om-what"><b>{a.name}</b><b className="om-won">{a.refund ? "취소 " : ""}{a.foreign ? `${a.amount.toLocaleString("ko-KR")} ${a.foreign}` : won(a.amount)}</b></p>
    <p className="ov-quiet">{day(a.date)}, {COST_SOURCES[a.source]} {a.tail}{a.similar ? `. 같은 금액의 지출이 ${day(a.similar.date)}에 있습니다` : ""}</p>
    {a.foreign && <label className="om-field"><span>청구된 원화 금액</span><input inputMode="numeric" value={krw ? krw.toLocaleString("ko-KR") : ""} onChange={(e) => setPaid(e.target.value)} /></label>}
    {options.map(([label, effect, act]) => <button key={label} type="button" className="om-option" disabled={busy || short} aria-expanded={label === "사업 비용" ? !!to : undefined} onClick={act}><span>{label}</span><small>{effect}</small></button>)}
    {to && <div className="om-pick"><Pick label={a.name} value={to} categories={d.costCategories} onChange={setTo} /><button type="button" disabled={busy || short || !to.category} onClick={() => go("expense", to)}>비용으로 넣기</button></div>}
  </li>;
}

function Entry({ e, d, busy, send }: { e: OwnerEntry; d: Money; busy: boolean; send: Send }) {
  const [to, setTo] = useState<{ category: string; sector: string } | null>(null);
  return <Item date={e.date} name={e.name} amount={e.amount}>
    <select aria-label={`${day(e.date)} ${e.name} 분류`} value={e.categoryId} disabled={busy} onChange={(x) => send("PUT", `/entries/${e.id}/category`, { categoryId: Number(x.target.value) })}>
      {!d.categories.some((c) => c.id === e.categoryId) && <option value={e.categoryId}>분류 없음</option>}
      {d.categories.map((c) => <option key={c.id} value={c.id}>{c.name === UNSORTED ? "아직 안 나눔" : c.name}</option>)}</select>
    {e.company ? <small>회사 돈으로 냄</small> : <>
      {e.amount > 0 && <button type="button" disabled={busy} aria-expanded={!!to} onClick={() => setTo(to ? null : { category: "", sector: "common" })}>회사 비용이었음</button>}
      <button type="button" disabled={busy} onClick={() => confirm(`${e.name || "이 내역"} ${won(e.amount)}을 지울까요?`) && send("DELETE", `/entries/${e.id}`)}>지우기</button></>}
    {to && <div className="om-pick"><Pick label={e.name} value={to} categories={d.costCategories} onChange={setTo} /><button type="button" disabled={busy || !to.category} onClick={() => send("POST", "/fronts", { ledgerId: e.id, ...to })}>대신 낸 돈으로 넣기</button></div>}
  </Item>;
}

function Add({ d, busy, send, done }: { d: Money; busy: boolean; send: Send; done: number }) {
  const start = d.categories.find((c) => c.name !== UNSORTED)?.id ?? 0;
  const [form, setForm] = useState({ amount: "", name: "", categoryId: start, date: d.month === d.today.slice(0, 7) ? d.today : d.month + "-01" }), [seen, setSeen] = useState(done);
  if (seen !== done) { setSeen(done); setForm({ ...form, amount: "", name: "" }); }
  const amount = Number(form.amount.replace(/\D/g, ""));
  return <form className="om-add" onSubmit={(e) => { e.preventDefault(); if (amount) send("POST", "/entries", { ...form, amount }); }}>
    <label className="om-field"><span>금액</span><input id="om-amount" required inputMode="numeric" placeholder="12,000" value={amount ? amount.toLocaleString("ko-KR") : ""} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
    <label className="om-field"><span>어디에</span><input id="om-name" maxLength={100} placeholder="점심" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
    <label className="om-field"><span>분류</span><select id="om-cat" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })}>{d.categories.filter((c) => c.name !== UNSORTED).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="om-field"><span>날짜</span><input id="om-date" type="date" required max={d.today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
    <button type="submit" disabled={busy || !amount}>적기</button>
  </form>;
}

function Board({ d, busy, send, done, note }: { d: Money; busy: boolean; send: Send; done: number; note: ReactNode }) {
  const income = d.taken + d.other > 0, current = d.month === d.today.slice(0, 7), left = moneyLeft(d);
  const groups = Array.from(new Set(d.entries.map((e) => e.categoryId))).map((id) => { const items = d.entries.filter((e) => e.categoryId === id), name = d.categories.find((c) => c.id === id)?.name ?? "분류 없음";
    return { id, name: name === UNSORTED ? "아직 안 나눔" : name, items, amount: items.reduce((n, e) => n + e.amount, 0) }; }).sort((a, b) => b.amount - a.amount);
  const top = Math.max(1, ...groups.map((g) => g.amount)), diff = d.previousSpent === null ? 0 : d.spent - d.previousSpent;
  const open = d.fronts.filter((f) => !f.repaid), sum = (x: { amount: number }[]) => x.reduce((n, f) => n + f.amount, 0);
  return <>
    <section className="om-top" aria-label="이 달 요약">
      <h2>{!income ? "쓴 돈" : left < 0 ? "들어온 돈보다 더 쓴 돈" : "남은 돈"}</h2>
      <p className="om-big"><Won n={income ? Math.abs(left) : d.spent} /></p>
      {d.previousSpent !== null && <p className="ov-quiet">생활비가 지난달{current ? " 같은 날까지" : ""}보다 {diff === 0 ? "같습니다" : <><Won n={Math.abs(diff)} /> {diff > 0 ? "많습니다" : "적습니다"}</>}</p>}
      <div className="om-sums">
        <Fold label="회사에서 가져온 돈" amount={d.taken}>{d.takenList.length > 0 && <ul className="om-items">{d.takenList.map((t) => <Item key={t.actionId} {...t}>
          <small>{t.kind === "draw" ? "생활비 이체" : "회사 돈으로 쓴 개인 지출"}</small><button type="button" disabled={busy} onClick={() => send("POST", `/actions/${t.actionId}/undo`)}>다시 고르기</button></Item>)}</ul>}</Fold>
        {d.other > 0 && <Fold label="그 밖에 들어온 돈" amount={d.other}><ul className="om-items">{d.incomes.map((i) => <Item key={i.id} {...i} />)}</ul></Fold>}
        <Fold label="생활비로 쓴 돈" amount={d.spent} />
        {d.fronts.length > 0 && <Fold label={open.length ? "회사에서 돌려받을 돈" : "회사 대신 낸 돈, 모두 돌려받음"} amount={open.length ? sum(open) : sum(d.fronts)}><ul className="om-items">{d.fronts.map((f) => <Item key={f.id} {...f}>
          <small>{f.category}{f.repaid ? ", 돌려받음" : ""}</small><button type="button" disabled={busy} onClick={() => send("PUT", `/fronts/${f.id}/repaid`, { on: !f.repaid })}>{f.repaid ? "아직 못 받음" : "돌려받음"}</button>
          {!f.repaid && <button type="button" disabled={busy} onClick={() => send("DELETE", `/fronts/${f.id}`)}>생활비였음</button>}</Item>)}</ul></Fold>}
      </div>
    </section>
    <div className="om-note" role="status">{note}</div>
    <div className="om-cols">
      <div>
        {(d.asks.length > 0 || d.booked.length > 0) && <section><h2>어떤 돈인지 골라 주세요 <span data-loss>{d.asks.length + d.booked.length}건</span></h2>
          <ul>{d.asks.map((a) => <Question key={a.source + a.id} a={a} d={d} busy={busy} send={send} />)}
            {d.booked.map((b) => <li key={b.actionId} className="om-ask"><p className="om-what"><b>{b.name}</b><b className="om-won">{won(b.amount)}</b></p>
              <p className="ov-quiet">{day(b.date)}, 지금은 사업 비용으로 들어가 있습니다. 비용이 맞으면 그대로 두세요.</p>
              <button type="button" className="om-option" disabled={busy} onClick={() => send("POST", `/actions/${b.actionId}/undo`)}><span>비용에서 빼고 다시 고르기</span></button></li>)}</ul></section>}
        {d.otherAsks > 0 && <p className="om-link"><Link href="/admin/auto-ledger">정하지 않은 회사 비용 {d.otherAsks}건</Link></p>}
        <section><h2>직접 적기</h2><Add key={d.month} d={d} busy={busy} send={send} done={done} />
          <p className="om-link">개인 카드 내역은 <Link href="/admin/expense-import">파일로 한꺼번에 올릴 수 있습니다</Link></p></section>
      </div>
      <section><h2>어디에 썼나</h2>
        {!groups.length ? <p className="ov-quiet om-empty">아직 적은 생활비가 없습니다.</p>
          : <>{groups.map((g) => <details key={g.id} className="om-cat"><summary><span>{g.name}<ChevronDown size={14} aria-hidden="true" /></span><Won n={g.amount} /><i aria-hidden="true" style={{ width: `${Math.max(0, g.amount) / top * 100}%` }} /></summary>
            <ul className="om-items">{g.items.map((e) => <Entry key={e.id} e={e} d={d} busy={busy} send={send} />)}</ul></details>)}
            <p className="ov-quiet om-empty">분류를 바꾸면 같은 가게는 다음부터 그 분류로 들어갑니다.</p></>}
      </section>
    </div>
  </>;
}

export default function OwnerMoney() {
  const { user } = useAuth(), qc = useQueryClient(), hide = useHideMoney();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const [month, setMonth] = useState(""), [added, setAdded] = useState(0);
  const q = useQuery<Money>({ queryKey: [API, month], enabled: owner, staleTime: 0, gcTime: 0, placeholderData: (old) => old,
    queryFn: async () => (await apiRequest("GET", API + (month ? `?month=${month}` : ""))).json() });
  const act = useMutation({ mutationFn: async (p: { method: string; path: string; body?: object }) => (await apiRequest(p.method, API + p.path, p.body)).json() as Promise<{ message: string; undo?: number | null }>,
    onSuccess: (_r, p) => { if (p.path === "/entries") setAdded((n) => n + 1); },
    // 회사 쪽 화면의 숫자도 함께 바뀐다.
    onSettled: () => qc.invalidateQueries({ predicate: (x) => [API, "/api/admin/overview", "/api/admin/auto-ledger", "/api/personal-ledger", "/api/admin/expenses"].some((k) => String(x.queryKey[0]).startsWith(k)) }) });
  const send: Send = (method, path, body) => act.mutate({ method, path, body });
  const d = q.isError ? undefined : q.data, at = d?.month ?? month;
  const note = act.isError ? <span className="ov-caution" role="alert">{errMsg(act.error)}</span>
    : act.data && !act.isPending ? <>{act.data.message}{act.data.undo && <button type="button" onClick={() => send("POST", `/actions/${act.data!.undo}/undo`)}>되돌리기</button>}</> : null;
  const go = (n: number) => { act.reset(); setMonth(monthPlus(at, n)); };
  return <AdminLayout><div className="flow-page erp-page ov-page om-page" data-hide-money={hide.on || undefined}>
    <div className="erp-page-heading"><h1>개인 가계부</h1>{owner && <HideMoney {...hide} />}</div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">가계부를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !d ? <p className="erp-empty" role="status">불러오는 중…</p> : <>
        <nav className="om-month" aria-label="달 고르기"><button type="button" aria-label="이전 달" onClick={() => go(-1)}><ChevronLeft size={18} /></button>
          <b>{Number(at.slice(0, 4))}년 {Number(at.slice(5))}월</b><button type="button" aria-label="다음 달" disabled={at >= d.today.slice(0, 7)} onClick={() => go(1)}><ChevronRight size={18} /></button></nav>
        <Board d={d} busy={act.isPending || q.isPlaceholderData} send={send} done={added} note={note} />
      </>}
  </div></AdminLayout>;
}
