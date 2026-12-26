import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { OnlineError, OnlineHeading } from "@/components/orders/OnlineOrderView";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { errMsg, won } from "@/lib/format";
import type { TeaAction, TeaCatalog, TeaState } from "@shared/tea-catalog";
import "./shop-care.css";

const KEY = ["/api/admin/tea-catalog"];
const STATE: Record<TeaState, string> = { none: "등록 전", on: "판매 중", soldout: "품절", hidden: "숨김" };

export default function AdminTeaCatalog() {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [armed, setArmed] = useState(false);
  const query = useQuery<TeaCatalog>({ queryKey: KEY, staleTime: 0, retry: false });
  const items = query.data?.items ?? [];
  const missing = items.filter(i => i.state === "none").length;
  const visible = items.filter(i => i.state === "on" || i.state === "soldout").length;
  const mix = query.data?.mixMinimum ?? 0;

  async function run(action: TeaAction) {
    setArmed(false); setBusy(true); setError("");
    try {
      cache.setQueryData<TeaCatalog>(KEY, await (await apiRequest("POST", KEY[0], { action })).json());
      void cache.invalidateQueries({ queryKey: ["/api/products"] });
      void cache.invalidateQueries({ queryKey: ["/api/product-categories"] });
    } catch (e) { setError(errMsg(e)); void query.refetch(); }
    finally { setBusy(false); }
  }

  return <AdminLayout><div className="erp-page online-page work-list shop-care">
    <OnlineHeading channel="Teknita" title="테니타 차 등록" busy={query.isFetching || busy} refresh={() => void query.refetch()} />
    <p className="on-note">잎차 6개를 도매 상품으로 등록합니다. 등록하면 모든 거래처의 상품 발주 화면에 바로 나옵니다.</p>
    {error && <OnlineError message={error} />}
    {query.isPending && <p role="status">등록 상태를 확인하고 있습니다.</p>}
    {query.isError && <OnlineError message={errMsg(query.error)} retry={() => void query.refetch()} />}
    {[["200", "200g", "1봉부터"], ["30", "30g", mix > 0 ? `섞어서 ${mix}개부터` : "수량 제한 없음"]].map(([size, title, rule]) => {
      const rows = items.filter(i => i.sku.endsWith("-" + size));
      return rows.length > 0 && <section className="care-card" key={size}>
        <header><h2>{title}</h2><span>{rule}</span></header>
        <table className="tea-table"><thead><tr><th scope="col">상품</th><th scope="col">부가세 별도</th><th scope="col">상태</th></tr></thead>
          <tbody>{rows.map(i => <tr key={i.sku} data-testid={"tea-" + i.sku}><th scope="row">{i.name}</th><td>{won(i.price)}</td><td>{STATE[i.state]}</td></tr>)}</tbody></table>
      </section>;
    })}
    {items.length > 0 && <section className="care-card">
      <div className="care-actions">
        {missing > 0 && (armed
          ? <Button disabled={busy} onClick={() => run("register")}>한 번 더 눌러 {missing}개 등록</Button>
          : <Button disabled={busy} onClick={() => setArmed(true)}>{busy ? "처리 중" : `차 ${missing}개 등록`}</Button>)}
        {visible > 0 && <Button variant="outline" disabled={busy} onClick={() => run("hide")}>모두 숨기기</Button>}
        {items.some(i => i.state === "hidden") && <Button variant="outline" disabled={busy} onClick={() => run("show")}>다시 보이기</Button>}
      </div>
      <p>등록한 뒤 가격, 사진, 매입원가는 <Link href="/admin/products" className="underline underline-offset-4">상품 관리</Link>에서 고칩니다.</p>
    </section>}
  </div></AdminLayout>;
}
