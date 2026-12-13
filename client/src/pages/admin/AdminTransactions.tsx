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
  const matches = (customers ?? []).filter(c => matchesSearch(search,[c.businessName,c.managerName,c.phone]));
  const selected = !isError && matches.some(c => String(c.id) === customerId) ? customerId : "";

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
                <input type="search" placeholder="상호·담당자·연락처" value={search} onChange={e => {
                  setSearch(e.target.value);
                  setCustomerId("");
                }} />
              </label>
              <label>거래처 선택 <span role="status">{matches.length}곳</span>
                <select id="statement-customer" data-testid="select-customer" value={selected}
                  disabled={!matches.length} required onChange={e => setCustomerId(e.target.value)}>
                  <option value="">{matches.length ? "거래처를 선택하세요" : "일치하는 거래처가 없습니다"}</option>
                  {matches.map(c => <option key={c.id} value={c.id}>{c.businessName}</option>)}
                </select>
              </label>
              <ResetFilters active={!!search} reset={()=>{setSearch("");setCustomerId("")}}/>
            </div>
          )}
        </StatementTools>
      </div>
    </AdminLayout>
  );
}
