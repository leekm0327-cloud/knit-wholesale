import { ReviewSelect } from "./FinanceReview";
import "./account-review.css";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { AdminFold } from "@/components/AdminFold";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import type { Supplier } from "@shared/schema";
import { Factory, Plus, Pencil, Trash2, Loader2 } from "lucide-react";

export default function AdminSuppliers() {
  const [term, setTerm] = useState("");
  const { toast } = useToast();
  const { data: suppliers, isLoading, isError, refetch } = useQuery<Supplier[]>({
    queryKey: ["/api/admin/suppliers"],
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Supplier | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [ecountCode, setEcountCode] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (dialogOpen) {
      setName(editTarget?.name ?? "");
      setContact(editTarget?.contact ?? "");
      setPhone(editTarget?.phone ?? "");
      setEcountCode((editTarget as any)?.ecountCode ?? "");
      setMemo(editTarget?.memo ?? "");
    }
  }, [dialogOpen, editTarget]);

  function openCreate() {
    setEditTarget(null);
    setDialogOpen(true);
  }
  function openEdit(s: Supplier) {
    setEditTarget(s);
    setDialogOpen(true);
  }

  async function submit() {
    if (!name.trim()) {
      toast({ variant: "destructive", title: "공급처 상호를 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      const body = { name: name.trim(), contact, phone, ecountCode: ecountCode.trim(), memo };
      if (editTarget) {
        await apiRequest("PATCH", `/api/admin/suppliers/${editTarget.id}`, body);
        toast({ title: "공급처가 수정되었습니다." });
      } else {
        await apiRequest("POST", "/api/admin/suppliers", body);
        toast({ title: "공급처가 등록되었습니다." });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/suppliers"] });
      setDialogOpen(false);
    } catch (e) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Supplier) {
    if (!confirm(`공급처 '${s.name}'을(를) 삭제할까요? 발주/지급 내역은 남아 있습니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/suppliers/${s.id}`);
      toast({ title: "공급처가 삭제되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/suppliers"] });
    } catch (e) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(e) });
    }
  }

  const [link,setLink] = useState("");
  const [order,setOrder] = useState("");
  const active = !!term || !!link || !!order;
  const results = (suppliers ?? []).filter(row =>
    (!link || Boolean(row.ecountCode?.trim()) === (link==="yes")) &&
    matchesSearch(term, [row.name, row.contact, row.phone, row.memo, row.ecountCode]));
  if (order==="name") results.sort((a,b)=>a.name.localeCompare(b.name,"ko"));
  if (order==="new") results.sort((a,b)=>b.id-a.id);

  return (
    <AdminLayout>
      <div className="flow-page erp-page desk-page desk-suppliers">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <div className="eyebrow">Suppliers</div>
            <h1 className="desk-title">공급처 관리</h1>
            <AdminFold id="AdminSuppliers.tsx-intro-0"><p className="text-sm text-muted-foreground">OEM 공장(클라리멘토 등) 공급처 등록 · 관리</p></AdminFold>
          </div>
          <Button onClick={openCreate} data-testid="button-add-supplier">
            <Plus className="mr-1.5 h-4 w-4" />
            공급처 추가
          </Button>
        </div>

        <Card className="overflow-hidden">
          <div className="desk-directory">
            <h2>공급처 목록 {!isLoading && !isError && <small>{results.length}건</small>}</h2>
            <input type="search" placeholder="공급처·담당자·연락처·코드 검색" aria-label="공급처 목록 검색" value={term} onChange={e => setTerm(e.target.value)} />
            <ReviewSelect label="공급처 코드 등록" value={link} change={setLink}
              options={[["","코드 전체"],["yes","코드 등록"],["no","코드 미등록"]]}/>
            <ReviewSelect label="공급처 목록 정렬" value={order} change={setOrder}
              options={[["","기본 순서"],["name","상호명순"],["new","최근 등록순"]]}/>
            <ResetFilters active={active} reset={()=>{setTerm("");setLink("");setOrder("")}} />
          </div>
          {isError ? <p className="desk-empty" role="alert">목록을 불러오지 못했습니다. <button onClick={() => void refetch()}>다시 조회</button></p> : isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : active && !results.length ? <p className="desk-empty">검색 결과가 없습니다.</p> : !suppliers || suppliers.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Factory className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">
                등록된 공급처가 없습니다. 가장 먼저 등록한 공급처가 자동발주 대상(대표 공급처)이 됩니다.
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {results.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 p-4"
                  data-testid={`row-supplier-${s.id}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">{s.name}</span>
                      {s.id === suppliers[0]?.id && (
                        <span className="shrink-0 border border-foreground px-1.5 py-0.5 font-ui text-[10px] tracking-wide text-foreground">
                          대표 · 자동발주
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      담당 {s.contact || "-"} · {s.phone || "-"}
                    </div>
                    <div className="text-xs text-muted-foreground">이카운트 코드 {s.ecountCode?.trim() || "미등록"}</div>
                    {s.memo && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{s.memo}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <a className="desk-link" href={`#/admin/suppliers/${s.id}/ledger`}>원장</a>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(s)} aria-label="수정" data-testid={`button-edit-supplier-${s.id}`}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => remove(s)} aria-label="삭제" data-testid={`button-delete-supplier-${s.id}`}>
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="admin-panel desk-dialog max-w-md">
          <DialogHeader className="panel-head">
            <DialogTitle>{editTarget ? "공급처 수정" : "공급처 추가"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="supplier-form-name" className="text-xs">상호 *</Label>
              <Input id="supplier-form-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 클라리멘토" data-testid="input-supplier-name" />
            </div>
            <div>
              <Label htmlFor="supplier-form-contact" className="text-xs">담당자</Label>
              <Input id="supplier-form-contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="담당자명" data-testid="input-supplier-contact" />
            </div>
            <div>
              <Label htmlFor="supplier-form-phone" className="text-xs">연락처</Label>
              <Input id="supplier-form-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-0000-0000" data-testid="input-supplier-phone" />
            </div>

            <div>
              <Label htmlFor="supplier-form-memo" className="text-xs">메모</Label>
              <Textarea id="supplier-form-memo" value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="비고" data-testid="input-supplier-memo" />
            </div>
          </div>
          <DialogFooter className="panel-actions">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={busy}>취소</Button>
            <Button onClick={submit} disabled={busy} data-testid="button-submit-supplier">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editTarget ? "수정" : "등록"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
