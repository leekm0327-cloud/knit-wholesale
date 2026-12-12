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
  const [unreadOnly, setUnreadOnly] = useState(false);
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

  const unread = (data ?? []).filter((a) => !a.read).length;
  // Keep the open notice visible after the server acknowledges the read.
  const rows = (data ?? []).filter((a) => !unreadOnly || !a.read || a.id === openId);

  return (
    <StaffLayout title="공지사항" subtitle="알림">
      {isError ? (
        <StaffQueryError subject="공지사항" error={error} retry={refetch} loading={isFetching} />
      ) : isLoading ? (
        <div role="status" className="s-card text-sm">공지를 불러오는 중…</div>
      ) : (
        <>
          <div className="s-seg personal-tabs" role="group" aria-label="공지 필터">
            {[false, true].map((only) => (
              <button key={String(only)} type="button" aria-pressed={unreadOnly === only}
                className={unreadOnly === only ? "on" : ""}
                onClick={() => { if (only !== unreadOnly) { setUnreadOnly(only); setOpenId(null); } }}>
                {only ? `읽지 않음 ${unread}` : `전체 ${data?.length ?? 0}`}
              </button>
            ))}
          </div>
          {!rows.length && <p className="s-empty">{unreadOnly ? "읽지 않은 공지가 없습니다." : "등록된 공지가 없습니다."}</p>}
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
