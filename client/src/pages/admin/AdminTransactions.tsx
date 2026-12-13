import "./account-review.css";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { LoadError } from "@/components/LoadError";
import { StatementTools } from "@/components/DocumentTools";
import type { PublicCustomer } from "@shared/schema";
import "./admin-receivables.css";

export default function AdminTransactions() {
  const [customerId, setCustomerId] = useState(() => {
    const selected = window.history.state?.statementCustomerId;
    return Number.isSafeInteger(selected) && selected > 0 ? String(selected) : "";
  });
  const [search, setSearch] = useState("");
  const { data: customers, isLoading, isError, refetch } = useQuery<PublicCustomer[]>({
    queryKey: ["/api/admin/customers"],
  });
  const matches = (customers ?? []).filter(c => matchesSearch(search,[c.businessName,c.managerName,c.phone,c.bizRegNo]));
  const selected = !isError && matches.some(c => String(c.id) === customerId) ? customerId : "";

  const current = selected ? matches.find(c => String(c.id)===selected) : undefined;
  const choose = (id:number) => setCustomerId(String(id));
  return (
    <AdminLayout>
      <div className="flow-page erp-page ar-page">
        <div className="no-print">
          <div className="eyebrow">Transactions</div>
          <h1>거래내역서</h1>
        </div>
        <StatementTools customerId={selected}>
          {isLoading ? <p role="status">거래처를 불러오고 있습니다.</p> : isError ? (
            <LoadError compact onRetry={() => void refetch()} title="거래처 목록을 불러오지 못했습니다." />
          ) : (
            <div className="doc-customer">
              <label>거래처 검색
                <input type="search" aria-label="거래내역서 거래처 검색" placeholder="상호·담당자·연락처·사업자번호" value={search} onChange={e => {
                  setSearch(e.target.value);
                  setCustomerId("");
                }} />
              </label>
              <label>거래처 선택 <span role="status">{matches.length}곳</span>
                <select id="statement-customer" data-testid="select-customer" value={selected}
                  disabled={!matches.length} required onChange={e => setCustomerId(e.target.value)}>
                  <option value="">{matches.length ? "거래처를 선택하세요" : "일치하는 거래처가 없습니다"}</option>
                  {matches.map(c => <option key={c.id} value={c.id}>{c.businessName}{c.managerName ? " · "+c.managerName : ""}</option>)}
                </select>
              </label>
              {current ? <p className="statement-target" role="status">
                <strong>{current.businessName}</strong> {[current.managerName,current.phone,current.bizRegNo].filter(Boolean).join(" · ")}
              </p> : !!search.trim() && matches.length>0 && matches.length<=5 && <div className="statement-picks" role="group" aria-label="검색 결과에서 거래처 선택">
                {matches.map(c=><button type="button" key={c.id} onClick={()=>choose(c.id)}>
                  <strong>{c.businessName}</strong><span>{[c.managerName,c.phone,c.bizRegNo].filter(Boolean).join(" · ")}</span>
                </button>)}
              </div>}
              <ResetFilters active={!!search || !!selected} reset={()=>{setSearch("");setCustomerId("")}}/>
            </div>
          )}
        </StatementTools>
      </div>
    </AdminLayout>
  );
}
