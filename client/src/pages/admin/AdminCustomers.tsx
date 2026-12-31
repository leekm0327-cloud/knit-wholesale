import "./account-review.css";
import { LocateRow, SectionLinks } from "@/components/AdminDeskTools";
import { matchesSearch, ListRetry, ResetFilters } from "@/components/AdminListTools";
import "./customer-prices.css";
import "./admin-management.css";
import { AdminFold } from "@/components/AdminFold";
import { useEffect, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { won, fmtDate, errMsg } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import type { PublicCustomer, Order, OrderItem, CustomerBalance, Product, CustomerPrice } from "@shared/schema";
import { Building2, FileText, Wallet, Tag, ChevronDown, ChevronUp, Plus, Loader2, Pencil, Mail, Trash2, ArrowDown, ArrowUp, ArrowUpDown, MessagesSquare, Link2 as LinkIcon, KeyRound } from "lucide-react";

type SortKey = "businessName" | "balance" | "createdAt";
type SortDir = "asc" | "desc";

export default function AdminCustomers() {
  const [, navigate] = useLocation();
  const { data: customers, isLoading, isError, refetch } = useQuery<PublicCustomer[]>({ queryKey: ["/api/admin/customers"] });
  const { data: balanceData, isError: balanceError, refetch: retryBalances } = useQuery<{ balances: CustomerBalance[] }>({ queryKey: ["/api/admin/balances"] });
  function retryList() {
    void refetch();
    if (balanceError) void retryBalances();
  }
  const balanceMap = useMemo(() => new Map((!balanceError && balanceData ? balanceData.balances : [])
    .map((b) => [b.customerId, b.balance])), [balanceData, balanceError]);
  const [detailId, setDetailId] = useState<number | null>(null);
  // 메일 설정 진단 — 재설정 메일이 왜 안 나가는지 이 화면에서 바로 알 수 있게
  const { data: mail } = useQuery<{ configured: boolean; from: string; note: string }>({
    queryKey: ["/api/admin/mail-status"],
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState<PublicCustomer | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [canDelete, setCanDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // 검색 + 정렬 상태
  const [scope,setScope] = useState("");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const qc = useQueryClient();

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "businessName" ? "asc" : "desc");
    }
  }

  const filtered = useMemo(() => {
    const list = customers ?? [];
    const searched = list.filter(c => {
      const balance = balanceError ? undefined : balanceMap.get(c.id);
      if (scope && balanceData && !balanceError) {
        if (balance === undefined || (scope==="due" ? balance<=0 : scope==="advance" ? balance>=0 : balance!==0)) return false;
      }
      return matchesSearch(search,[c.businessName,c.managerName,c.phone,c.bizRegNo,c.email,c.packageName && `전용 패키지 ${c.packageName}`,
        balance===undefined ? "" : won(balance)]);
    });
    return [...searched].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "businessName") {
        cmp = a.businessName.localeCompare(b.businessName, "ko");
      } else if (sortKey === "balance") {
        const left = balanceMap.get(a.id), right = balanceMap.get(b.id);
        if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
        cmp = left - right;
      } else {
        cmp = a.createdAt - b.createdAt;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [customers, search, sortKey, sortDir, balanceMap, balanceData, balanceError, scope]);

  async function handleDelete(id: number) {
    setDeleting(true);
    try {
      await apiRequest("DELETE", `/api/admin/customers/${id}`, {});
      qc.invalidateQueries({ queryKey: ["/api/admin/customers"] });
      qc.invalidateQueries({ queryKey: ["/api/admin/balances"] });
    } catch (e: any) {
      alert("삭제 실패: " + errMsg(e));
    } finally {
      setDeleting(false);
      setDeleteId(null);
    }
  }

  // B-3: 샘플(사업자) 수동 승인
  const [approvingId, setApprovingId] = useState<number | null>(null);
  async function handleApprove(id: number) {
    setApprovingId(id);
    try {
      await apiRequest("PATCH", `/api/admin/customers/${id}/approve-sample`, {});
      qc.invalidateQueries({ queryKey: ["/api/admin/customers"] });
    } catch (e: any) {
      alert("승인 실패: " + (e?.message ?? ""));
    } finally {
      setApprovingId(null);
    }
  }

  // B-3: 승인 대기(사업자 미검증) 거래처 목록
  const pendingApproval = useMemo(
    () => (customers ?? []).filter((c) => c.bizVerified !== 1),
    [customers],
  );

  const SortBtn = ({ k, children }: { k: SortKey; children: React.ReactNode }) => (
    <button
      onClick={() => toggleSort(k)}
      className="customer-sort"
      data-active={sortKey === k}
    >
      {children}
      {sortKey !== k ? <ArrowUpDown size={13} /> : sortDir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
    </button>
  );

  return (
    <AdminLayout>
      <div className="account-directory erp-page work-list">
        <div className="management-heading">
          <div>
            <div className="eyebrow">Customers</div>
            <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">거래처 관리</h1>
            <AdminFold id="AdminCustomers.tsx-intro-0"><p className="text-sm text-muted-foreground">가입한 거래처 목록과 상세 정보입니다.</p></AdminFold>
          </div>
          <Button onClick={() => setCreateOpen(true)} data-testid="button-create-customer">
            <Plus className="mr-1.5 h-4 w-4" /> 거래처 등록
          </Button>
        </div>

        {mail && (!mail.configured || mail.from.endsWith("@resend.dev")) && (
          <div
            className="account-mail-notice"
            data-testid="banner-mail-warning"
          >
            <b className="font-semibold">비밀번호 재설정 메일이 거래처에게 배달되지 않는 상태입니다.</b>
            <br />
            {mail.note}
            <br />
            <span className="text-amber-800">
              보내는 주소: {mail.from} · 지금은 각 거래처의 &lsquo;재설정 링크 복사&rsquo;로 링크를 만들어 카카오톡으로
              보내주세요.
            </span>
          </div>
        )}

        {/* B-3: 샘플 승인 대기 목록 (사업자 미검증 거래처) */}
        {pendingApproval.length > 0 && (
          <details className="account-pending" open={pendingApproval.length <= 3 && !search.trim()}>
            <summary>샘플 승인 대기 <strong>{pendingApproval.length}건</strong></summary>
            <p>사업자등록번호 자동 검증에 실패했습니다. 사업자 정보를 확인한 후 승인하세요.</p>
            <div>
              {pendingApproval.map((c) => (
                <div
                  key={c.id}
                  className="account-pending-row"
                  data-testid={`row-pending-${c.id}`}
                >
                  <div className="min-w-0">
                    <button
                      onClick={() => navigate(`/admin/customers/${c.id}/overview`)}
                      className="text-sm font-semibold text-foreground hover:underline"
                    >
                      {c.businessName}
                    </button>
                    <div className="text-xs text-muted-foreground">
                      {c.managerName} · {c.phone} · <span>사업자 {c.bizRegNo || "미입력"}</span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleApprove(c.id)}
                    disabled={approvingId === c.id}
                    data-testid={`button-approve-sample-${c.id}`}
                  >
                    {approvingId === c.id && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                    승인
                  </Button>
                </div>
              ))}
            </div>
          </details>
        )}

        <div className="account-toolbar directory-filters">
          <Input
            type="search"
            aria-label="거래처 상호, 담당자, 연락처, 사업자번호, 이메일, 잔액 검색"
            placeholder="상호·담당자·연락처·잔액"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-customer-search"
          />
          <select aria-label="거래처 잔액 상태" value={balanceData && !balanceError ? scope : ""} disabled={!balanceData || balanceError}
            onChange={e=>setScope(e.target.value)}>
            <option value="">전체 잔액</option><option value="due">미수금 있음</option>
            <option value="advance">선입금 있음</option><option value="zero">잔액 0원</option>
          </select>
          <select
            id="customer-mobile-sort"
            aria-label="거래처 정렬"
            value={`${sortKey}-${sortDir}`}
            onChange={(e) => {
              const [key, direction] = e.target.value.split("-") as [SortKey, SortDir];
              setSortKey(key);
              setSortDir(direction);
            }}
          >
            <option value="createdAt-desc">최근 가입순</option>
            <option value="createdAt-asc">먼저 가입순</option>
            <option value="businessName-asc">상호명순</option>
            <option value="businessName-desc">상호명 역순</option>
            <option value="balance-desc">잔액 높은순</option>
            <option value="balance-asc">잔액 낮은순</option>
          </select>
          <ResetFilters active={!!search || !!scope || sortKey!=="createdAt" || sortDir!=="desc"}
            reset={()=>{setSearch("");setScope("");setSortKey("createdAt");setSortDir("desc");}}/>
          {!isLoading && !isError && <p role="status">{search.trim() || (scope && balanceData && !balanceError) ? "검색 결과" : "전체 거래처"} <strong>{filtered.length}곳</strong></p>}
        </div>

        {balanceError && !isError && <ListRetry subject="거래처 잔액" retry={retryBalances} />}
        {isError ? (
          <ListRetry subject="거래처" retry={retryList} />
        ) : isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-none" />)}
          </div>
        ) : !filtered || filtered.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-16 text-center">
            <Building2 className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {search || scope ? "검색 결과가 없습니다." : "등록된 거래처가 없습니다."}
            </p>
          </Card>
        ) : (
          <>
            {/* === 데스크탑 테이블 (lg 이상) === */}
            <div className="hidden lg:block">
              <table className="customer-table" aria-label="거래처 목록">
                <thead>
                  <tr>
                    <th aria-sort={sortKey === "businessName" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                      <SortBtn k="businessName">상호명</SortBtn>
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">담당자 / 연락처</th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">기본배송지</th>
                    <th aria-sort={sortKey === "balance" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                      <SortBtn k="balance">거래 잔액</SortBtn>
                    </th>
                    <th aria-sort={sortKey === "createdAt" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                      <SortBtn k="createdAt">가입일</SortBtn>
                    </th>
                    <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => {
                    const balance = balanceMap.get(c.id) ?? 0;
                    return (
                      <tr
                        key={c.id}
                        className="hover:bg-muted/20 transition-colors"
                        data-testid={`row-customer-${c.id}`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => navigate(`/admin/customers/${c.id}/overview`)}
                              className="text-sm font-semibold text-foreground hover:underline underline-offset-2"
                              data-testid={`link-customer-${c.id}`}
                            >
                              {c.businessName}
                            </button>
                            {(c as any).isStore ? (
                              <span className="account-internal">매장</span>
                            ) : null}
                            {c.packageName ? <span className="account-internal" title={c.packageName}>전용 패키지</span> : null}
                            <ApprovalBadge verified={c.bizVerified === 1} />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          <div className="text-xs">{c.managerName}</div>
                          <div className="text-xs">{c.phone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="max-w-[200px] truncate text-xs text-muted-foreground">{c.defaultAddress || "—"}</p>
                        </td>
                        <td className={`px-4 py-3 text-right font-ui text-sm font-semibold tabular ${balance > 0 ? "text-destructive" : "text-foreground"}`}>
                          {balanceMap.has(c.id) ? (balance < 0 ? "선입금 " : "") + won(Math.abs(balance)) : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{fmtDate(c.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setEditCustomer(c)}
                              className="inline-flex items-center gap-0.5 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                              data-testid={`button-edit-customer-${c.id}`}
                            >
                              <Pencil className="h-3 w-3" /> 수정
                            </button>
                            <button
                              onClick={() => navigate(`/admin/customers/${c.id}/ledger`)}
                              className="inline-flex items-center gap-0.5 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                              data-testid={`button-ledger-${c.id}`}
                            >
                              <Wallet className="h-3 w-3" /> 원장
                            </button>
                            <button
                              onClick={() => navigate(`/admin/chat/${c.id}`)}
                              className="inline-flex items-center gap-0.5 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                              data-testid={`button-chat-${c.id}`}
                            >
                              <MessagesSquare className="h-3 w-3" /> 채팅
                            </button>
                            <button
                              onClick={() => setDeleteId(c.id)}
                              className="inline-flex items-center gap-0.5 rounded border border-destructive/40 px-2 py-1 text-[11px] font-medium text-destructive hover:bg-destructive/10"
                              data-testid={`button-delete-customer-${c.id}`}
                            >
                              <Trash2 className="h-3 w-3" /> 삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="border-b border-border" />
            </div>

            {/* === 모바일 카드 (lg 미만) === */}
            <div className="account-mobile lg:hidden">
              {filtered.map((c) => {
                const balance = balanceMap.get(c.id) ?? 0;
                return (
                  <Card
                    key={c.id}
                    className="account-row"
                    onClick={() => navigate(`/admin/customers/${c.id}/overview`)}
                    data-testid={`card-customer-${c.id}`}
                  >
                    <div className="account-identity">
                      <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/admin/customers/${c.id}/overview`); }}>
                        {c.businessName}
                      </button>
                      {(c as any).isStore ? <span className="account-internal">매장</span> : null}
                      {c.packageName ? <span className="account-internal">전용 패키지</span> : null}
                      <ApprovalBadge verified={c.bizVerified === 1} />
                    </div>
                    <div className="account-contact">
                      <p>{c.managerName} · {c.phone}</p>
                      <p>{c.email}</p>
                      <p>{c.defaultAddress || "배송지 미등록"}</p>
                    </div>
                    <div className="account-amount">
                      <span>가입일 {fmtDate(c.createdAt)}</span>
                      <span>{balance < 0 ? "선입금" : balance > 0 ? "미수금" : "잔액"} <strong data-attention={balance > 0}>{balanceMap.has(c.id) ? won(Math.abs(balance)) : "—"}</strong></span>
                    </div>
                    <div>
                      <div className="account-actions">
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditCustomer(c); }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
                          data-testid={`button-edit-customer-mobile-${c.id}`}
                        >
                          <Pencil className="h-3 w-3" /> 수정
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); navigate(`/admin/customers/${c.id}/ledger`); }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
                          data-testid={`button-ledger-mobile-${c.id}`}
                        >
                          <Wallet className="h-3 w-3" /> 원장
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); navigate(`/admin/chat/${c.id}`); }}
                          data-testid={`button-chat-mobile-${c.id}`}
                        >
                          <MessagesSquare size={14} /> 채팅
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setDeleteId(c.id); }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive hover:underline"
                          data-testid={`button-delete-customer-mobile-${c.id}`}
                        >
                          <Trash2 className="h-3 w-3" /> 삭제
                        </button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      <CustomerDetail id={detailId} onClose={() => setDetailId(null)} onOpenOrder={(oid) => { setDetailId(null); navigate(`/admin/orders/${oid}`); }} />
      <CreateCustomerDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      <EditCustomerDialog customer={editCustomer} onClose={() => setEditCustomer(null)} />

      {/* 삭제 확인 다이얼로그 — 지워지는 것과 남는 것을 먼저 보여 준다 */}
      <Dialog open={deleteId != null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="admin-panel max-w-sm">
          <DialogHeader className="panel-head">
            <DialogTitle>거래처 삭제</DialogTitle>
          </DialogHeader>
          {deleteId != null && <ErasureSummary id={deleteId} balance={balanceMap.get(deleteId)} onReady={setCanDelete} />}
          <DialogFooter className="panel-actions">
            <Button variant="outline" onClick={() => setDeleteId(null)}>취소</Button>
            <Button variant="destructive" disabled={!canDelete || deleting} onClick={() => deleteId && handleDelete(deleteId)}>{deleting ? "삭제 중…" : "삭제"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}

type Erasure = {
  businessName: string; openOrders: number; recentOrders: number; keptOrders: number; keptPayments: number;
  chats: number; visits: number; inquiries: number; posts: number;
};

function ErasureSummary({ id, balance, onReady }: { id: number; balance?: number; onReady: (ok: boolean) => void }) {
  const { data, isError, isFetching, refetch } = useQuery<Erasure>({ queryKey: [`/api/admin/customers/${id}/erasure`], gcTime: 0 });
  const ready = !!data && !isError && !isFetching && data.openOrders === 0;
  useEffect(() => { onReady(ready); return () => onReady(false); }, [ready, onReady]);
  if (isError)
    return <p className="text-sm" role="alert">삭제할 내용을 불러오지 못했습니다. <button type="button" className="underline" onClick={() => refetch()}>다시 시도</button></p>;
  if (!data) return <p className="text-sm text-muted-foreground" role="status">삭제할 내용을 확인하고 있습니다.</p>;
  if (data.openOrders)
    return <p className="break-keep text-sm" role="alert"><strong>{data.businessName}</strong>에 진행 중인 주문이 {data.openOrders}건 있습니다. 처리완료하거나 취소한 뒤 삭제해 주세요.</p>;
  const removed = [
    ["채팅", data.chats, "개"], ["방문 신청", data.visits, "건"], ["문의", data.inquiries, "건"], ["게시글과 댓글", data.posts, "개"],
  ].filter(([, n]) => n).map(([label, n, unit]) => `${label} ${n}${unit}`);
  return (
    <div className="space-y-3 break-keep text-sm" data-testid="erasure-summary">
      <p><strong>{data.businessName}</strong> 거래처를 삭제할까요? 되돌릴 수 없습니다.</p>
      <p><strong>지워지는 것</strong><br />계정과 연락처, 배송지{removed.length ? `, ${removed.join(", ")}` : ""}</p>
      <p><strong>남는 것</strong><br />주문 {data.keptOrders}건, 입금 {data.keptPayments}건, 세금계산서 기록. 주문에 적힌 담당자명, 연락처, 배송지와 요청 사항은 지웁니다.</p>
      {(balance ? balance > 0 : false) && <p role="alert">받지 못한 금액이 <strong>{won(balance!)}</strong> 있습니다. 삭제하면 미수금 목록에서도 사라집니다.</p>}
      {data.recentOrders > 0 && <p role="alert">최근 60일 안에 처리한 주문이 {data.recentOrders}건 있습니다. 배송과 세금계산서 발행이 끝났는지 먼저 확인해 주세요.</p>}
    </div>
  );
}

const EMPTY_FORM = {
  businessName: "",
  managerName: "",
  phone: "",
  email: "",
  bizRegNo: "",
  defaultAddress: "",
  password: "",
  isStore: false,
  packageName: "",
};

function CreateCustomerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({ ...EMPTY_FORM });

  useEffect(() => {
    if (open) setForm({ ...EMPTY_FORM });
  }, [open]);

  const set = (k: Exclude<keyof typeof EMPTY_FORM, "isStore">) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [k]: e.target.value }));

  const createMut = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/customers", {
        businessName: form.businessName.trim(),
        managerName: form.managerName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        bizRegNo: form.bizRegNo.trim(),
        defaultAddress: form.defaultAddress.trim(),
        password: form.password,
        isStore: form.isStore,
        packageName: form.packageName.trim(),
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "거래처가 등록되었습니다." });
      qc.invalidateQueries({ queryKey: ["/api/admin/customers"] });
      onClose();
    },
    onError: (e: any) => {
      toast({ title: "등록 실패", description: errMsg(e), variant: "destructive" });
    },
  });

  function submit() {
    if (!form.businessName.trim() || !form.managerName.trim() || !form.phone.trim() || !form.email.trim()) {
      toast({ title: "필수 항목을 입력해 주세요.", description: "상호 · 담당자명 · 연락처 · 이메일은 필수입니다.", variant: "destructive" });
      return;
    }
    createMut.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="admin-panel account-editor max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader className="panel-head">
          <DialogTitle>거래처 등록</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="사업자등록번호">
              <Input value={form.bizRegNo} onChange={set("bizRegNo")} placeholder="000-00-00000" inputMode="numeric" data-testid="input-new-biz-reg-no" />
            </Field>
            <Field label="상호" required>
              <Input value={form.businessName} onChange={set("businessName")} placeholder="예: 니트커피" data-testid="input-new-business-name" />
            </Field>
            <Field label="담당자명" required>
              <Input value={form.managerName} onChange={set("managerName")} placeholder="예: 홍길동" data-testid="input-new-manager-name" />
            </Field>
            <Field label="연락처" required>
              <Input value={form.phone} onChange={set("phone")} placeholder="010-0000-0000" inputMode="tel" data-testid="input-new-phone" />
            </Field>
            <Field label="이메일" required>
              <Input type="email" value={form.email} onChange={set("email")} placeholder="login@example.com" data-testid="input-new-email" />
            </Field>
          </div>
          <Field label="기본 배송지">
            <Input value={form.defaultAddress} onChange={set("defaultAddress")} placeholder="배송지 주소" data-testid="input-new-default-address" />
          </Field>
          <Field label="전용 패키지 (비워 두면 기본 포장)">
            <Input value={form.packageName} onChange={set("packageName")} maxLength={40} placeholder="예: 로고 인쇄 원두 백" aria-describedby="new-package-hint" data-testid="input-new-package-name" />
            <p id="new-package-hint" className="mt-1 text-xs text-muted-foreground">적어 두면 카카오톡 발주 문구와 클라리멘토 출고 화면에 이 패키지로 표시됩니다.</p>
          </Field>
          <Field label="초기 비밀번호 (비워두면 사업자등록번호로 자동 설정)">
            <Input type="password" value={form.password} onChange={set("password")} placeholder="비워두면 사업자등록번호" data-testid="input-new-password" />
          </Field>
          <label className="flex cursor-pointer items-start gap-2.5 border-t py-3">
            <input
              type="checkbox"
              checked={form.isStore}
              onChange={(e) => setForm((prev) => ({ ...prev, isStore: e.target.checked }))}
              className="mt-0.5 h-4 w-4 accent-[#6b6a45]"
              data-testid="input-new-is-store"
            />
            <span className="text-sm">
              <span className="font-semibold text-foreground">매장 내부 계정</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                니트커피 매장처럼 '내부용' 계정입니다. 이 계정의 주문은 도매 매출·세금계산서에서 제외되고, 발주는 매장(음식점업) 매출원가로 집계됩니다.
              </span>
            </span>
          </label>
        </div>
        <DialogFooter className="panel-actions">
          <Button variant="outline" onClick={onClose} disabled={createMut.isPending} data-testid="button-create-customer-cancel">
            취소
          </Button>
          <Button onClick={submit} disabled={createMut.isPending} data-testid="button-create-customer-submit">
            {createMut.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            등록
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditCustomerDialog({ customer, onClose }: { customer: PublicCustomer | null; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    businessName: "",
    managerName: "",
    phone: "",
    email: "",
    bizRegNo: "",
    defaultAddress: "",
    isStore: false,
    packageName: "",
  });

  useEffect(() => {
    if (customer) {
      setForm({
        businessName: customer.businessName ?? "",
        managerName: customer.managerName ?? "",
        phone: customer.phone ?? "",
        email: customer.email ?? "",
        bizRegNo: customer.bizRegNo ?? "",
        defaultAddress: customer.defaultAddress ?? "",
        isStore: !!(customer as any).isStore,
        packageName: customer.packageName ?? "",
      });
    }
  }, [customer]);

  const set = (k: Exclude<keyof typeof form, "isStore">) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [k]: e.target.value }));

  const editMut = useMutation({
    mutationFn: async () => {
      if (!customer) throw new Error("no customer");
      const res = await apiRequest("PATCH", `/api/admin/customers/${customer.id}`, {
        businessName: form.businessName.trim(),
        managerName: form.managerName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        bizRegNo: form.bizRegNo.trim(),
        defaultAddress: form.defaultAddress.trim(),
        isStore: form.isStore,
        packageName: form.packageName.trim(),
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "거래처 정보가 수정되었습니다." });
      qc.invalidateQueries({ queryKey: ["/api/admin/customers"] });
      onClose();
    },
    onError: (e: any) => {
      toast({ title: "수정 실패", description: errMsg(e), variant: "destructive" });
    },
  });

  function submit() {
    if (!form.businessName.trim() || !form.managerName.trim() || !form.phone.trim()) {
      toast({ title: "필수 항목을 입력해 주세요.", description: "상호 · 담당자명 · 연락처는 필수입니다.", variant: "destructive" });
      return;
    }
    editMut.mutate();
  }

  return (
    <Dialog open={customer != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="admin-panel account-editor max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader className="panel-head">
          <DialogTitle>거래처 정보 수정</DialogTitle>
        </DialogHeader>
        <SectionLinks label="거래처 수정 항목" items={[
          ["account-name","기본 정보"],["account-location","배송지"],["account-password","비밀번호"]
        ]}/>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="상호 (로그인 ID)" required>
              <Input value={form.businessName} onChange={set("businessName")} placeholder="예: 니트커피" id="account-name" data-testid="input-edit-business-name" />
            </Field>
            <Field label="담당자명" required>
              <Input value={form.managerName} onChange={set("managerName")} placeholder="예: 홍길동" data-testid="input-edit-manager-name" />
            </Field>
            <Field label="연락처" required>
              <Input value={form.phone} onChange={set("phone")} placeholder="010-0000-0000" inputMode="tel" data-testid="input-edit-phone" />
            </Field>
            <Field label="사업자등록번호">
              <Input value={form.bizRegNo} onChange={set("bizRegNo")} placeholder="000-00-00000" inputMode="numeric" data-testid="input-edit-biz-reg-no" />
            </Field>
            <Field label="이메일">
              <Input type="email" value={form.email} onChange={set("email")} placeholder="login@example.com" data-testid="input-edit-email" />
            </Field>
          </div>
          <Field label="기본 배송지">
            <Input value={form.defaultAddress} onChange={set("defaultAddress")} placeholder="배송지 주소" id="account-location" data-testid="input-edit-default-address" />
          </Field>
          <Field label="전용 패키지 (비워 두면 기본 포장)">
            <Input value={form.packageName} onChange={set("packageName")} maxLength={40} placeholder="예: 로고 인쇄 원두 백" aria-describedby="edit-package-hint" data-testid="input-edit-package-name" />
            <p id="edit-package-hint" className="mt-1 text-xs text-muted-foreground">적어 두면 카카오톡 발주 문구와 클라리멘토 출고 화면에 이 패키지로 표시됩니다.</p>
          </Field>
          <label className="flex cursor-pointer items-start gap-2.5 border-t py-3">
            <input
              type="checkbox"
              checked={form.isStore}
              onChange={(e) => setForm((prev) => ({ ...prev, isStore: e.target.checked }))}
              className="mt-0.5 h-4 w-4 accent-[#6b6a45]"
              data-testid="input-edit-is-store"
            />
            <span className="text-sm">
              <span className="font-semibold text-foreground">매장 내부 계정</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                이 계정의 주문은 도매 매출·세금계산서에서 제외되고, 발주는 매장(음식점업) 매출원가로 집계됩니다.
              </span>
            </span>
          </label>
          <div className="space-y-1.5 border-t py-3">
            <p id="account-password" tabIndex={-1} className="text-sm font-semibold">비밀번호</p>
            <ResetPasswordButton customer={customer} />
          </div>
        </div>
        <DialogFooter className="panel-actions">
          <Button variant="outline" onClick={onClose} disabled={editMut.isPending} data-testid="button-edit-customer-cancel">
            취소
          </Button>
          <Button onClick={submit} disabled={editMut.isPending} data-testid="button-edit-customer-submit">
            {editMut.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


// V8 #29: 비밀번호 재설정 — 메일 발송 / 링크 직접 전달 / 소유자 직접 변경
function ResetPasswordButton({ customer }: { customer: PublicCustomer | null }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";

  const [pending, setPending] = useState(false);
  const [linkPending, setLinkPending] = useState(false);
  const [link, setLink] = useState("");

  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pwPending, setPwPending] = useState(false);
  // 변경에 성공한 비밀번호를 화면에 남겨둔다. 클립보드 복사는 실패해도 조용히 넘어가기 때문에
  // 값을 눈으로 확인하고 직접 적어둘 수 있어야 한다.
  const [savedPw, setSavedPw] = useState("");
  const [savedCopied, setSavedCopied] = useState(false);

  if (!customer) return null;

  async function handleReset() {
    if (!customer!.email) {
      toast({ title: "이메일 없음", description: "거래처에 등록된 이메일이 없습니다.", variant: "destructive" });
      return;
    }
    if (!confirm(`${customer!.businessName}의 이메일(${customer!.email})로 비밀번호 재설정 메일을 발송하시겠습니까?`)) return;
    setPending(true);
    try {
      const res = await apiRequest("POST", `/api/admin/customers/${customer!.id}/reset-password`, {});
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({ title: "재설정 메일을 발송했습니다", description: `${customer!.email}으로 발송됨` });
      } else {
        if ((data as any)?.resetUrl) setLink((data as any).resetUrl);
        toast({
          title: "메일이 발송되지 않았습니다",
          description: (data as any)?.message ?? "아래 링크를 복사해 직접 전달해 주세요.",
          variant: "destructive",
        });
      }
    } catch (e: any) {
      toast({ title: "발송 실패", description: e?.message ?? "", variant: "destructive" });
    } finally {
      setPending(false);
    }
  }

  async function makeLink() {
    setLinkPending(true);
    try {
      const res = await apiRequest("POST", `/api/admin/customers/${customer!.id}/reset-link`, {});
      const data = await res.json();
      setLink(data.resetUrl);
      try {
        await navigator.clipboard.writeText(data.resetUrl);
        toast({ title: "링크를 복사했습니다", description: "1시간 안에 사용해야 합니다." });
      } catch {
        toast({ title: "링크를 만들었습니다", description: "아래에서 복사해 주세요." });
      }
    } catch (e: any) {
      toast({ title: "링크 생성 실패", description: e?.message ?? "", variant: "destructive" });
    } finally {
      setLinkPending(false);
    }
  }

  /** 읽어주기 쉬운 임시 비밀번호 — 헷갈리는 글자(0/O, 1/l)는 뺐다 */
  function makeTempPw() {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let out = "knit";
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    setPw(out);
  }

  async function savePw() {
    if (pw.length < 6) {
      toast({ title: "비밀번호는 6자 이상이어야 합니다.", variant: "destructive" });
      return;
    }
    if (!confirm(`${customer!.businessName}의 비밀번호를 지금 값으로 바꿉니다.\n바꾼 뒤에는 거래처에 직접 알려주셔야 합니다.`)) return;
    setPwPending(true);
    try {
      const res = await apiRequest("POST", `/api/admin/customers/${customer!.id}/password`, { password: pw });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        let copied = false;
        try {
          await navigator.clipboard.writeText(pw);
          copied = true;
        } catch { /* 복사 실패 — 아래에서 화면으로 안내 */ }
        setSavedPw(pw);
        setSavedCopied(copied);
        toast({
          title: "비밀번호를 변경했습니다",
          description: copied
            ? "새 비밀번호를 복사했습니다. 거래처에 전달해 주세요."
            : "복사가 되지 않았습니다. 아래에 보이는 값을 직접 적어 전달해 주세요.",
        });
      } else {
        toast({ title: "변경 실패", description: (data as any)?.message ?? "", variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: "변경 실패", description: e?.message ?? "", variant: "destructive" });
    } finally {
      setPwPending(false);
    }
  }

  async function copySavedPw() {
    try {
      await navigator.clipboard.writeText(savedPw);
      setSavedCopied(true);
      toast({ title: "복사했습니다" });
    } catch {
      setSavedCopied(false);
      toast({ title: "복사할 수 없습니다", description: "화면에 보이는 값을 직접 적어 주세요.", variant: "destructive" });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleReset}
          disabled={pending}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          data-testid="button-send-reset-email"
        >
          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
          재설정 메일 보내기
        </button>
        <button
          type="button"
          onClick={makeLink}
          disabled={linkPending}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          data-testid="button-make-reset-link"
        >
          {linkPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <LinkIcon className="h-3 w-3" />}
          재설정 링크 복사
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setPwOpen((v) => !v);
              if (!pwOpen && !pw) makeTempPw();
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            data-testid="button-toggle-set-password"
          >
            <KeyRound className="h-3 w-3" />
            비밀번호 직접 변경
          </button>
        )}
      </div>

      {link && (
        <div className="border-t py-3">
          <div className="text-[10px] text-muted-foreground">
            이 링크를 카카오톡이나 문자로 보내주세요. 1시간 동안만 쓸 수 있습니다.
          </div>
          <input
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-1 w-full rounded border bg-background px-2 py-1 text-[11px]"
            data-testid="input-reset-link"
          />
        </div>
      )}

      {isOwner && pwOpen && (
        <div className="border-t py-3">
          <div className="text-[10px] text-muted-foreground">
            새 비밀번호를 지금 바로 지정합니다. 바꾼 뒤 거래처에 직접 알려주세요.
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              placeholder="6자 이상"
              className="flex-1 rounded border bg-background px-2 py-1 text-[12px]"
              aria-label="새 비밀번호" data-testid="input-new-customer-password"
            />
            <button
              type="button"
              onClick={makeTempPw}
              className="rounded border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              data-testid="button-generate-password"
            >
              새로 만들기
            </button>
            <button
              type="button"
              onClick={savePw}
              disabled={pwPending}
              className="min-h-11 px-2 text-sm font-medium underline underline-offset-4 disabled:opacity-50"
              data-testid="button-save-customer-password"
            >
              {pwPending ? "변경 중…" : "변경"}
            </button>
          </div>

          {savedPw && (
            <div
              className="mt-2 border-t py-3"
              data-testid="box-saved-password"
            >
              <div className="text-[10px] text-emerald-900 dark:text-emerald-200">
                변경 완료. 아래 값을 거래처에 전달해 주세요.
                {savedCopied ? " (클립보드에도 복사했습니다)" : " ⚠ 클립보드 복사에 실패했으니 직접 적어 주세요."}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <code
                  className="flex-1 select-all rounded border bg-background px-2 py-1 font-mono text-[13px] tracking-wide text-foreground"
                  data-testid="text-saved-password"
                >
                  {savedPw}
                </code>
                <button
                  type="button"
                  onClick={copySavedPw}
                  className="rounded border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                  data-testid="button-copy-saved-password"
                >
                  복사
                </button>
              </div>
              <div className="mt-1 text-[10px] text-muted-foreground">
                거래처 휴대폰에 예전 비밀번호가 자동으로 채워질 수 있습니다. 입력칸을 한 번 비우고 직접 입력해 달라고 안내해 주세요.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// B-3: 사업자 승인 상태 배지
function ApprovalBadge({ verified }: { verified: boolean }) {
  return <span className="account-approval" data-attention={!verified}>{verified ? "승인" : "승인 대기"}</span>;
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="panel-field">
      <span>{label}{required && <span className="ml-0.5 text-destructive">*</span>}</span>
      {children}
    </label>
  );
}

function CustomerDetail({ id, onClose, onOpenOrder }: { id: number | null; onClose: () => void; onOpenOrder: (oid: number) => void }) {
  const { data, isLoading, isError, refetch } = useQuery<{ customer: PublicCustomer; orders: Order[] }>({
    queryKey: ["/api/admin/customers", id],
    enabled: id != null,
  });

  return (
    <Dialog open={id != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="admin-panel account-editor max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader className="panel-head">
          <DialogTitle>{data?.customer.businessName ?? "거래처 상세"}</DialogTitle>
        </DialogHeader>
        {isError ? <ListRetry subject="거래처 상세" retry={refetch} /> : isLoading || !data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Row label="담당자" value={data.customer.managerName} />
              <Row label="연락처" value={data.customer.phone} />
              <Row label="사업자번호" value={data.customer.bizRegNo || "-"} />
              <Row label="이메일" value={data.customer.email} />
            </div>
            <Row label="기본 배송지" value={data.customer.defaultAddress || "-"} />

            <CustomerPricesSection customerId={data.customer.id} />

            <div>
              <div className="mb-2 text-xs font-semibold text-muted-foreground">주문 내역 ({data.orders.length}건)</div>
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {data.orders.length === 0 ? (
                  <div className="py-4 text-center text-sm text-muted-foreground">주문 없음</div>
                ) : (
                  data.orders.map((o) => {
                    const items: OrderItem[] = JSON.parse(o.items);
                    return (
                      <button
                        key={o.id}
                        onClick={() => onOpenOrder(o.id)}
                        className="flex w-full items-center justify-between rounded-md border p-3 text-left hover-elevate"
                        data-testid={`button-customer-order-${o.id}`}
                      >
                        <div className="min-w-0">
                          <div className="font-display text-xs font-semibold tabular text-foreground">{o.orderNo}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {items[0].name}{items.length > 1 ? ` 외 ${items.length - 1}건` : ""} · {fmtDate(o.createdAt)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-xs font-semibold tabular text-foreground">{won(o.totalAmount)}</span>
                          <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words text-sm text-foreground">{value}</div>
    </div>
  );
}

export function CustomerPricesSection({ customerId }: { customerId: number }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Record<number, string>>({});

  const { data: products, isError: productError, refetch: retryProducts } = useQuery<Product[]>({
    queryKey: ["/api/products"],
    enabled: open,
  });
  const { data: prices, isError: priceError, refetch: retryPrices } = useQuery<CustomerPrice[]>({
    queryKey: [`/api/admin/customers/${customerId}/prices`],
    enabled: open,
  });

  useEffect(() => {
    if (!products || !prices) return;
    const priceMap = new Map(prices.map((p) => [p.productId, p.price]));
    const next: Record<number, string> = {};
    products.forEach((p) => {
      const v = priceMap.get(p.id);
      next[p.id] = v != null ? String(v) : "";
    });
    setEdits(next);
  }, [products, prices]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const items = (products ?? []).map((p) => {
        const raw = (edits[p.id] ?? "").trim();
        if (raw === "") return { productId: p.id, price: null };
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) return { productId: p.id, price: null };
        return { productId: p.id, price: Math.round(n) };
      });
      const res = await apiRequest("PUT", `/api/admin/customers/${customerId}/prices`, { items });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "가격이 저장되었습니다." });
      qc.invalidateQueries({ queryKey: [`/api/admin/customers/${customerId}/prices`] });
      qc.invalidateQueries({ queryKey: ["/api/products"] });
    },
    onError: (e: any) => {
      toast({ title: "저장 실패", description: e?.message ?? "", variant: "destructive" });
    },
  });

  return (
    <div className="customer-prices rounded-md border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left"
        data-testid="button-toggle-customer-prices"
      >
        <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Tag className="h-3.5 w-3.5" /> 거래처 전용 가격
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="border-t p-3">
          <div className="customer-price-toolbar mb-3 flex items-center justify-between gap-2 border-b py-2" id={`price-tools-${customerId}`} tabIndex={-1}>
            <p className="text-[11px] text-muted-foreground">
              이 거래처에만 적용됩니다. 빈칸으로 저장하면 기본가를 적용합니다. 모든 가격은 공급가액(부가세 제외)입니다.
            </p>
            <Button
              size="sm"
              onClick={() => saveMut.mutate()}
              disabled={saveMut.isPending || !products || !prices || productError || priceError}
              data-testid="button-save-customer-prices"
              className="shrink-0"
            >
              {saveMut.isPending ? "저장 중…" : "이 거래처 가격 저장"}
            </Button>
          </div>
          {productError ? <ListRetry subject="상품" retry={retryProducts} />
            : priceError ? <ListRetry subject="전용 가격" retry={retryPrices} />
            : !products || !prices ? (
            <Skeleton className="h-32 w-full" />
          ) : products.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">등록된 상품이 없습니다.</div>
          ) : (
            <div className="customer-price-list">
              <LocateRow label="전용 공급가 목록에서 상품 찾기" placeholder="상품명·기본 공급가로 찾기"
                items={products.map(p => ({id: `price-line-${customerId}-${p.id}`, text: p.name + " · " + won(p.price)}))}/>
              <div className="customer-price-head" aria-hidden="true">
                <span>상품명 · 규격</span><span>기본 공급가</span><span>전용 공급가</span>
              </div>
              {products.map((p) => (
                <div key={p.id} id={`price-line-${customerId}-${p.id}`} tabIndex={-1} className="customer-price-row">
                  <div className="customer-price-name" id={`customer-price-name-${customerId}-${p.id}`}>{p.name}</div>
                  <div className="customer-price-base">
                    <span className="customer-price-mobile-label">기본 공급가</span>
                    <span>{won(p.price)}</span>
                  </div>
                  <div className="customer-price-field">
                    <label className="customer-price-mobile-label" htmlFor={`customer-price-${customerId}-${p.id}`}>전용 공급가</label>
                    <div className="customer-price-entry">
                      <Input
                        id={`customer-price-${customerId}-${p.id}`}
                        aria-label={`${p.name} 전용 공급가`}
                        type="number"
                        inputMode="numeric"
                        placeholder="기본가 적용"
                        value={edits[p.id] ?? ""}
                        onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        className="customer-price-input tabular"
                        data-testid={`input-customer-price-${p.id}`}
                      />
                      <span>원</span>
                    </div>
                  </div>
                </div>
              ))}
              {products.length > 5 && <SectionLinks label="가격 입력 마치기" items={[
                [`price-tools-${customerId}`,"가격 저장 영역으로 이동"]
              ]}/>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
