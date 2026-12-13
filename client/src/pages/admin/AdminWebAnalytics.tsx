import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Globe, ArrowUpRight, AlertCircle } from "lucide-react";

type Analytics = {
  configured: boolean;
  error?: string;
  range?: { start: string; end: string; days: number };
  totals?: { visits: number; pageviews: number };
  daily?: { date: string; visits: number; pageviews: number }[];
  referers?: { name: string; count: number }[];
  countries?: { name: string; count: number }[];
};

const num = (n: number | undefined) => (n ?? 0).toLocaleString("ko-KR");

export default function AdminWebAnalytics() {
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";
  const [days, setDays] = useState(7);
  const [metric, setMetric] = useState<"visits" | "pageviews">("visits");
  const { data, isLoading, isError, refetch, isFetching } = useQuery<Analytics>({
    queryKey: ["/api/admin/web-analytics", days],
    enabled: user?.role === "admin" && isOwner,
    queryFn: async () => (await apiRequest("GET", `/api/admin/web-analytics?days=${days}`)).json(),
    refetchInterval: 5 * 60 * 1000,
  });

  const chartData = (data?.daily ?? []).map((d) => ({
    label: d.date.slice(5).replace("-", "."),
    date: d.date,
    visits: d.visits,
    pageviews: d.pageviews,
  }));

  const peak = chartData.reduce<typeof chartData[number] | undefined>((best, row) =>
    !best || row[metric] > best[metric] ? row : best, undefined);
  const metricLabel = metric === "visits" ? "방문" : "페이지 조회";
  const totals = data?.totals;
  const depth = totals && totals.visits > 0 && Number.isFinite(totals.pageviews)
    ? (totals.pageviews / totals.visits).toLocaleString("ko-KR", {maximumFractionDigits: 2}) : "—";
  if (!isOwner) {
    return (
      <AdminLayout>
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <p className="text-sm text-muted-foreground">대표 전용 메뉴입니다.</p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="erp-page ops-analytics work-list">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-foreground">사이트 방문 통계</h1>
            <AdminFold id="AdminWebAnalytics.tsx-intro-0"><p className="mt-1 text-sm text-muted-foreground">Cloudflare Web Analytics 익명 집계입니다. 한 사람이 여러 번 방문할 수 있으며, 방문당 조회는 전체 페이지 조회 수를 방문 횟수로 나눈 값입니다.</p></AdminFold>
          </div>
          {/* 기간 토글 */}
          <div className="ops-filters" role="group" aria-label="조회 기간">
            {[
              { d: 7, label: "최근 7일" },
              { d: 30, label: "최근 30일" },
            ].map((o) => (
              <button
                key={o.d}
                onClick={() => setDays(o.d)}
                data-testid={`range-${o.d}`}
                aria-pressed={days === o.d}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
            <Skeleton className="h-64 w-full" />
          </div>
        ) : !isError && data?.configured === false ? (
          <SetupNotice />
        ) : isError || data?.error || !totals || !Number.isFinite(totals.visits) || !Number.isFinite(totals.pageviews) ? (
          <div className="ops-failure" role="alert">
            <AlertCircle size={17} aria-hidden="true" />방문 통계를 불러오지 못했습니다.
            <button type="button" disabled={isFetching} onClick={() => refetch()}>다시 시도</button>
          </div>
        ) : (
          <>
            {data?.range && <p className="ops-period">{data.range.start} – {data.range.end}</p>}
            <dl className="ops-figures">
              <div><dt>방문 횟수</dt><dd>{num(totals.visits)}<small>회</small></dd></div>
              <div><dt>페이지 조회</dt><dd>{num(totals.pageviews)}<small>회</small></dd></div>
              <div><dt>방문당 조회</dt><dd>{depth}{depth !== "—" && <small>회</small>}</dd></div>
            </dl>

            <section className="ops-trend" aria-label="일별 추이">
              <div className="ops-trend-head">
                <h2>일별 추이</h2>
                <div className="ops-filters" role="group" aria-label="차트 지표">
                  <button type="button" onClick={() => setMetric("visits")} aria-pressed={metric === "visits"}>방문 횟수</button>
                  <button type="button" onClick={() => setMetric("pageviews")} aria-pressed={metric === "pageviews"}>페이지 조회</button>
                </div>
              </div>
              {peak && peak[metric] > 0 && (
                <p role="status" className="work-peak">
                  {metricLabel} 최다 <strong>{num(peak[metric])}회</strong>
                  <span>{chartData.filter(row => row[metric] === peak[metric]).map(row => row.label).join(" · ")}</span>
                </p>
              )}
              {chartData.length === 0 ? (
                <div className="flex h-56 items-center justify-center text-center text-sm text-muted-foreground">
                  이 기간에는 일별 방문 기록이 없습니다.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={false}
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 0,
                        fontSize: 12,
                        color: "hsl(var(--popover-foreground))",
                      }}
                      formatter={(v: number) => [`${num(v)}회`, metricLabel]}
                    />
                    <Bar dataKey={metric} fill="var(--knit-action)" maxBarSize={38} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
              {chartData.length > 0 && <details className="ops-daily">
                <summary>날짜별 수치 보기</summary>
                <table>
                  <thead><tr><th scope="col">날짜</th><th scope="col">방문 횟수</th><th scope="col">페이지 조회</th></tr></thead>
                  <tbody>{chartData.map(row => <tr key={row.date}>
                    <th scope="row">{row.date}</th><td>{num(row.visits)}</td><td>{num(row.pageviews)}</td>
                  </tr>)}</tbody>
                </table>
              </details>}
            </section>

            {/* 유입 경로 + 국가 */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <RankCard title="유입 경로" icon={ArrowUpRight} rows={data?.referers ?? []} unit="회" />
              <RankCard title="국가" icon={Globe} rows={data?.countries ?? []} unit="회" />
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function RankCard({ title, icon: Icon, rows, unit }: { title: string; icon: any; rows: { name: string; count: number }[]; unit: string }) {
  const max = rows.reduce((m, r) => Math.max(m, r.count), 0) || 1;
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      {rows.length === 0 ? (
        <div className="py-6 text-center text-sm text-muted-foreground">데이터 없음</div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r, i) => (
            <div key={i} data-testid={`rank-${title}-${i}`}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="min-w-0 flex-1 text-foreground">{r.name}</span>
                <span className="ml-2 shrink-0 tabular text-muted-foreground">{num(r.count)}{unit}</span>
              </div>
              <div className="ops-rank" aria-hidden="true">
                <div className="h-full" style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SetupNotice() {
  return (
    <Card className="ops-setup" role="status">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <AlertCircle className="h-4 w-4" /> 연동 준비가 필요합니다
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Cloudflare에서 발급한 <span className="font-semibold text-foreground">읽기 전용 API 토큰</span>을 Railway 환경변수
        <code className="mx-1 rounded bg-muted px-1.5 py-0.5 text-xs">CLOUDFLARE_API_TOKEN</code>에 등록하면
        이 화면에 방문 횟수·페이지 조회·유입 경로가 표시됩니다.
      </p>
    </Card>
  );
}
