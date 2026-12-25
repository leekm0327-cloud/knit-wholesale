import { ListRetry, matchesSearch, ResetFilters } from "@/components/AdminListTools";
import "./admin-sales.css";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg, fmtDate } from "@/lib/format";
import { Inbox } from "lucide-react";
import { INQUIRY_TYPE_LABELS, type InquiryType } from "@shared/schema";

type Inquiry = {
  id: number;
  inquiryType?: InquiryType;
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  region: string;
  volume: string;
  message: string;
  status: string;
  adminMemo: string;
  createdAt: number;
};

function Row({ label, value }: { label: string; value?: string }) {
  if (!value || !value.trim()) return null;
  return (
    <div className="flex gap-3 text-sm">
      <span className="w-20 shrink-0 font-ui text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1">
        {label === "연락처" && /^[+\d ()-]+$/.test(value)
          ? <a className="work-phone" href={`tel:${value.replace(/[^+\d]/g, "")}`}>{value}</a> : value}
      </span>
    </div>
  );
}

export default function AdminInquiries() {
  const { toast } = useToast();
  const { data: list, isLoading, isError, refetch } = useQuery<Inquiry[]>({
    queryKey: ["/api/admin/inquiries"],
    refetchInterval: 60000,
  });
  const [memos, setMemos] = useState<Record<number, string>>({});
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("all");
  const [saving, setSaving] = useState<number | null>(null);

  async function patch(id: number, body: any, msg: string) {
    setSaving(id);
    try {
      await apiRequest("PATCH", `/api/admin/inquiries/${id}`, body);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inquiries"] });
      toast({ title: msg });
    } catch (err: any) {
      toast({ title: "저장 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setSaving(null);
    }
  }

  async function remove(it: Inquiry) {
    if (!confirm(`${it.businessName} 문의를 삭제할까요? 되돌릴 수 없습니다.`)) return;
    setSaving(it.id);
    try {
      await apiRequest("DELETE", `/api/admin/inquiries/${it.id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inquiries"] });
      toast({ title: "문의를 삭제했습니다" });
    } catch (err: any) {
      toast({ title: "삭제 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setSaving(null);
    }
  }

  const [typeFilter, setTypeFilter] = useState<"all" | InquiryType>("all");
  const [sort, setSort] = useState("default");
  const all = list ?? [];
  const group = typeFilter === "all" ? all : all.filter((i) => (i.inquiryType ?? "wholesale") === typeFilter);
  const items = group.filter(it =>
    (status === "all" || (status === "new" ? it.status === "new" : it.status !== "new")) &&
    matchesSearch(term, [it.businessName, it.contactName, it.phone, it.email, it.region, it.adminMemo, it.message, fmtDate(it.createdAt)]));
  if (sort === "old") items.sort((a,b) => a.createdAt - b.createdAt);
  if (sort === "name") items.sort((a,b) => a.businessName.localeCompare(b.businessName, "ko"));
  const newCount = group.filter((i) => i.status === "new").length;
  const TYPE_FILTERS: { value: "all" | InquiryType; label: string }[] = [
    { value: "all", label: "전체" },
    { value: "wholesale", label: "원두 납품" },
    { value: "consulting", label: "카페 컨설팅" },
    { value: "both", label: "두 가지 모두" },
  ];

  return (
    <AdminLayout>
      <div className="erp-page sales-page sales-inquiries work-list">
        <div className="mb-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">납품·컨설팅 문의</h1>
          <AdminFold id="AdminInquiries.tsx-intro-0"><p className="mt-1 text-sm text-muted-foreground">
            원두 납품 · 카페 컨설팅 문의 접수 내역입니다. 접수 후 1년이 지나면 자동으로 삭제됩니다.
          </p></AdminFold>

          <div className="sales-tabs">
            {TYPE_FILTERS.map((f) => {
              const n = f.value === "all" ? all.length : all.filter((i) => (i.inquiryType ?? "wholesale") === f.value).length;
              return (
                <Button
                  key={f.value} aria-pressed={typeFilter === f.value}
                  size="sm"
                  variant={typeFilter === f.value ? "default" : "outline"}
                  onClick={() => setTypeFilter(f.value)}
                  data-testid={`button-inq-filter-${f.value}`}
                >
                  {f.label} {list && n}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="sales-tools">
          <input type="search" aria-label="상호·담당자·연락처·문의 내용" placeholder="상호·담당자·연락처·내용·접수일" value={term} onChange={e => setTerm(e.target.value)} />
          <select aria-label="접수 정렬" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="default">기본순</option><option value="old">먼저 접수한 순</option>
            <option value="name">상호명순</option>
          </select>
          <select aria-label="진행 상태 필터" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="all">모든 상태</option>
            <option value="new">신규</option><option value="contacted">연락 완료</option>
          </select>
          {list && !isError && <>
            <button type="button" aria-pressed={status === "new"} onClick={() => setStatus(status === "new" ? "all" : "new")}>신규 {newCount}건</button>
            <ResetFilters active={!!term || sort !== "default" || status !== "all" || typeFilter !== "all"} reset={() => { setSort("default"); setTerm(""); setStatus("all"); setTypeFilter("all"); }} />
          <small aria-live="polite">{items.length}건 표시</small>
          </>}
        </div>

        {isLoading ? (
          <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}</div>
        ) : isError ? <ListRetry subject="접수 내역" retry={refetch} /> : items.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-16 text-center text-sm text-muted-foreground">
            <Inbox className="h-10 w-10 text-muted-foreground/40" />
            {all.length ? "조건에 맞는 문의가 없습니다." : "아직 접수된 문의가 없습니다."}
          </Card>
        ) : (
          <div className="space-y-4">
            {items.map((it) => {
              const isNew = it.status === "new";
              return (
                <details key={it.id} className="sales-fold" data-testid={`card-inquiry-${it.id}`}>
                  <summary>
                    <span className="sales-who">
                      <span className="text-base font-semibold text-foreground">{it.businessName}</span>
                      <Badge variant="secondary" className="font-normal" data-testid={`badge-inq-type-${it.id}`}>
                        {INQUIRY_TYPE_LABELS[it.inquiryType ?? "wholesale"] ?? "원두 납품"}
                      </Badge>
                      {isNew ? (
                        <Badge className="sales-new">신규</Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">연락완료</Badge>
                      )}
                    </span>
                    <span className="sales-preview">{[it.region, it.volume, it.message].filter(Boolean).join(" · ") || it.contactName}</span>
                    <time>{fmtDate(it.createdAt)}</time>
                  </summary>
                  <div className="sales-body">

                  <div className="space-y-1.5">
                    <Row label="담당자" value={it.contactName} />
                    <Row label="연락처" value={it.phone} />
                    <Row label="이메일" value={it.email} />
                    <Row label="지역" value={it.region} />
                    <Row label="월 물량" value={it.volume} />
                  </div>

                  <div className="work-message">
                    {it.message}
                  </div>

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1 space-y-1.5">
                      <label htmlFor={`memo-${it.id}`} className="text-xs text-muted-foreground">관리자 메모</label>
                      <Input
                        value={memos[it.id] ?? it.adminMemo}
                        onChange={(e) => setMemos((m) => ({ ...m, [it.id]: e.target.value }))}
                        placeholder="처리 메모 (예: 3/12 통화, 견적 발송)"
                        id={`memo-${it.id}`} data-testid={`input-inq-memo-${it.id}`}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={saving === it.id}
                        onClick={() => patch(it.id, { adminMemo: memos[it.id] ?? it.adminMemo }, "메모 저장됨")}
                        data-testid={`button-save-memo-${it.id}`}
                      >
                        메모 저장
                      </Button>
                      <Button
                        size="sm"
                        variant={isNew ? "default" : "outline"}
                        disabled={saving === it.id}
                        onClick={() => patch(it.id, { status: isNew ? "done" : "new" }, isNew ? "연락완료로 변경" : "신규로 변경")}
                        data-testid={`button-toggle-inq-${it.id}`}
                      >
                        {isNew ? "연락완료 처리" : "신규로 되돌리기"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving === it.id}
                        onClick={() => remove(it)}
                        data-testid={`button-delete-inq-${it.id}`}
                      >
                        삭제
                      </Button>
                    </div>
                  </div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
