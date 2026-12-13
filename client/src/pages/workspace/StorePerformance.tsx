import { matchesSearch } from "@/components/AdminListTools";
import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { won } from "@/lib/format";
import { staffFeedback } from "@/lib/staff-feedback";
import { FeatureShell, LoadState, MonthPicker, monthNow, monthRange } from "./FeatureUI";
import type { Performance, Sharing } from "@shared/workspace-features";

const choices = [["revenue", "판매금액"], ["quantity", "판매 수량"], ["products", "상품별 목록"], ["weekdays", "요일별 흐름"]] as const;

export default function StorePerformance({ staff = false }: { staff?: boolean }) {
  const { user } = useAuth();
  const owner = (user as any)?.adminRole === "owner";
  const [month, setMonth] = useState(monthNow);
  const [draft, setDraft] = useState<Sharing | null>(null);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState("default");
  const [term, setTerm] = useState("");
  const { toast } = useToast();
  const client = useQueryClient();
  const { from, to } = monthRange(month);
  const q = useQuery<Performance & { shared?: boolean }>({
    queryKey: [staff ? "/api/staff/store-performance" : "/api/admin/store-performance", month],
    enabled: staff || owner, staleTime: 0, refetchInterval: 60000,
    queryFn: async () => (await apiRequest("GET", `${staff ? "/api/staff" : "/api/admin"}/store-performance?from=${from}&to=${to}`)).json()
  });
  const settings = useQuery<Sharing>({ queryKey: ["/api/admin/performance-sharing"], enabled: !staff && owner });
  const data = q.isError ? undefined : q.data;
  const flags = draft || settings.data;
  async function save() {
    if (staff || !owner || !flags || busy) return;
    setBusy(true);
    try {
      await apiRequest("PUT", "/api/admin/performance-sharing", flags);
      void client.invalidateQueries({ queryKey: ["/api/staff/store-performance"] });
      client.setQueryData(["/api/admin/performance-sharing"], flags);
      setDraft(null);
      toast({ title: "직원 공개 항목을 저장했어요." });
    } catch (e) { toast({ variant: "destructive", title: staffFeedback(e) }); }
    finally { setBusy(false); }
  }
  if (!staff && !owner) return <FeatureShell title="매장 성과 요약"><p className="f-card">대표 계정에서 확인할 수 있습니다.</p></FeatureShell>;
  const amount = data?.amount !== undefined && (!staff || data.sharing?.revenue);
  const qty = data?.qty !== undefined && (!staff || data.sharing?.quantity);
  const days = data?.weekdays || [];
  const avg = (d: typeof days[number]) => d.days ? ((amount ? d.amount : d.qty) ?? 0) / d.days : 0;
  const max = Math.max(...days.map(avg), 1);
  const sortBy = order === "qty" && qty ? "qty" : order === "amount" && amount ? "amount" :
    order === "name" ? "name" : "default";
  const products = data?.products?.filter(p => matchesSearch(term,[p.product,p.category]));
  // Sort the filtered copy only, using fields visible to this viewer.
  if (sortBy === "name") products?.sort((a,b) => a.product.localeCompare(b.product,"ko"));
  else if (sortBy === "amount" || sortBy === "qty") {
    products?.sort((a,b) => (b[sortBy] ?? -Infinity) - (a[sortBy] ?? -Infinity));
  }
  return <FeatureShell staff={staff} title="매장 성과 요약">
    <div className="store-view store-sales">
      <MonthPicker month={month} onChange={setMonth}/>
      {!staff && <details className="desk-fold ops-sharing">
        <summary>직원에게 보여줄 항목{draft && " · 저장 전"}</summary>
        <LoadState query={settings}/>
        {flags && <fieldset disabled={busy}>
          <div className="ops-permissions">{choices.map(([key, label]) =>
            <label className="ops-check" key={key}><input type="checkbox" checked={flags[key]}
              onChange={e => setDraft({ ...flags, [key]: e.target.checked })}/>{label}</label>)}</div>
          <p className="f-muted">선택한 금액과 수량만 상품별·요일별로 공개합니다. 비용·이익·미수금은 공유하지 않습니다.</p>
          <div className="ops-buttons">
            <button className="f-primary" onClick={save}>{busy ? "저장 중…" : "공개 설정 저장"}</button>
            {draft && <button onClick={() => setDraft(null)}>변경 취소</button>}
          </div>
        </fieldset>}
      </details>}
      <LoadState query={q}/>
      {data?.shared === false ? <p className="ops-empty-row">아직 직원에게 공개된 성과 항목이 없습니다.</p> : data && <>
        {(amount || qty) && <dl className="workspace-totals">
          {amount && <div><dt>POS 판매금액</dt><dd>{won(data.amount!)}</dd></div>}
          {qty && <div><dt>상품 판매 수량</dt><dd>{data.qty!.toLocaleString("ko-KR")}개</dd></div>}
        </dl>}
        <p className="f-muted">이번 조회 기간의 POS 등록일 {data.days}일{data.days === 0 && " · 아직 데이터가 없습니다."}</p>
        <div className="workspace-breakdown">
          {data.weekdays && (!staff || data.sharing?.weekdays) && <section>
            <div className="workspace-line"><h2>요일별 흐름</h2></div>
            <p className="f-muted">{amount ? "등록일 평균 판매금액" : qty ? "등록일 평균 판매 수량" : "판매 데이터 등록일 수"} · 미등록일 제외</p>
            {days.map(d => <div className="ops-bar" key={d.weekday}>
              <span>{"일월화수목금토"[d.weekday]}요일</span>
              <div aria-hidden="true">{(amount || qty) && d.days > 0 && <i style={{ width: Math.max(0, avg(d)) / max * 100 + "%" }}/>}</div>
              <span>{!d.days ? "미등록" : amount ? won(Math.round(avg(d))) : qty ? avg(d).toFixed(1) + "개" : d.days + "일"}</span>
            </div>)}
          </section>}
          {products && (!staff || data.sharing?.products) && <section>
            <div className="workspace-line"><h2>상품별 판매 <small>{products.length}종</small></h2>
              {(!!term || sortBy !== "default") &&
                <button className="workspace-link" onClick={()=>{setTerm("");setOrder("default")}}>조건 초기화</button>}
            </div>
            <div className="ops-search-row">
              <input aria-label="상품별 판매 검색" type="search" placeholder="상품·카테고리 검색" value={term} onChange={e => setTerm(e.target.value)}/>
              <select aria-label="상품별 판매 정렬" value={sortBy} onChange={e=>setOrder(e.target.value)}>
                <option value="default">기본 순서</option>
                {qty && <option value="qty">판매 수량순</option>}
                {amount && <option value="amount">판매금액순</option>}
                <option value="name">상품명순</option>
              </select>
            </div>
            {products.length ? <table className="ops-products" aria-label="상품별 판매">
              <thead><tr><th scope="col">상품</th>{qty && <th scope="col">수량</th>}{amount && <th scope="col">판매금액</th>}</tr></thead>
              <tbody>{products.map(p => <tr key={JSON.stringify([p.category, p.product])}>
                <th scope="row">{p.product}<small>{p.category}</small></th>
                {qty && <td>{p.qty?.toLocaleString("ko-KR") ?? "—"}</td>}
                {amount && <td>{p.amount !== undefined ? won(p.amount) : "—"}</td>}
              </tr>)}</tbody>
            </table> : <p className="ops-empty-row" role="status">해당하는 상품이 없습니다.</p>}
          </section>}
        </div>
        <p className="f-muted">POS에 등록한 상품 기준입니다. 수량은 판매한 상품의 개수입니다.</p>
        {data.coverage && <p className="f-muted">전체 등록 범위 {data.coverage.from} – {data.coverage.to}</p>}
      </>}
      {!staff && <Link className="f-button mt-3" href="/admin/pos-sales">POS 데이터 관리</Link>}
    </div>
  </FeatureShell>;
}
export function StaffStorePerformance() { return <StorePerformance staff/>; }
