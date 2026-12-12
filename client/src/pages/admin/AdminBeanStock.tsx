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

export function BeanStockList({ stock }: { stock: BeanStock[] }) {
  if (!stock.length) return <p className="erp-empty">직원 화면에서 관리할 원두를 추가하면 표시됩니다.</p>;
  return (
    <ul className="bean-stock-list">
      {stock.map(({ productId, name, grams, minimumGrams, updatedAt, updatedBy }) => {
        const low = grams !== null && minimumGrams !== null && grams <= minimumGrams;
        return (
          <li key={productId} className="bean-level" data-attention={low}>
            <div><strong>{name}</strong><strong>{grams === null ? "미입력" : kg(grams)}</strong></div>
            <p>{minimumGrams === null ? "기준 미설정" : `기준 ${kg(minimumGrams)}`}
              {low && <span>기준 재고 이하</span>}
            </p>
            {updatedAt !== null && <p>{fmtDate(updatedAt)}{updatedBy && ` · ${updatedBy}`}</p>}
          </li>
        );
      })}
    </ul>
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
