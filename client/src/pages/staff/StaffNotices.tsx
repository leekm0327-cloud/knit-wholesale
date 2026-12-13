import { entryScope } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch } from "@/components/StaffTools";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout } from "@/components/StaffLayout";
import StaffQueryError from "@/components/StaffQueryError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { fmtDate } from "@/lib/format";
import type { Announcement } from "@shared/schema";
import { Pin, ChevronDown } from "lucide-react";
import "@/components/staff-personal.css";

type Row = Announcement & { read: boolean };

export default function StaffNotices() {
  const [openId, setOpenId] = useState<number | null>(null);
  const [scope, setScope] = useState(() => entryScope("unread"));
  const [term, setTerm] = useState("");
  const [readErrors, setReadErrors] = useState<Set<number>>(new Set());
  const { data, isLoading, isError, refetch, isFetching, error } = useQuery<Row[]>({ queryKey: ["/api/staff/announcements"] });

  async function markRead(a: Row) {
    setReadErrors((prev) => {
      const next = new Set(prev);
      next.delete(a.id);
      return next;
    });
    try {
      await apiRequest("POST", `/api/staff/announcements/${a.id}/read`);
      queryClient.invalidateQueries({ queryKey: ["/api/staff/announcements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
    } catch {
      setReadErrors((prev) => new Set(prev).add(a.id));
    }
  }

  function open(a: Row) {
    if (openId === a.id) {
      setOpenId(null);
      return;
    }
    setOpenId(a.id);
    if (!a.read) void markRead(a);
  }

  const matches = (data ?? []).filter(a => matchesSearch(term, [a.title, a.body, a.authorName, fmtDate(a.createdAt)]));
  const unread = matches.filter(a => !a.read);
  const important = matches.filter(a => a.important === 1);
  const pinned = matches.filter(a => a.pinned === 1);
  // Keep the open notice visible after the server acknowledges the read.
  const rows = scope === "unread" ? matches.filter(a => !a.read || a.id === openId) :
    scope === "important" ? important : scope === "pinned" ? pinned : matches;

  return (
    <StaffLayout title="공지사항" subtitle="알림">
      {isError ? (
        <StaffQueryError subject="공지사항" error={error} retry={refetch} loading={isFetching} />
      ) : isLoading ? (
        <div role="status" className="s-card text-sm">공지를 불러오는 중…</div>
      ) : (
        <>
          <Choices label="공지 필터" value={scope} change={next => {
            if (scope !== next) { setScope(next); setOpenId(null); }
          }} choices={[
            ["all", "전체", matches.length], ["unread", "읽지 않음", unread.length], ["pinned", "고정", pinned.length], ["important", "중요", important.length],
          ]}/>
          {!!data?.length && <FindRow label="제목·내용·작성자 검색" value={term} change={setTerm} count={rows.length}/>}
          {!rows.length && <p className="s-empty" role="status">{term.trim() ? "검색 결과가 없습니다." :
            scope === "unread" ? "읽지 않은 공지가 없습니다." : scope === "important" ? "중요 공지가 없습니다." : scope === "pinned" ? "고정된 공지가 없습니다." : "등록된 공지가 없습니다."}</p>}
          {rows.map((a) => {
            const isOpen = openId === a.id;
            return (
              <article key={a.id} className="notice-row">
                <button type="button" onClick={() => open(a)} aria-expanded={isOpen} aria-controls={`announcement-${a.id}`}
                  data-testid={`notice-${a.id}`}>
                  <span>
                    <span className="notice-flags">
                      {a.pinned === 1 && <span><Pin size={12} aria-hidden />고정</span>}
                      {a.important === 1 && <span className="personal-warning">중요</span>}
                      {!a.read && <span className="personal-state">읽지 않음</span>}
                    </span>
                    <span className={a.read ? "notice-title" : "notice-title font-semibold"}>{a.title}</span>
                    <span className="personal-note">{fmtDate(a.createdAt)} · {a.authorName}</span>
                  </span>
                  <ChevronDown aria-hidden size={16} className={isOpen ? "rotate-180" : ""} />
                </button>
                <div id={`announcement-${a.id}`} hidden={!isOpen}>
                  {isOpen && <p className="whitespace-pre-wrap">{a.body || "내용 없음"}</p>}
                  {!a.read && readErrors.has(a.id) && (
                    <div role="alert" className="personal-note">
                      읽음 표시를 저장하지 못했습니다.{" "}
                      <button type="button" className="personal-text-button" onClick={() => markRead(a)}>다시 시도</button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </>
      )}
    </StaffLayout>
  );
}
