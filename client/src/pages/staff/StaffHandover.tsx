import { entryScope } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import StaffQueryError from "@/components/StaffQueryError";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout } from "@/components/StaffLayout";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import type { HandoverDay, HandoverRow } from "@shared/schema";
import { Loader2, Check, Trash2, AlertCircle, Pencil, X } from "lucide-react";

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${dow}요일`;
}

function hhmm(ts: number): string {
  const d = new Date(ts + 9 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export default function StaffHandover() {
  const { toast } = useToast();
  const [date, setDate] = useState(today());
  const [body, setBody] = useState("");
  const [important, setImportant] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [editBody, setEditBody] = useState("");
  const [writing, setWriting] = useState(() => window.history.state?.staffTask === "write");

  const key = `/api/staff/handover?date=${date}`;
  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<HandoverDay>({ queryKey: [key], staleTime: 15000, refetchOnWindowFocus: true });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
  };

  async function submit() {
    if (!body.trim()) {
      toast({ variant: "destructive", title: "내용을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/handover", { workDate: date, body: body.trim(), important });
      setBody("");
      setImportant(false);
      setWriting(false);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "인수인계 등록을 확인하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function confirmRead(r: HandoverRow) {
    try {
      await apiRequest("POST", `/api/staff/handover/${r.id}/read`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "읽음 처리를 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  async function remove(r: HandoverRow) {
    if (!confirm("이 인수인계를 지울까요?")) return;
    try {
      await apiRequest("DELETE", `/api/staff/handover/${r.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "인수인계 삭제를 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  async function saveEdit(r: HandoverRow) {
    if (!editBody.trim()) return;
    try {
      await apiRequest("PATCH", `/api/staff/handover/${r.id}`, {
        body: editBody.trim(),
        important: r.important === 1,
      });
      setEditId(null);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "인수인계 수정을 확인하지 못했습니다.", description: staffFeedback(err) });
    }
  }

  const [scope, setScope] = useState(() => entryScope("unread"));
  const [term, setTerm] = useState("");
  function changeDay(next: string) {
    setTerm("");
    setScope("all");
    setDate(next);
  }
  const isToday = date === today();
  const rows = data?.rows ?? [];
  const matched = rows.filter(r => matchesSearch(term, [r.staffName, r.body, hhmm(r.createdAt)]));
  const unread = matched.filter(r => !r.mine && !r.readByMe);
  const importantRows = matched.filter(r => r.important === 1);
  const selected = scope === "unread" ? unread : scope === "important" ? importantRows : matched;
  const visible = editId === null ? selected : rows.filter(r => r.id === editId || selected.includes(r));

  return (
    <StaffLayout title="인수인계" subtitle="교대"><div className="staff-work work-handover">
      {/* 날짜 */}
      <div className="s-card flex items-center justify-between" style={{ padding: "9px 10px" }}>
        <button
          className="s-icon"
          onClick={() => changeDay(addDays(date, -1))}
          aria-label="이전 날"
          data-testid="button-prev-handover-day"
        >
          <span className="text-[15px] leading-none">‹</span>
        </button>
        <button className="text-center" onClick={() => changeDay(today())} disabled={isToday}>
          <div className="text-[14.5px] font-semibold tracking-tight">{fmtDay(date)}</div>
          <div className="s-k" style={{ marginTop: 1 }}>
            {!isToday ? "오늘로" : isLoading || isError ? "오늘" : `오늘 · ${rows.length}건`}
          </div>
        </button>
        <button
          className="s-icon"
          onClick={() => changeDay(addDays(date, 1))}
          aria-label="다음 날"
          data-testid="button-next-handover-day"
        >
          <span className="text-[15px] leading-none">›</span>
        </button>
      </div>

      {/* 목록 */}
      <div className="s-sect flex items-baseline justify-between">
        <span>이날의 인수인계</span>
        {!writing && (
          <button
            className="text-[12px] font-semibold"
            style={{ color: "var(--s-accent)" }}
            onClick={() => { setWriting(true); setTimeout(() => document.getElementById("handover-write")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }}
            data-testid="button-open-write"
          >
            + 남길 말 쓰기
          </button>
        )}
      </div>

      {!isError && !isLoading && rows.length > 0 && <>
        <Choices label="인수인계 필터" value={scope} change={setScope} choices={[
          ["all", "전체", matched.length], ["unread", "미확인", unread.length], ["important", "중요", importantRows.length],
        ]}/>
        <FindRow label="작성자·내용 검색" value={term} change={setTerm} count={selected.length}/>
        {visible.length > selected.length && <p className="shift-hint" role="status">수정 중인 글도 함께 표시합니다.</p>}
        {!visible.length && <p className="s-empty" role="status">조건에 맞는 인수인계가 없습니다.</p>}
      </>}
      {isError ? <StaffQueryError subject="인수인계" error={error} loading={isFetching} retry={refetch} /> : isLoading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-24 w-full animate-pulse"
              style={{ background: "var(--s-surface)", borderRadius: "var(--s-radius)" }}
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="s-card">
          <div className="s-empty">남겨진 인수인계가 없습니다.</div>
        </div>
      ) : (
        visible.map((r) => {
          const editing = editId === r.id;
          return (
            <div key={r.id} className="s-card work-note" data-important={r.important === 1} data-testid={`row-handover-${r.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap min-w-0 items-center gap-1.5">
                  {r.important === 1 && (
                    <b className="work-urgent"><AlertCircle size={15} aria-hidden="true" />중요</b>
                  )}
                  <span className="truncate text-[13.5px] font-semibold">{r.staffName}</span>
                  <span className="s-k shrink-0">{hhmm(r.createdAt)}</span>
                </div>
                {r.mine && !editing && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      className="s-icon"
                      onClick={() => {
                        setEditId(r.id);
                        setEditBody(r.body);
                      }}
                      aria-label="수정"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>
                    <button className="s-icon" onClick={() => remove(r)} aria-label="삭제">
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                )}
                {editing && (
                  <button className="s-icon shrink-0" onClick={() => setEditId(null)} aria-label="취소">
                    <X className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </button>
                )}
              </div>

              {editing ? (
                <>
                  <textarea
                    className="s-input mt-2.5"
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    rows={3}
                  />
                  <button className="s-pill wide mt-2.5" onClick={() => saveEdit(r)}>
                    저장
                  </button>
                </>
              ) : (
                <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed">{r.body}</p>
              )}

              {/* 확인 */}
              <div className="work-read mt-3 flex items-center justify-between gap-2 pt-2.5" style={{ borderTop: "1px solid var(--s-hair)" }}>
                <div className="min-w-0 text-[11px]" style={{ color: "var(--s-muted)" }}>
                  {!r.pending?.length && !r.readers.length ? "아직 확인한 사람이 없습니다" : (
                    <details className="sr-read">
                      <summary>{r.pending?.length ? "미확인 " + r.pending.length + "명 · 확인 " + r.readers.length + "명" : "모두 확인 " + r.readers.length + "명"}</summary>
                      {!!r.pending?.length && <p>미확인　{r.pending.map(x => x.staffName).join(", ")}</p>}
                      {r.readers.map(x => <p key={x.staffId}>확인　{x.staffName} {x.readAt ? hhmm(x.readAt) : ""}</p>)}
                    </details>
                  )}
                </div>
                {r.mine ? (
                  <span className="shrink-0 text-[11px]" style={{ color: "var(--s-faint)" }}>
                    내가 씀
                  </span>
                ) : r.readByMe ? (
                  <span
                    className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{ background: "var(--s-accent-soft)", color: "var(--s-accent)" }}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.4} />
                    확인함
                  </span>
                ) : (
                  <button
                    className="s-pill shrink-0"
                    onClick={() => confirmRead(r)}
                    data-testid={`button-read-handover-${r.id}`}
                  >
                    확인
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}

      {/* 쓰기 — 읽는 게 먼저라 아래에 두고, 버튼을 눌러야 펼쳐진다 */}
      {writing && (
      <div className="s-card mt-2.5" id="handover-write">
        <textarea
          className="s-input"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="다음 근무자가 알아야 할 것을 적어주세요."
          autoFocus={window.history.state?.staffTask === "write"} aria-label="인수인계 내용" data-testid="input-handover-body"
        />
        <div className="s-li" style={{ paddingBottom: 0 }}>
          <span className="text-[13px]" style={{ color: "var(--s-muted)" }}>
            꼭 확인해야 함
          </span>
          <button
            onClick={() => setImportant((v) => !v)}
            className="s-pill line work-important"
            data-testid="toggle-handover-important"
            aria-label="중요 표시"
            aria-pressed={important}
          >
            {important && <Check size={16} aria-hidden="true" />}
            {important ? "중요 표시됨" : "중요 표시"}
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <button className="s-pill ghost" style={{ flex: "0 0 auto", padding: "0 18px" }} onClick={() => { setWriting(false); setBody(""); setImportant(false); }} data-testid="button-cancel-handover">
            취소
          </button>
          <button className="s-pill wide" onClick={submit} disabled={busy} data-testid="button-submit-handover">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            등록
          </button>
        </div>
      </div>
      )}
      <p className="mt-4 px-2 text-center text-[11px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
        확인 버튼을 누르면 이름이 남습니다.
        <br />
        내가 쓴 글은 수정하거나 지울 수 있습니다.
      </p>
    </div></StaffLayout>
  );
}
