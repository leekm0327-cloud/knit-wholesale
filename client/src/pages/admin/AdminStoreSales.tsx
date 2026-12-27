import { orderRows, ReviewSelect, ReviewTools } from "./FinanceReview";
import { matchesSearch } from "@/components/AdminListTools";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { won, errMsg } from "@/lib/format";
import type { StoreSale, Sector } from "@shared/schema";
import { SECTOR_LABEL } from "@shared/schema";
import { Store, Trash2, Loader2 } from "lucide-react";

// 매장매출 입력에서 선택 가능한 부문 (매장·온라인만)
// 수기로 입력하는 매출 부문 (도매는 주문에서 자동 집계되므로 제외)
// 수기로 입력하는 매출 부문. 매장은 POS 업로드로 자동 반영되므로 '보정용'으로만 남긴다.
const STORE_SECTORS: Sector[] = ["online", "atelier", "consulting", "popup", "store"];
const SECTOR_OPTION_LABEL: Partial<Record<Sector, string>> = {
  store: "매장 (POS 자동 · 보정용)",
};

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function AdminStoreSales() {
  const [order,setOrder] = useState("default");
  const [scope,setScope] = useState("");
  const [term, setTerm] = useState("");
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";
  const { data: sales, isLoading, isError, refetch } = useQuery<StoreSale[]>({ queryKey: ["/api/admin/store-sales"], enabled: isOwner });

  const [saleDate, setSaleDate] = useState(todayStr());
  const [sector, setSector] = useState<Sector>("online");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const amt = Number(amount);
    if (!(amt >= 0) || amount === "") {
      toast({ variant: "destructive", title: "매출액을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/store-sales", {
        saleDate,
        sector,
        amount: Math.round(amt),
        memo,
      });
      toast({ title: "매출이 저장되었습니다.", description: "같은 날짜·부문은 덮어쓰기 됩니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/store-sales"] });
      setAmount("");
      setMemo("");
    } catch (e) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: StoreSale) {
    if (!confirm(`${s.saleDate} 매장매출을 삭제할까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/store-sales/${s.id}`);
      toast({ title: "매장매출이 삭제되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/store-sales"] });
    } catch (e) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(e) });
    }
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

  const needle = term.trim();
  const sectors = Array.from(new Set((sales ?? []).map(row => row.sector as Sector)));
  const results = orderRows((sales ?? []).filter(row =>
    (!scope || row.sector === scope) &&
    matchesSearch(term,[row.saleDate, row.memo, SECTOR_LABEL[row.sector as Sector],won(row.amount)])
  ), order, row=>row.saleDate, row=>row.amount);

  return (
    <AdminLayout>
      <div className="admin-desk erp-page desk-page desk-storesales">
        <div className="eyebrow">Other Sales</div>
        <h1 className="desk-title">기타매출 입력</h1>
        <AdminFold id="AdminStoreSales.tsx-intro-0"><p className="mb-2 text-sm text-muted-foreground">
          온라인·아뜰리에·컨설팅·팝업처럼 <strong className="text-foreground">주문 시스템과 POS를 거치지 않는 매출</strong>을 기록합니다.
          금액은 부가세 포함으로 입력하시면 손익에는 공급가액으로 반영됩니다.
          같은 날짜·같은 부문은 덮어쓰기 되니, 건별로 남기시려면 메모에 내용을 적어 주세요.
        </p></AdminFold>
        {/* 입력 폼 */}
        <details className="desk-fold">
          <summary>일별 매출 등록</summary>
        <p className="desk-note mb-4">
          <strong className="text-foreground">매장 매출은 입력하지 않으셔도 됩니다.</strong> <a className="fin-link" href="#/admin/auto-ledger">매출·비용 자동 반영</a>을 켜면 토스포스에서 매일 들어오고, 켜지 않았다면 POS 매출 분석에서 엑셀을 올리시면 됩니다.
          도매 매출도 주문에서 자동 집계됩니다. 온라인몰과 스마트스토어는 <a className="fin-link" href="#/admin/online-sales">온라인 매출 반영</a>을 켜면 매일 저절로 들어옵니다. 매장 값을 직접 고쳐야 할 때만 부문에서 ‘매장(보정용)’을 선택하세요 —
          같은 기간 POS를 다시 올리면 그 값으로 덮어써집니다.
        </p>

          <p className="desk-note" data-alert="true">같은 날짜에 같은 부문을 저장하면 기존 금액이 바뀝니다.</p>
          <Card className="mb-6 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="knit-sales-date" className="text-xs">매출일 *</Label>
              <Input id="knit-sales-date" type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} data-testid="input-sale-date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-sales-sector" className="text-xs">부문 *</Label>
              <select id="entry-sales-sector"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={sector}
                onChange={(e) => setSector(e.target.value as Sector)}
                data-testid="select-sale-sector"
              >
                {STORE_SECTORS.map((s) => (
                  <option key={s} value={s}>{SECTOR_OPTION_LABEL[s] ?? SECTOR_LABEL[s]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="knit-sales-amount" className="text-xs">매출액 *</Label>
              <Input id="knit-sales-amount" type="number" step="1" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" data-testid="input-sale-amount" />
            </div>
          </div>
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="entry-sales-memo" className="text-xs">메모</Label>
            <Textarea id="entry-sales-memo" value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="비고" data-testid="input-sale-memo" />
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={submit} disabled={busy} data-testid="button-submit-sale">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              저장
            </Button>
          </div>
        </Card>
        </details>

        {/* 목록 */}
        <Card className="overflow-hidden">
          <h2 className="font-semibold">매출 목록</h2>
          <ReviewTools active={!!term || !!scope || order!=="default"}
            reset={()=>{setTerm("");setScope("");setOrder("default")}}
            info={!isLoading && !isError ? <>{results.length}건 · 표시 합계 <strong>{won(results.reduce((s,r)=>s+r.amount,0))}</strong></> : undefined}>
            <input type="search" placeholder="매출일·부문·금액·메모 검색" aria-label="매출 목록 검색" value={term} onChange={e => setTerm(e.target.value)} />
            <ReviewSelect label="매출 부문 필터" value={scope} change={setScope}
              options={[["","전체 부문"],...sectors.filter(Boolean).map(k=>[k,SECTOR_LABEL[k] ?? k] as const)]}/>
            <ReviewSelect label="매출 정렬" value={order} change={setOrder}/>
          </ReviewTools>
          {isError ? <p className="desk-empty" role="alert">목록을 불러오지 못했습니다. <button onClick={() => void refetch()}>다시 조회</button></p> : isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : (needle || scope) && !results.length ? <p className="desk-empty">검색 결과가 없습니다.</p> : !sales || sales.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Store className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">등록된 매출이 없습니다.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="desk-table desk-other-sales finance-rows w-full min-w-[480px] text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">매출일</th>
                    <th className="px-4 py-2 text-left font-medium">부문</th>
                    <th className="px-4 py-2 text-left font-medium">메모</th>
                    <th className="px-4 py-2 text-right font-medium">매출액</th>
                    <th className="px-4 py-2 text-right font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((s) => (
                    <tr key={s.id} data-testid={`row-sale-${s.id}`}>
                      <td data-label="매출일" className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{s.saleDate}</td>
                      <td data-label="부문" className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {SECTOR_LABEL[(s as any).sector as Sector] ?? "-"}
                        {(s.memo || "").includes("POS 자동") && (
                          <span className="ml-1.5 text-xs text-muted-foreground">POS 자동</span>
                        )}
                      </td>
                      <td data-label="메모" className="px-4 py-3 text-xs text-muted-foreground truncate max-w-[220px]">{s.memo || "-"}</td>
                      <td data-label="매출액" className="px-4 py-3 text-right font-display tabular font-semibold text-foreground">{won(s.amount)}</td>
                      <td data-label="" className="px-4 py-3 text-right">
                        <Button variant="ghost" size="icon" onClick={() => remove(s)} aria-label={`${s.saleDate} ${s.memo || "매출"} 삭제`} data-testid={`button-delete-sale-${s.id}`}>
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
}
