import { ReviewSelect, ReviewTools } from "./FinanceReview";
import { SectionLinks } from "@/components/AdminDeskTools";
import "./admin-finance.css";
import { AdminFold } from "@/components/AdminFold";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-management.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { won } from "@/lib/format";
import type { DashboardSummary, DashboardGranularity, Sector } from "@shared/schema";
import { SECTORS, SECTOR_LABEL } from "@shared/schema";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const GRANULARITY: { key: DashboardGranularity; label: string }[] = [
  { key: "day", label: "일" },
  { key: "week", label: "주" },
  { key: "month", label: "월" },
  { key: "year", label: "연" },
];

const axisFormat = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// 부문 필터 탭
const SECTOR_TABS: { key: "all" | Sector; label: string }[] = [
  { key: "all", label: "전체" },
  ...SECTORS.map((s) => ({ key: s, label: SECTOR_LABEL[s] })),
];

// granularity 별 기본 범위 (오늘 기준)
function defaultRange(g: DashboardGranularity): { from: string; to: string } {
  const now = new Date();
  const to = ymd(now);
  const start = new Date(now);
  if (g === "day") start.setDate(now.getDate() - 29);
  else if (g === "week") start.setDate(now.getDate() - 7 * 11);
  else if (g === "month") start.setMonth(now.getMonth() - 11);
  else start.setFullYear(now.getFullYear() - 4);
  return { from: ymd(start), to };
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "pos" | "neg" }) {
  return <div data-tone={tone}><dt>{label}</dt><dd>{won(value)}</dd></div>;
}

type Part = { name: string; value: number };

function Breakdown({ title, parts }: { title: string; parts: Part[] }) {
  // Same positive entries as the previous chart. They can differ from totals after adjustments.
  const sum = parts.reduce((total, part) => total + part.value, 0);
  return (
    <section>
      <h2>{title}</h2>
      {!sum ? <p className="erp-empty">데이터가 없습니다.</p> : (
        <ul>
          {parts.map(({ name, value }) => {
            const pct = 100 * value / sum;
            return (
              <li key={name}>
                <span>{name}</span>
                <strong>{won(value)}</strong>
                <span>{pct < 0.1 ? "<0.1" : pct.toFixed(1)}%</span>
                <div aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type Comparison = { label: string; income: number; expense: number; net: number; sector?: Sector };

function AmountTable({ rows, bySector = false }: { rows: Comparison[]; bySector?: boolean }) {
  const incomeLabel = bySector ? "매출" : "수입";
  const [scope,setScope] = useState("");
  const [order,setOrder] = useState("default");
  const visible = rows.filter(r => !scope || (scope==="loss" ? r.net<0 : r.net>=0));
  if (order==="income" || order==="expense" || order==="net") visible.sort((a,b)=>b[order]-a[order]);
  if (order==="low") visible.sort((a,b)=>a.net-b.net);
  return (
    <>
    <ReviewTools active={!!scope || order!=="default"} reset={()=>{setScope("");setOrder("default")}}
      info={scope ? `전체 ${rows.length}건 중 ${visible.length}건 표시 · 합계와 그래프는 조회 기간 기준` : undefined}>
      <ReviewSelect label={bySector ? "부문별 손익 필터" : "기간별 손익 필터"} value={scope} change={setScope}
        options={[["","전체 손익"],["loss","적자만"],["positive","흑자·손익분기"]]}/>
      <ReviewSelect label={bySector ? "부문별 손익 정렬" : "기간별 손익 정렬"} value={order} change={setOrder}
        options={[["default","기본 순서"],["income",incomeLabel+" 높은순"],["expense","지출 높은순"],["net","순이익 높은순"],["low","순이익 낮은순"]]}/>
    </ReviewTools>
    <table className="pnl-values" role="table" aria-label={bySector ? "부문별 손익" : "기간별 손익"}>
      <thead role="rowgroup"><tr role="row">
        {[bySector ? "부문" : "기간", incomeLabel, "지출", "순이익"].map(label =>
          <th key={label} role="columnheader" scope="col">{label}</th>
        )}
      </tr></thead>
      <tbody role="rowgroup">
        {visible.map(row => (
          <tr key={row.sector ?? row.label} role="row" data-testid={row.sector ? `row-sector-${row.sector}` : undefined}>
            <th scope="row" role="rowheader">{row.label}</th>
            <td role="cell"><span aria-hidden="true">{incomeLabel}</span>{won(row.income)}</td>
            <td role="cell"><span aria-hidden="true">지출</span>{won(row.expense)}</td>
            <td role="cell" data-attention={row.net < 0}><span aria-hidden="true">순이익</span>{won(row.net)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {!visible.length && <p role="status" className="py-3 text-sm">조건에 맞는 손익 내역이 없습니다.</p>}
    </>
  );
}

function ComparisonChart({ rows, bySector = false }: { rows: Comparison[]; bySector?: boolean }) {
  const axis = { tick: { fontSize: 12 }, tickLine: false, axisLine: false };
  return (
    <div className="pnl-chart">
      <ul aria-label="범례">
        <li>{bySector ? "매출" : "수입"}</li><li>지출</li>
        {bySector && <><li>이익</li>{rows.some(row => row.net < 0) && <li>손실</li>}</>}
      </ul>
      <ResponsiveContainer width="100%" height={bySector ? rows.length * 72 + 40 : 224}>
        <BarChart data={rows} layout={bySector ? "vertical" : "horizontal"} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--knit-rule)" vertical={bySector} horizontal={!bySector} />
          {bySector ? (
            <XAxis {...axis} type="number" tickFormatter={value => axisFormat.format(value)} minTickGap={10} />
          ) : (
            <XAxis {...axis} dataKey="label" minTickGap={14} interval="preserveStartEnd"
              tickFormatter={(value: string) => value.replace(/^\d{2}(\d{2})-/, "$1.").replace("-", ".")} />
          )}
          {bySector ? (
            <YAxis {...axis} type="category" dataKey="label" width={60} interval={0} />
          ) : (
            <YAxis {...axis} type="number" tickFormatter={value => axisFormat.format(value)} width={60} />
          )}
          <Tooltip formatter={(value: number) => won(value)} cursor={{fill: "#f6f6f6"}} />
          <Bar dataKey="income" name={bySector ? "매출" : "수입"} fill="#212121" maxBarSize={42} isAnimationActive={false} />
          <Bar dataKey="expense" name="지출" fill="#ababab" maxBarSize={42} isAnimationActive={false} />
          {bySector && <Bar dataKey="net" name="순이익" fill="var(--knit-action)" maxBarSize={42} isAnimationActive={false}>
            {rows.map(row => <Cell key={row.label} fill={row.net < 0 ? "var(--knit-alert)" : "var(--knit-action)"} />)}
          </Bar>}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function AdminDashboardPnl() {
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";

  const [granularity, setGranularity] = useState<DashboardGranularity>("month");
  const [asTable,setAsTable] = useState(false);
  const [sector, setSector] = useState<"all" | Sector>("all");
  const init = useMemo(() => defaultRange("month"), []);
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);

  const valid = !!from && !!to && from <= to;
  const { data, isLoading, isError, refetch } = useQuery<DashboardSummary>({
    queryKey: ["/api/admin/dashboard/summary", { from, to, granularity, sector }],
    queryFn: async () => {
      const res = await apiRequest(
        "GET",
        `/api/admin/dashboard/summary?from=${from}&to=${to}&granularity=${granularity}&sector=${sector}`,
      );
      return res.json();
    },
    enabled: isOwner && valid,
  });

  function pickGranularity(g: DashboardGranularity) {
    setGranularity(g);
    const r = defaultRange(g);
    setFrom(r.from);
    setTo(r.to);
  }

  if (!isOwner) {
    return (
      <AdminLayout>
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <p className="text-sm text-muted-foreground">사장님(Owner) 전용 메뉴입니다.</p>
        </div>
      </AdminLayout>
    );
  }

  const incomeParts = data
    ? [
        { name: "도매매출", value: data.wholesaleSales },
        { name: "매장매출", value: data.storeSales },
      ].filter((p) => p.value > 0)
    : [];

  const expenseParts = data
    ? data.expenseByCategory.filter((p) => p.amount > 0).map((p) => ({ name: p.category, value: p.amount }))
    : [];

  const periods = (data?.buckets ?? []).map(b => ({ ...b, label: b.key }));
  const sectors = (data?.sectorBreakdown ?? []).map(b => ({ ...b, label: SECTOR_LABEL[b.sector] }));
  const sectorChart = sectors.filter(b => b.income !== 0 || b.expense !== 0 || b.net !== 0);

  return (
    <AdminLayout>
      <div className="admin-desk erp-page management-pnl fin-page fin-pnl">
        <div className="eyebrow">Management</div>
        <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">경영 대시보드</h1>
        <AdminFold id="AdminDashboardPnl.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">기간별 수입·지출·손익을 한눈에 봅니다.</p></AdminFold>

        {/* 기간 컨트롤 */}
        <section aria-label="조회 조건" className="pnl-controls">
          <div className="pnl-period">
            <div className="management-tabs" role="group" aria-label="집계 단위">
              {GRANULARITY.map((g) => (
                <Button
                  key={g.key}
                  variant="ghost"
                  aria-pressed={granularity === g.key}
                  size="sm"
                  onClick={() => pickGranularity(g.key)}
                  data-testid={`button-granularity-${g.key}`}
                >
                  {g.label}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pnl-from">시작일</Label>
              <Input id="pnl-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" data-testid="input-from" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pnl-to">종료일</Label>
              <Input id="pnl-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" data-testid="input-to" />
            </div>
          </div>
          {/* D: 부문별 필터 */}
          <div className="management-tabs" role="group" aria-label="부문별 필터">
            {SECTOR_TABS.map((s) => (
              <Button
                key={s.key}
                variant="ghost"
                aria-pressed={sector === s.key}
                size="sm"
                onClick={() => setSector(s.key)}
                data-testid={`button-sector-${s.key}`}
              >
                {s.label}
              </Button>
            ))}
          </div>
        </section>

        {!valid ? <p role="alert">시작일과 종료일을 순서대로 선택해 주세요.</p> : isError ? (
          <p role="alert">손익 자료를 불러오지 못했습니다. <Button variant="outline" onClick={() => refetch()}>다시 시도</Button></p>
        ) : isLoading || !data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        ) : (
          <>
            <SectionLinks label="경영 지표 바로가기" items={[
              ["desk-pnl-trend","기간별 추이"],["desk-pnl-share","수입·지출 비중"],["desk-pnl-sector","부문별 손익"]
            ]}/>
            <dl className="pnl-totals" aria-label="기간 합계">
              <Kpi label="총 수입" value={data.totalIncome} />
              <Kpi label="총 지출" value={data.totalExpense} />
              <Kpi label="손익" value={data.netProfit} tone={data.netProfit < 0 ? "neg" : "pos"} />
            </dl>
            <dl className="pnl-details" aria-label="수입과 지출 내역">
              <Kpi label="도매매출" value={data.wholesaleSales} />
              <Kpi label="매장매출" value={data.storeSales} />
              <Kpi label="공장 매입(발주)" value={data.purchaseTotal} />
              <Kpi label="기타지출(고정비 포함)" value={data.otherExpense} />
            </dl>

            <section className="pnl-report">
              <div className="fin-bar"><h2 id="desk-pnl-trend" tabIndex={-1}>기간별 추이</h2>
                <div className="fin-tabs" role="group" aria-label="기간별 추이 표시">
                  <button aria-pressed={!asTable} onClick={()=>setAsTable(false)}>그래프</button>
                  <button aria-pressed={asTable} onClick={()=>setAsTable(true)}>금액표</button>
                </div>
              </div>
              {!periods.length ? <p className="erp-empty">데이터가 없습니다.</p> : <>
                {asTable ? <AmountTable rows={periods} /> : <ComparisonChart rows={periods} />}
              </>}
            </section>
            <div className="pnl-breakdowns" id="desk-pnl-share" tabIndex={-1}>
              <Breakdown title="수입 비중" parts={incomeParts} />
              <Breakdown title="지출 비중" parts={expenseParts} />
              <p>비중은 각 목록에서 금액이 0원보다 큰 항목의 합계를 기준으로 계산합니다.</p>
            </div>

            <section className="pnl-report">
              <h2 id="desk-pnl-sector" tabIndex={-1}>부문별 손익 비교</h2>
              <p>선택한 기간의 전체 부문을 비교합니다.</p>
              {!sectorChart.length ? <p className="erp-empty">데이터가 없습니다.</p> : <>
                <ComparisonChart rows={sectorChart} bySector />
                <AmountTable rows={sectors} bySector />
              </>}
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
