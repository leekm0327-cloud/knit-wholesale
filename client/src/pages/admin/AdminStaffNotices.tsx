import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { AdminFold } from "@/components/AdminFold";
import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-store-ops.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmtDateTime } from "@/lib/format";
import type { Announcement } from "@shared/schema";
import { Loader2, Plus, Trash2, Pin } from "lucide-react";

type Row = Announcement & { readCount: number; staffCount: number };

export default function AdminStaffNotices() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [important, setImportant] = useState(false);
  const [busy, setBusy] = useState(false);

  const [filter, setFilter] = useState("전체");
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, refetch } = useQuery<Row[]>({ queryKey: ["/api/admin/staff/announcements"] });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/admin/staff/announcements"] });

  async function create() {
    if (!title.trim()) {
      toast({ variant: "destructive", title: "제목을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff/announcements", {
        title: title.trim(),
        body: body.trim(),
        pinned: pinned ? 1 : 0,
        important: important ? 1 : 0,
      });
      toast({ title: "공지가 등록되었습니다." });
      setTitle(""); setBody(""); setPinned(false); setImportant(false); setOpen(false);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: number, body: Record<string, any>) {
    try {
      await apiRequest("PATCH", `/api/admin/staff/announcements/${id}`, body);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(err) });
    }
  }

  async function remove(id: number) {
    if (!confirm("이 공지를 삭제할까요?")) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/announcements/${id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  const term = search.trim().toLowerCase();
  const matches = (data ?? []).filter(a =>
    !term || matchesSearch(term, [a.title, a.body, a.authorName])
  );
  const groups = [
    { label: "전체", rows: matches },
    { label: "중요", rows: matches.filter(a => a.important === 1) },
    { label: "상단 고정", rows: matches.filter(a => a.pinned === 1) },
    { label: "미확인 있음", rows: matches.filter(a => a.staffCount > a.readCount) },
  ];
  const rows = groups.find(group => group.label === filter)?.rows ?? matches;

  return (
    <AdminLayout>
      <div className="admin-desk erp-page store-ops">
        <div className="ops-heading">
          <div><div className="eyebrow">Notices</div><h1>직원 공지</h1></div>
          {!open && (
            <Button onClick={() => setOpen(true)} data-testid="button-open-notice-form">
              <Plus />공지 작성
            </Button>
          )}
        </div>
        <AdminFold id="AdminStaffNotices.tsx-intro-0">
          <p>공지는 직원 앱 홈과 공지 탭에 표시됩니다. ‘미확인 있음’을 선택하면 아직 모두 읽지 않은 공지만 볼 수 있습니다.</p>
        </AdminFold>

        {open && (
          <section className="ops-compose" aria-label="공지 작성">
            <Label htmlFor="notice-title">제목</Label>
            <Input id="notice-title" value={title} onChange={e => setTitle(e.target.value)}
              placeholder="이번 주 원두 변경 안내" data-testid="input-notice-title" />
            <Label htmlFor="notice-message">내용</Label>
            <Textarea id="notice-message" value={body} onChange={e => setBody(e.target.value)}
              rows={5} placeholder="직원에게 전달할 내용을 입력해 주세요." />
            <div className="ops-heading">
              <div className="ops-actions">
                <label><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />상단 고정</label>
                <label><input type="checkbox" checked={important} onChange={e => setImportant(e.target.checked)} />중요 표시</label>
              </div>
              <div className="ops-actions">
                <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>취소</Button>
                <Button onClick={create} disabled={busy} data-testid="button-create-notice">
                  {busy ? <Loader2 className="animate-spin" aria-label="등록 중" /> : "등록"}
                </Button>
              </div>
            </div>
          </section>
        )}

        {isError ? (
          <p role="alert" className="ops-empty">공지를 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <div className="ops-heading ops-directory">
              <h2>등록된 공지</h2>
              <Input type="search" placeholder="제목, 내용, 작성자 검색" aria-label="공지 검색"
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <div className="ops-tabs" role="group" aria-label="공지 필터">
              {groups.map(group => (
                <button key={group.label} aria-pressed={filter === group.label} onClick={() => setFilter(group.label)}>
                  {group.label} <span>{group.rows.length}</span>
                </button>
              ))}
            </div>
            {(!!search || filter !== "전체") && <div className="desk-result">
              <span role="status">{rows.length}건 표시</span>
              <ResetFilters active reset={()=>{setSearch("");setFilter("전체")}}/>
            </div>}
            {!rows.length && (
              <p role="status" className="ops-empty">
                {!data?.length ? "등록된 공지가 없습니다." : "조건에 맞는 공지가 없습니다."}
              </p>
            )}
            {rows.map(a => (
              <article className="ops-notice" key={a.id} data-testid={`row-notice-${a.id}`}>
                <div>
                  <div className="ops-line">
                    {a.pinned === 1 && <strong data-accent="true"><Pin size={13} />고정</strong>}
                    {a.important === 1 && <strong data-alert="true">중요</strong>}
                    <h3>{a.title}</h3>
                  </div>
                  <p className="ops-meta">{a.authorName} · {fmtDateTime(a.createdAt)}</p>
                  {a.body && <NoticeText body={a.body} id={a.id} />}
                </div>
                <div className="ops-notice-actions">
                  <div className="ops-line">
                    {a.staffCount > 0 ? (
                      <>
                        <span>읽음 {a.readCount}/{a.staffCount}명</span>
                        {a.staffCount > a.readCount && <strong data-alert="true">미확인 {a.staffCount - a.readCount}명</strong>}
                      </>
                    ) : <span>읽음 대상 없음</span>}
                  </div>
                  <div className="ops-actions">
                    <button className="ops-link" onClick={() => patch(a.id, { pinned: a.pinned === 1 ? 0 : 1 })}>
                      {a.pinned === 1 ? "고정 해제" : "상단 고정"}
                    </button>
                    <button className="ops-icon" onClick={() => remove(a.id)} aria-label={`${a.title} 공지 삭제`}><Trash2 size={16} /></button>
                  </div>
                </div>
              </article>
            ))}
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function NoticeText({ body, id }: { body: string; id: number }) {
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const preview = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const element = preview.current;
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [body, expanded]);

  return (
    <>
      <p ref={preview} className="ops-copy" id={`notice-body-${id}`} data-preview={!expanded}>{body}</p>
      {(clipped || expanded) && (
        <button className="ops-link" aria-expanded={expanded} aria-controls={`notice-body-${id}`}
          onClick={() => setExpanded(value => !value)}>{expanded ? "접기" : "전문 보기"}</button>
      )}
    </>
  );
}
