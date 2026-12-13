import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-receivables.css";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { won, fmtDate, errMsg } from "@/lib/format";
import type { CustomerBalance, LedgerRow, Payment } from "@shared/schema";
import { ArrowLeft, Trash2, FileText } from "lucide-react";
import { PaymentDialog } from "@/components/PaymentDialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface LedgerResponse {
  balance: CustomerBalance;
  rows: LedgerRow[];
  payments: Payment[];
}

const METHOD_LABEL: Record<string, string> = {
  transfer: "계좌이체",
  cash: "현금",
  card: "카드",
  other: "기타",
};

export default function AdminCustomerLedger() {
  const [, params] = useRoute("/admin/customers/:id/ledger");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const customerId = params ? Number(params.id) : 0;
  const [payOpen, setPayOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery<LedgerResponse>({
    queryKey: ["/api/admin/customers", customerId, "ledger"],
    enabled: customerId > 0,
  });

  async function deletePayment(p: Payment) {
    if (!confirm(`${p.paidAt} ${won(p.amount)} 입금 내역을 삭제할까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/payments/${p.id}`);
      toast({ title: "입금 내역이 삭제되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/customers", customerId, "ledger"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/balances"] });
    } catch (e) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(e) });
    }
  }

  const [term, setTerm] = useState("");
  const entries = (data?.rows ?? []).filter(r => {
    const fields = r.kind === "order" ? ["주문", r.orderNo, r.status === "pending" ? "미처리" : r.status === "cancelled" ? "취소" : ""] : ["입금", METHOD_LABEL[r.method] ?? r.method, r.memo];
    return matchesSearch(term, [fmtDate(r.date), ...fields]);
  });
  const b = data?.balance;
  const payments = new Map(data?.payments.map(p => [p.id, p]));

  return (
    <AdminLayout>
      <div className="flow-page erp-page ar-page">
        <button className="ar-back" onClick={() => navigate("/admin/balances")}>
          <ArrowLeft size={15} />채권 관리
        </button>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : isError || !b || !data ? (
          <p className="ar-message" role="alert">거래 원장을 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : (
          <>
            <div className="ar-heading">
              <div>
                <div className="eyebrow">Ledger</div>
                <h1>{b.businessName}</h1>
                <p>{[b.managerName, b.phone].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="ar-actions">
                <Button variant="outline" onClick={() => navigate("/admin/transactions", { state: { statementCustomerId: customerId } })}>
                  거래내역서
                </Button>
                <Button onClick={() => setPayOpen(true)} data-testid="button-open-payment">입금 등록</Button>
              </div>
            </div>

            <dl className="ar-summary" aria-label="거래처 잔액">
              <div>
                <dt>{b.balance > 0 ? "미수금" : b.balance < 0 ? "선입금" : "정산 완료"}</dt>
                <dd data-due={b.balance > 0} data-credit={b.balance < 0}>{won(b.balance)}</dd>
              </div>
              <div><dt>누적 청구</dt><dd>{won(b.totalOrdered)}</dd></div>
              <div><dt>누적 입금</dt><dd>{won(b.totalPaid)}</dd></div>
            </dl>

            <div className="ar-heading">
              <h2>거래 원장</h2><p>{data.rows.length}건</p>
            </div>
            <div className="flow-tools no-print">
                <input type="search" value={term} aria-label="거래 원장 검색" placeholder="일자·주문번호·입금 수단·메모" onChange={e=>setTerm(e.target.value)}/>
                <ResetFilters active={!!term} reset={()=>setTerm("")}/>
                {term && <span role="status">{entries.length}건 표시 · 잔액은 각 거래 당시 기준입니다.</span>}
              </div>
              {term && !entries.length ? <p className="py-5">일치하는 거래가 없습니다.</p> : data.rows.length === 0 ? (
              <p className="ar-message">거래 내역이 없습니다.</p>
            ) : (
              <table className="ar-ledger" aria-label="거래 원장" role="table">
                <thead role="rowgroup"><tr role="row">
                  {["일자", "구분", "청구", "입금", "잔액", "관리"].map(label =>
                    <th key={label} scope="col" role="columnheader">{label}</th>
                  )}
                </tr></thead>
                <tbody role="rowgroup">
                  {entries.map(r => {
                    const payment = r.kind === "payment" ? payments.get(r.id) : undefined;
                    return (
                      <tr key={`${r.kind}-${r.id}`} role="row" data-kind={r.kind} data-testid={`row-ledger-${r.kind}-${r.id}`}>
                        <td role="cell">{fmtDate(r.date)}</td>
                        <td role="cell">
                          {r.kind === "order" ? (
                            <div className="ar-description">
                              <button onClick={() => navigate(`/admin/orders/${r.id}`)}>주문 {r.orderNo}</button>
                              {r.status === "pending" && <span data-due="true">미처리</span>}
                              {r.status === "cancelled" && <span>취소 · 청구 제외</span>}
                            </div>
                          ) : (
                            <div className="ar-description">
                              <strong data-credit="true">입금</strong>
                              <span>{METHOD_LABEL[r.method] ?? r.method}</span>
                              {r.memo && <p>{r.memo}</p>}
                            </div>
                          )}
                        </td>
                        <td role="cell"><span aria-hidden="true">청구</span>{r.debit > 0 ? won(r.debit) : "—"}</td>
                        <td role="cell"><span aria-hidden="true">입금</span>{r.credit > 0 ? `-${won(r.credit)}` : "—"}</td>
                        <td role="cell" data-due={r.balance > 0} data-credit={r.balance < 0}><span aria-hidden="true">잔액</span>{won(r.balance)}</td>
                        <td role="cell">
                          {r.kind === "order" ? (
                            <Button variant="ghost" size="icon" onClick={() => navigate(`/admin/orders/${r.id}`)} aria-label="주문 상세">
                              <FileText />
                            </Button>
                          ) : (
                            <Button variant="ghost" size="icon" disabled={!payment} onClick={() => payment && deletePayment(payment)}
                              aria-label="입금 삭제" data-testid={`button-delete-payment-${r.id}`}>
                              <Trash2 />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <PaymentDialog
        open={payOpen}
        customerId={customerId}
        businessName={b?.businessName ?? ""}
        defaultAmount={Math.max(0, b?.balance ?? 0)}
        onClose={() => setPayOpen(false)}
      />
    </AdminLayout>
  );
}
