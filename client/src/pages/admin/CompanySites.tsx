import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { won } from "@/lib/format";
import { SITE_CHECK_LABEL, siteBranches, type CompanySite, type CompanySites as Data } from "@shared/company-sites";
import type { OwnerOverview } from "@shared/owner-overview";
import { Recent } from "./RecentOrders";
import "./owner-overview.css";
import "./company-sites.css";

const Out = ({ href, children }: { href: string; children: React.ReactNode }) =>
  href.startsWith("/") ? <Link href={href}>{children} →</Link> : <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>;

function Row({ s, d, tasks }: { s: CompanySite; d: Data; tasks: OwnerOverview["tasks"] | undefined }) {
  const check = d.checks[s.id], mine = tasks?.filter((t) => s.tasks?.includes(t.key)) ?? [];
  const sums = s.totals ? d.totals[s.id] : undefined, waiting = sums?.tasks.filter((t) => t.count > 0) ?? [];
  return <li className="cs-row">
    <h3><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></h3>
    <p className="cs-state">{check && <b data-check={check}>{SITE_CHECK_LABEL[check]}</b>}<span>{sums?.open ? "주문 받는 중" : s.phase}</span></p>
    <p className="cs-recent">{s.live ? <Recent kind={s.live} today={d.today} prefix="" />
      : s.id === "wholesale" ? (d.wholesale ? `${d.wholesale.count}건, ${won(d.wholesale.amount)}` : <span data-loss>읽지 못함</span>)
      : sums ? (sums.open || sums.count ? `${sums.count}건, ${won(sums.amount)}` : null)
      : sums === null ? <span data-loss>읽지 못함</span> : null}</p>
    <p className="cs-tasks">{s.tasks && !tasks ? <span className="cs-none">{tasks === null ? "읽지 못함" : "읽는 중…"}</span>
      : mine.length ? mine.map((t) => <a key={t.key} href={t.href} data-loss={t.urgent || undefined}>{t.title} {t.count}건</a>)
      : waiting.length ? waiting.map((t) => <a key={t.title} href={t.href} target="_blank" rel="noopener noreferrer">{t.title} {t.count}건</a>)
      : s.tasks || sums?.tasks.length ? <span className="cs-none">없음</span> : null}</p>
    <p className="cs-go">{s.manage && <Out href={s.manage.href}>{s.manage.label}</Out>}</p>
  </li>;
}

export default function CompanySites() {
  const { user } = useAuth();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const q = useQuery<Data>({ queryKey: ["/api/admin/company-sites"], enabled: owner, staleTime: 0, refetchInterval: 300000 });
  const o = useQuery<OwnerOverview>({ queryKey: ["/api/admin/overview"], enabled: owner, staleTime: 0, gcTime: 0 });
  const tasks = o.isError ? null : o.data?.tasks;
  const down = q.data ? siteBranches.flatMap((b) => b.sites).filter((s) => q.data.checks[s.id] === "down") : [];
  return <AdminLayout><div className="flow-page erp-page ov-page cs-page">
    <div className="erp-page-heading"><div><h1>사이트</h1></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">사이트 상태를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !q.data ? <p className="erp-empty" role="status">사이트가 열리는지 확인하는 중…</p> : <>
        {down.length > 0 && <p className="cs-first" role="alert"><b>먼저, {down.map((s) => s.name).join(", ")} 주소가 열리지 않습니다</b></p>}
        <div className="cs-head" aria-hidden="true"><span>사이트</span><span>상태</span><span>최근 7일 주문</span><span>확인할 일</span><span>관리</span></div>
        {siteBranches.map((b) => <section key={b.title} aria-label={b.title}>
          <h2>{b.title}</h2>
          <ul>{b.sites.map((s) => <Row key={s.id} s={s} d={q.data} tasks={tasks} />)}</ul>
        </section>)}
        <p className="ov-quiet">주문 금액은 부가세를 포함합니다. 빈칸은 아직 본사로 이어지지 않은 곳이라 각 사이트에서 확인합니다. 관리 화면은 사이트마다 따로 로그인합니다.</p>
      </>}
  </div></AdminLayout>;
}
