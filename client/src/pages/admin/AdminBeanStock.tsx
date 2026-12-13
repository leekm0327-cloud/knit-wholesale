import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import "@/components/admin-records.css";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fmtDate } from "@/lib/format";
import "./admin-management.css";

export type BeanStock = {
  productId: number;
  name: string;
  grams: number | null;
  minimumGrams: number | null;
  updatedAt: number | null;
  updatedBy: string;
};

const kg = (grams: number) => (grams / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 3 }) + " kg";

function isLow(row: BeanStock) {
  return row.grams !== null && row.minimumGrams !== null && row.grams <= row.minimumGrams;
}

export function BeanStockList({ stock }: { stock: BeanStock[] }) {
  const [filter, setFilter] = useState<"all" | "low" | "unknown">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const matches = stock.filter(row => matchesSearch(search, [row.name, row.updatedBy,
    row.updatedAt === null ? "" : fmtDate(row.updatedAt)]));
  const lowRows = matches.filter(isLow);
  const unknown = matches.filter(row => row.grams === null);
  const visible = filter === "all" ? matches : filter === "low" ? lowRows : unknown;
  if (sort === "qty") visible.sort((a,b) => (a.grams ?? Infinity) - (b.grams ?? Infinity));
  if (sort === "name") visible.sort((a,b) => a.name.localeCompare(b.name, "ko"));
  if (sort === "date") visible.sort((a,b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  if (!stock.length) return <p className="erp-empty">직원 화면에서 관리할 원두를 추가하면 표시됩니다.</p>;
  return (
    <>
    <div className="record-index no-print">
      <input aria-label="원두 재고 검색" type="search" placeholder="원두·입력자·날짜 검색"
        value={search} onChange={e => setSearch(e.target.value)} />
      <select aria-label="원두 재고 정렬" value={sort} onChange={e => setSort(e.target.value)}>
        <option value="default">기본순</option><option value="qty">재고 적은순</option>
        <option value="date">최근 입력순</option><option value="name">원두명순</option>
      </select>
      <ResetFilters active={!!search || filter !== "all" || sort !== "default"}
        reset={()=>{setSearch(""); setFilter("all"); setSort("default");}} />
    </div>
    <div className="ops-filters ops-stock" role="group" aria-label="재고 상태">
      <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>전체 {matches.length}</button>
      <button type="button" aria-pressed={filter === "low"} onClick={() => setFilter("low")}>기준 이하 {lowRows.length}</button>
      <button type="button" aria-pressed={filter === "unknown"} onClick={() => setFilter("unknown")}>미입력 {unknown.length}</button>
    </div>
    {!visible.length && <p role="status" className="erp-empty">해당하는 원두가 없습니다.</p>}
    <ul className="bean-stock-list">
      {visible.map(({ productId, name, grams, minimumGrams, updatedAt, updatedBy }) => {
        const low = grams !== null && minimumGrams !== null && grams <= minimumGrams;
        return (
          <li key={productId} className="bean-level" data-attention={low}>
            <div><strong>{name}</strong><strong>{grams === null ? "미입력" : kg(grams)}</strong></div>
            <p>{minimumGrams === null ? "기준 미설정" : `기준 ${kg(minimumGrams)}`}
              {low && <span>기준 재고 이하{minimumGrams > grams ? ` · ${kg(minimumGrams - grams)} 부족` : " · 기준과 같음"}</span>}
            </p>
            {updatedAt !== null && <p>{fmtDate(updatedAt)}{updatedBy && ` · ${updatedBy}`}</p>}
          </li>
        );
      })}
    </ul>
    </>
  );
}

// Mounted on demand. Reuse the operations query without altering its cached data.
export function ProductStockPanel() {
  const { data, isPending, isError, refetch } = useQuery<{ stock: BeanStock[] }>({
    queryKey: ["/api/admin/operations"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60000,
  });
  return (
    <section className="product-stock" id="product-stock" aria-labelledby="product-stock-title">
      <h2 id="product-stock-title">매장 원두 재고</h2>
      <p>직원이 실측해 입력한 수량입니다. 상품 판매 상태와 별도로 관리합니다.</p>
      {isError ? <p role="alert">재고를 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        : isPending ? <p role="status">재고 확인 중…</p>
        : <BeanStockList stock={data.stock} />}
    </section>
  );
}
