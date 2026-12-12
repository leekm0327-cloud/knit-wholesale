import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import { kstDay } from "@shared/staff-alerts";
import StaffQueryError from "./StaffQueryError";

const API = "/api/staff/work-status";
type Open = {
  id: number;
  work_date: string;
  clock_in_at: number;
  pending: boolean;
  canSnooze: boolean;
  snooze: { until_at: number; count: number } | null;
};
type Data = {
  snoozeMinutes: number;
  maxSnoozes: number;
  open: Open[];
  requests: { id: number; work_date: string; requested_out: number; status: string; decision_memo: string }[];
};

const statusText: Record<string, string> = { pending: "승인 대기", approved: "반영 완료", rejected: "반려" };
const clock = (ts: number) => new Date(ts).toLocaleTimeString("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function StaffWorkStatus() {
  const q = useQuery<Data>({ queryKey: [API], refetchInterval: 60000 });
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Open | null>(null);
  const [actualDay, setActualDay] = useState(kstDay());
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function act(path: string, body: unknown) {
    if (busy || q.isError) return;
    setBusy(true);
    try {
      await apiRequest("POST", API + path, body);
      await qc.invalidateQueries({ queryKey: [API] });
      if (path === "/request") setEditing(null);
      toast({ title: path === "/snooze"
        ? `${q.data?.snoozeMinutes}분 뒤 다시 확인할게요.`
        : "퇴근 수정 요청을 보냈습니다. 소유자 승인 후 반영됩니다." });
    } catch (e) {
      toast({ title: path === "/snooze" ? "재알림 설정을 확인해 주세요." : "퇴근 수정 요청 내역을 확인해 주세요.",
        description: staffFeedback(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  if (q.isError) return <StaffQueryError subject="퇴근 기록" error={q.error} retry={q.refetch} loading={q.isFetching} />;
  if (!q.data) return null;
  const { open, requests, maxSnoozes } = q.data;
  const rows = open.filter((r) => r.canSnooze || r.work_date < kstDay() || r.pending);
  return (
    <>
      {rows.map((r) => {
        const active = editing?.id === r.id;
        const snoozed = (r.snooze?.until_at ?? 0) > Date.now();
        const reachedLimit = (r.snooze?.count ?? 0) >= maxSnoozes;
        return (
          <section className="correction" key={r.id} data-testid="work-status-card">
            <div className="personal-heading">
              <h3>퇴근 기록 확인</h3>
              <span className={r.pending ? "personal-state" : "personal-warning"}>{r.pending ? "승인 대기" : "퇴근 미기록"}</span>
            </div>
            <p className="personal-note">{r.work_date} 근무{r.clock_in_at ? ` · ${clock(r.clock_in_at)} 출근` : ""}</p>
            {r.pending ? <p className="mt-2 text-sm">승인 후 실제 퇴근 시간이 반영됩니다.</p> : active ? (
              <form className="personal-form" onSubmit={(e) => {
                e.preventDefault();
                if (time && actualDay && reason.trim()) void act("/request", { day: r.work_date, actualDay, time, reason });
              }}>
                <div className="personal-pair">
                  <label>실제 퇴근일
                    <input required type="date" aria-label="실제 퇴근일" value={actualDay} onChange={(e) => setActualDay(e.target.value)} className="s-input" disabled={busy} />
                  </label>
                  <label>실제 퇴근 시간
                    <input required type="time" aria-label="실제 퇴근 시간" value={time} onChange={(e) => setTime(e.target.value)} className="s-input" disabled={busy} />
                  </label>
                </div>
                <label>수정 사유
                  <textarea required maxLength={1000} aria-label="수정 사유" placeholder="퇴근 기록이 빠진 이유를 적어 주세요."
                    rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="s-input" disabled={busy} />
                </label>
                <div className="personal-actions">
                  <button disabled={busy || !reason.trim() || !time || !actualDay} className="s-pill" type="submit">
                    {busy ? "처리 중…" : "소유자에게 승인 요청"}
                  </button>
                  <button type="button" className="s-pill line" disabled={busy} onClick={() => setEditing(null)}>닫기</button>
                </div>
              </form>
            ) : (
              <>
                <p className="my-2 text-[13px]">{r.canSnooze ? "근무 중이면 재알림을 설정하세요. " : ""}이미 퇴근했다면 실제 퇴근 시간을 알려 주세요.</p>
                <div className="correction-choices">
                  {r.canSnooze && (
                    <button className="s-pill line" disabled={busy || reachedLimit || snoozed} onClick={() => act("/snooze", { day: r.work_date })}>아직 근무 중</button>
                  )}
                  <button className="s-pill" disabled={busy || rows.some((item) => !item.pending && item.id === editing?.id)} onClick={() => {
                    setEditing(r);
                    setActualDay(r.work_date);
                    setTime("");
                    setReason("");
                  }}>실제 퇴근 시간 요청</button>
                </div>
                {r.snooze && <p className="personal-note mt-2">재알림 {r.snooze.count}/{maxSnoozes}회
                  {snoozed ? ` · ${clock(r.snooze.until_at)} 이후 확인` : reachedLimit ? " · 재알림 횟수를 모두 사용했습니다." : ""}
                </p>}
              </>
            )}
          </section>
        );
      })}
      {requests.length > 0 && (
        <details className="personal-disclosure group">
          <summary>퇴근 수정 요청 내역<ChevronDown aria-hidden size={16} className="group-open:rotate-180" /></summary>
          {requests.map((r) => (
            <div key={r.id} className="personal-record">
              <div className="personal-heading">
                <strong>{r.work_date} 근무</strong>
                <span className="personal-state" data-state={r.status}>{statusText[r.status] || "상태 확인 필요"}</span>
              </div>
              <p>요청한 퇴근 시간　{kstDay(r.requested_out) !== r.work_date && kstDay(r.requested_out) + " "}{clock(r.requested_out)}</p>
              {r.decision_memo && <p className="personal-note">{r.decision_memo}</p>}
            </div>
          ))}
        </details>
      )}
    </>
  );
}
