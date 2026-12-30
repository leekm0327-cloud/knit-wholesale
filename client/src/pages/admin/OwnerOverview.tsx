import { Link, useLocation, useRoute } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { adminNavigation } from "@/lib/admin-navigation";
import { won, wonNum } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { HideMoney, useHideMoney } from "@/lib/hide-money";
import { Recent } from "./RecentOrders";
import { CHANNEL_LINK, channelGroups, improvementSteps, otherPlaces, type StepState } from "@shared/sales-channels";
import { overviewParts, partNotes, type OverviewPart, type PartNote } from "@shared/overview-parts";
import type { OverviewMoney, OwnerOverview as Overview } from "@shared/owner-overview";
import "./owner-overview.css";
import "./overview-parts.css";

const man = (n: number) => Math.abs(n) < 10000 ? wonNum(n) + "원" : wonNum(Math.round(n / 10000)) + "만원";
const day = (ymd: string) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const ago = (days: number) => (days === 0 ? "오늘" : days === 1 ? "어제" : `${days}일 전`);

function change(now: number, before: number) {
  if (!before) return now ? "지난달 기록 없음" : "";
  const rate = Math.round(((now - before) / Math.abs(before)) * 100);
  return rate === 0 ? "지난달과 비슷함" : `지난달보다 ${Math.abs(rate)}% ${rate > 0 ? "많음" : "적음"}`;
}

const Go = ({ href, children }: { href: string; children: React.ReactNode }) =>
  href.startsWith("/") ? <Link href={href}>{children}</Link> : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

function Notes({ notes }: { notes: PartNote[] }) {
  return <>{notes.slice(0, 2).map((n) => <a key={n.key} href={n.href} data-urgent={n.urgent || undefined}>{n.text}</a>)}
    {notes.length > 2 && <span>외 {notes.length - 2}</span>}</>;
}

/** 한 줄. 이름을 누르면 그 파트만 펼친다. */
function Row({ id, label, open, toggle, cells, notes, children }: {
  id: string; label: string; open: boolean; toggle: (id: string) => void; cells: React.ReactNode; notes: React.ReactNode; children: React.ReactNode;
}) {
  return <li className="pt-row" data-open={open || undefined} data-total={id === "all" || undefined}>
    <div className="pt-line">
      <h2><button type="button" aria-expanded={open} aria-controls={`pt-${id}`} onClick={() => toggle(id)}>{label}<ChevronDown size={15} aria-hidden="true" /></button></h2>
      {cells}
      <div className="pt-notes">{notes}</div>
    </div>
    <div id={`pt-${id}`} hidden={!open} className="pt-detail">{open && children}</div>
  </li>;
}
function Money({ revenue, previous, profit }: { revenue: number; previous: number; profit: number }) {
  return <>
    <p className="pt-num"><span className="sr-only">매출 </span>{won(revenue)}</p>
    <p className="pt-num" data-loss={profit < 0 || undefined}><span className={profit < 0 ? "pt-loss" : "pt-label"}>{profit < 0 ? "손실 " : "이익 "}</span>{won(Math.abs(profit))}</p>
    {(revenue !== 0 || previous !== 0) && <p className="pt-quiet"><span className="pt-label">매출 </span>{change(revenue, previous)}</p>}
  </>;
}

function Months({ money }: { money: OverviewMoney }) {
  const top = Math.max(...money.months.map((m) => m.revenue), 1);
  return <table className="ov-table">
    <caption className="sr-only">최근 6개월 매출과 손익</caption>
    <thead><tr><th scope="col">월</th><th scope="col" className="ov-bar-cell"><span className="sr-only">매출 막대</span></th><th scope="col">매출</th><th scope="col">손익</th></tr></thead>
    <tbody>{money.months.map((m) => <tr key={m.month}>
      <th scope="row">{Number(m.month.slice(5))}월{m.partial && <small>오늘까지</small>}</th>
      <td className="ov-bar-cell" aria-hidden="true"><i data-partial={m.partial || undefined} style={{ width: `${Math.max(0, m.revenue) / top * 100}%` }} /></td>
      <td>{man(m.revenue)}</td><td data-loss={m.netProfit < 0 || undefined}>{man(m.netProfit)}</td>
    </tr>)}</tbody>
  </table>;
}

function Detail({ part, d }: { part: OverviewPart; d: Overview }) {
  const tasks = (d.tasks ?? []).filter((t) => part.tasks.includes(t.key));
  const inputs = (d.inputs ?? []).filter((i) => part.inputs.includes(i.key));
  const channels = channelGroups.find((g) => g.sector === part.sector)?.channels ?? [];
  return <>
    {(channels.length > 1 || tasks.length > 0 || inputs.length > 0 || part.id === "supply" || part.id === "people" || part.id === "finance") && <dl>
      {tasks.map((t) => <div key={t.key}><dt><a href={t.href}>{t.title}</a></dt><dd data-loss={t.urgent || undefined}>{t.count}건</dd><dd>{t.reason}</dd></div>)}
      {channels.length > 1 && channels.map((c) => {
        const link = d.autoChannels.includes(c.id) ? "auto" as const : c.link;
        return <div key={c.id}><dt><Go href={c.manage.href}>{c.name}</Go></dt>
          <dd>{c.live ? <Link href="/admin/online-sales">{CHANNEL_LINK[link].label}</Link> : CHANNEL_LINK[link].label}</dd>
          <dd>{c.live ? <span className="om-won"><Recent kind={c.live} today={d.today} /></span> : c.note}</dd></div>;
      })}
      {part.id === "supply" && d.now && <>
        <div><dt><Link href="/admin">부족한 원두</Link></dt><dd data-loss={d.now.lowStock.length > 0 || undefined}>{d.now.lowStock.length}종</dd><dd>{d.now.lowStock.join(", ")}</dd></div>
        <div><dt><Link href="/admin/staff/supply">들어올 매장 발주</Link></dt><dd>{d.now.receiving}건</dd></div></>}
      {part.id === "people" && d.now && <>
        <div><dt><Link href="/admin/staff/schedule">오늘 근무</Link></dt><dd>{d.now.staff.length}명</dd><dd>{d.now.staff.join(", ")}</dd></div>
        {d.now.events.map((e, i) => <div key={i}><dt><Link href={e.href}>{e.title}</Link></dt><dd>{day(e.date)}</dd></div>)}</>}
      {part.id === "finance" && d.money && <>
        <div><dt><Link href="/admin/personal">대표가 가져간 돈</Link></dt><dd><span className="om-won">{won(d.money.owner.taken)}</span></dd><dd>비용이 아니라 이익에서 빼지 않음</dd></div>
        <div><dt><Link href="/admin/personal">대표에게 돌려줄 돈</Link></dt><dd><span className="om-won">{won(d.money.owner.owed)}</span></dd><dd>대표가 대신 낸 회사 비용</dd></div></>}
      {inputs.map((i) => <div key={i.key}><dt><Link href={i.href}>{i.label} 입력</Link></dt>
        <dd data-loss={i.late || undefined}>{i.date ? ago(i.days!) : "기록 없음"}</dd><dd>{i.date && `${day(i.date)}까지`}</dd></div>)}
    </dl>}
    <nav aria-label={`${part.label} 화면`}>{adminNavigation.filter((i) => i.group === part.menu || (part.id === "people" && i.path === "/admin/operations-calendar") || (part.id === "wholesale" && i.path === "/admin/wholesale-profit"))
      .map((i) => <Link key={i.path} href={i.path}>{i.label}</Link>)}</nav>
  </>;
}

function Steps({ steps }: { steps: StepState[] }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: ({ key, done }: { key: string; done: boolean }) => apiRequest("PUT", `/api/admin/overview/steps/${key}`, { done }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["/api/admin/overview"] }),
  });
  const doneAt = new Map(steps.map((s) => [s.key, s.doneAt]));
  return <details><summary>고칠 순서 <span>{steps.filter((s) => s.doneAt).length} / {improvementSteps.length}</span></summary>
    <ol>{improvementSteps.map((s) => {
      const done = !!doneAt.get(s.key);
      return <li key={s.key} data-done={done || undefined}><span>{s.title}</span>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ key: s.key, done: !done })} aria-label={`${s.title} ${done ? "완료 취소" : "완료로 표시"}`}>{done ? "완료 취소" : "완료"}</button></li>;
    })}</ol>
    {save.isError && <p className="ov-caution" role="alert">저장하지 못했습니다. 다시 눌러 주세요.</p>}
  </details>;
}

function Board({ d }: { d: Overview }) {
  const [, params] = useRoute("/admin/overview/:part"), [, navigate] = useLocation();
  const openId = params?.part ?? "";
  const toggle = (id: string) => navigate(id === openId ? "/admin/overview" : `/admin/overview/${id}`, { replace: true });
  const m = d.money, now = d.now;
  // 매출이 밀리면 이익이 작아 보이고, 지출이 밀리면 커 보인다. 둘 다 알린다.
  const missing = (d.inputs ?? []).filter((i) => i.late && ["store", "expenses"].includes(i.key)).map((i) => i.label);
  const first = d.tasks?.find((t) => t.urgent);
  const others = m?.sectors.filter((s) => !overviewParts.some((p) => p.sector === s.sector) && (s.revenue || s.netProfit)) ?? [];
  const facts: Record<string, React.ReactNode> = {
    supply: now && [`들어올 발주 ${now.receiving}건`, now.lowStock.length ? `부족한 원두 ${now.lowStock.length}종` : "부족한 원두 없음"].join(", "),
    people: now && [now.staff.length ? `오늘 ${now.staff.slice(0, 3).join(", ")}${now.staff.length > 3 ? ` 외 ${now.staff.length - 3}명` : ""}` : "오늘 근무 없음", now.events[0] && `${day(now.events[0].date)} ${now.events[0].title}`].filter(Boolean).join(" · "),
    finance: m && <><span>받을 돈 <b>{won(m.receivables)}</b></span><span>줄 돈 <b>{won(m.payables)}</b></span></>,
  };
  return <>
    {first && <p className="pt-first"><a href={first.href}><b>먼저, {first.title} {first.count}건</b> {first.reason}</a></p>}
    <div className="pt-head" aria-hidden="true"><span>파트</span><span>이번 달 매출</span><span>이익</span><span>매출 변화</span><span>확인할 일</span></div>
    <ul className="pt-list">
      <Row id="all" label="전체" open={openId === "all"} toggle={toggle}
        cells={m ? <Money revenue={m.current.revenue} previous={m.previous.revenue} profit={m.current.netProfit} /> : <p className="pt-fact" data-loss>매출과 손익을 읽지 못함</p>}
        notes={missing.length > 0 && <Link href="/admin/financials">{missing.join(", ")} 입력이 밀려 이익이 다를 수 있음</Link>}>
        {m && <Months money={m} />}
        {others.length > 0 && <p className="ov-quiet">그 밖의 부문: {others.map((s) => `${s.label} 매출 ${man(s.revenue)}, 손익 ${man(s.netProfit)}`).join(" · ")}</p>}
        {m && <p className="ov-quiet">{day(m.from)}–{day(m.to)}을 지난달 {day(m.previousFrom)}–{day(m.previousTo)}과 비교합니다. 매출과 이익은 부가세를 뺀 재무제표 금액이고, 공통 비용은 매출 비율로 나눕니다.</p>}
        <nav aria-label="전체 화면"><Link href="/admin/financials">재무제표</Link><Link href="/admin/dashboard-pnl">경영 대시보드</Link></nav>
      </Row>
      {overviewParts.map((p) => {
        const s = m?.sectors.find((x) => x.sector === p.sector);
        return <Row key={p.id} id={p.id} label={p.label} open={openId === p.id} toggle={toggle} notes={<Notes notes={partNotes(p, d)} />}
          cells={p.sector && m ? <Money revenue={s?.revenue ?? 0} previous={s?.previousRevenue ?? 0} profit={s?.netProfit ?? 0} />
            : <p className="pt-fact" data-loss={!facts[p.id] || undefined}>{facts[p.id] || "읽지 못함"}</p>}>
          <Detail part={p} d={d} />
        </Row>;
      })}
    </ul>
    {(!d.tasks || !d.inputs) && <p className="ov-caution" role="alert">{[!d.tasks && "할 일", !d.inputs && "입력 상태"].filter(Boolean).join("과 ")}을 읽지 못했습니다. 잠시 뒤 다시 확인합니다.</p>}
  </>;
}

export default function OwnerOverview() {
  const { user } = useAuth(), hide = useHideMoney();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const q = useQuery<Overview>({ queryKey: ["/api/admin/overview"], enabled: owner, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, refetchInterval: 120000 });
  const d = q.isError ? undefined : q.data;
  return <AdminLayout><div className="flow-page erp-page ov-page pt-page" data-hide-money={hide.on || undefined}>
    <div className="erp-page-heading"><div><h1>토탈 대시보드</h1>{d && <time dateTime={d.today}>{day(d.today)}</time>}</div>{owner && <HideMoney {...hide} />}</div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">경영 현황을 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !d ? <p className="erp-empty" role="status">불러오는 중…</p> : <Board d={d} />}
    {owner && <footer className="pt-foot">
      <Link href="/admin/company-sites">사이트</Link>
      <Link href="/admin/sources">자료 지도</Link>
      <details><summary>바로가기</summary><dl>{otherPlaces.map((p) => <div key={p.title}><dt>{p.title}</dt>
        <dd>{p.items.map((i) => <a key={i.label} href={i.href} target="_blank" rel="noopener noreferrer">{i.label}</a>)}</dd></div>)}</dl></details>
      {d?.steps && <Steps steps={d.steps} />}
    </footer>}
  </div></AdminLayout>;
}
