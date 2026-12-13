import { Choices, SectionLinks } from "@/components/StaffTools";
import "@/components/staff-personal.css";
import StaffQueryError from "@/components/StaffQueryError";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffLayout } from "@/components/StaffLayout";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import {
  LEAVE_STATUS_LABEL,
  LEAVE_GRANT_KIND_LABEL,
  type LeaveBalance,
  type LeaveGrant,
  type LeaveRequest,
  type LeaveStatus,
} from "@shared/schema";
import { Plus, AlertTriangle, HelpCircle, ChevronDown, X } from "lucide-react";

type Res =
  | { enabled: false }
  | { enabled: true; balance: LeaveBalance | null; grants: LeaveGrant[]; requests: LeaveRequest[] };

/** 2026-01-01 → 2026년 1월 1일 (같은 해면 1월 1일) */
function koDate(iso: string, withYear = true): string {
  if (!iso || iso.length < 10) return iso;
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
  const thisYear = new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear();
  return withYear && y !== thisYear ? `${y}년 ${m}월 ${d}일` : `${m}월 ${d}일`;
}

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 0.5 단위를 보기 좋게 */
function d(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const GUIDE: { q: string; a: React.ReactNode }[] = [
  {
    q: "연차가 무엇인가요",
    a: "쉬어도 급여가 나오는 휴가입니다. 정해진 일수만큼 쓸 수 있고, 쓰는 만큼 잔여에서 빠집니다.",
  },
  {
    q: "며칠이 생기나요",
    a: (
      <>
        입사일을 기준으로 자동으로 쌓입니다. 입사 1년 전까지는 매달 1일씩 생기고, 입사한 날과 같은 날짜에 하나씩
        늘어납니다. 입사 1년이 되는 날 15일이 한 번에 생기고, 그 뒤로는 매년 같은 날 다시 생깁니다. 3년째부터는 2년마다
        하루씩 늘어납니다.
      </>
    ),
  },
  {
    q: "언제까지 써야 하나요",
    a: "생긴 날로부터 1년입니다. 그 안에 쓰지 않으면 없어집니다. 아래 부여 내역에서 각각의 소멸일을 볼 수 있고, 소멸이 가까워지면 위쪽에 알려드립니다.",
  },
  {
    q: "어떻게 신청하나요",
    a: "연차 신청을 눌러 날짜를 고르면 됩니다. 하루만 쉬려면 시작일과 종료일을 같은 날로 두시고, 여러 날 이어서 쉬려면 기간으로 고르시면 됩니다. 반나절만 쉴 때는 반차를 선택하면 0.5일만 차감됩니다.",
  },
  {
    q: "신청하면 바로 되나요",
    a: "대표님 승인이 있어야 확정됩니다. 승인 전까지는 대기로 뜨고, 이때는 직접 취소할 수 있습니다. 승인된 뒤에 사정이 바뀌면 대표님께 말씀해 주세요.",
  },
  {
    q: "알아두실 것",
    a: "잔여보다 많이 신청할 수는 없습니다. 대기 중인 신청도 미리 빼고 계산합니다. 근무표에 이미 들어가 있는 날이라면 미리 말씀해 주시는 편이 좋습니다.",
  },
];

export default function StaffLeave() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState("all");
  const [guide, setGuide] = useState(false);
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(today());
  const [half, setHalf] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [cancelId, setCancelId] = useState<number | null>(null);
  const dateProblem = !start || (!half && !end)
    ? "신청 날짜를 선택해 주세요."
    : !half && start > end ? "종료일은 시작일과 같거나 이후여야 합니다." : "";
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<Res>({ queryKey: ["/api/staff/leave"] });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/staff/leave"] });
    queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
  };

  async function submit() {
    if (busy || isFetching || dateProblem) return;
    setBusy(true);
    try {
      await apiRequest("POST", "/api/staff/leave/requests", {
        startDate: start,
        endDate: half ? start : end,
        halfDay: half,
        reason: reason.trim(),
      });
      toast({ title: "신청되었습니다.", description: "대표님 승인 후 확정됩니다." });
      setOpen(false);
      setReason("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "연차 신청 내역을 확인해 주세요.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: number) {
    if (cancelId !== null || !confirm("이 신청을 취소할까요?")) return;
    setCancelId(id);
    try {
      await apiRequest("DELETE", `/api/staff/leave/requests/${id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "연차 취소 결과를 확인해 주세요.", description: staffFeedback(err) });
    } finally {
      setCancelId(null);
    }
  }

  if (isError || (!isLoading && !data)) {
    return (
      <StaffLayout title="연차" subtitle="휴가">
        <StaffQueryError subject="연차 내역" error={error} loading={isFetching} retry={refetch} />
      </StaffLayout>
    );
  }

  if (isLoading || !data) {
    return <StaffLayout title="연차" subtitle="휴가"><div role="status" className="s-card text-sm">연차 내역을 불러오는 중…</div></StaffLayout>;
  }

  if (data.enabled === false) {
    return (
      <StaffLayout title="연차" subtitle="휴가">
        <div className="s-card">
          <div className="s-empty">연차 적용 대상이 아닙니다.</div>
        </div>
      </StaffLayout>
    );
  }

  const bal = data.balance;
  const conflicts = dateProblem ? [] : data.requests.filter(r =>
    (r.status === "pending" || r.status === "approved") &&
    r.startDate <= (half ? start : end) && r.endDate >= start
  );
  const available = Math.max(0, (bal?.remaining ?? 0) - (bal?.pending ?? 0));

  return (
    <StaffLayout title="연차" subtitle="휴가">
      {bal ? (
        <section className="leave-balance" aria-label="연차 현황">
          <div className="personal-heading">
            <h2>신청 가능</h2>
            <strong>{d(available)}<small>일</small></strong>
          </div>
          <dl>
            <div><dt>부여</dt><dd>{d(bal.granted)}일</dd></div>
            <div><dt>사용</dt><dd>{d(bal.used)}일</dd></div>
            <div><dt>잔여</dt><dd>{d(bal.remaining)}일</dd></div>
            <div><dt>승인 대기</dt><dd>{d(bal.pending)}일</dd></div>
          </dl>
          {bal.pending > 0 && <p className="personal-note">잔여 {d(bal.remaining)}일에서 승인 대기 {d(bal.pending)}일을 뺀 일수입니다.</p>}
        </section>
      ) : (
        <p className="personal-note py-4">연차 잔여 일수를 확인할 수 없습니다. 관리자에게 문의해 주세요.</p>
      )}

      {(bal?.expiringSoon ?? 0) > 0 && (
        <div className="personal-warning flex items-center gap-2 py-2">
          <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: "var(--knit-alert, #b04626)" }} strokeWidth={1.8} />
          <span className="text-[12.5px]">
            {koDate(bal!.expiringDate)}에 <b className="font-semibold">{d(bal!.expiringSoon)}일</b> 소멸 예정
          </span>
        </div>
      )}

      <SectionLinks links={[["leave-requests", "신청 내역"], ["leave-grants", "부여 내역"]]}/>
      {/* 신청 */}
      {!open ? (
        <button className="s-pill wide mt-2.5" onClick={() => setOpen(true)} data-testid="button-open-leave-form">
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          연차 신청
        </button>
      ) : (
        <>
          <div className="personal-heading mt-3">
            <span>연차 신청</span>
            <button className="s-icon" disabled={busy} onClick={() => setOpen(false)} aria-label="닫기">
              <X className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
          <div className="personal-form leave-form">
            <div className="s-seg personal-tabs" role="group" aria-label="휴가 종류">
              <button className={!half ? "on" : ""} aria-pressed={!half} disabled={busy} onClick={() => setHalf(false)}>연차</button>
              <button className={half ? "on" : ""} aria-pressed={half} disabled={busy} onClick={() => setHalf(true)}
                data-testid="checkbox-half-day" aria-label="반차">반차 · 0.5일</button>
            </div>
            <div className={half ? "" : "personal-pair"}>
              <label>{half ? "날짜" : "시작일"}
                <input className="s-input" type="date" required disabled={busy} value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    if (e.target.value > end) setEnd(e.target.value);
                  }}
                  data-testid="input-leave-start" />
              </label>
              {!half && (
                <label>종료일
                  <input className="s-input" type="date" required min={start} disabled={busy} value={end}
                    onChange={(e) => setEnd(e.target.value)} data-testid="input-leave-end" />
                </label>
              )}
            </div>
            {dateProblem && <p className="personal-warning" role="alert">{dateProblem}</p>}
            <label>사유 (선택)
              <input className="s-input" disabled={busy} maxLength={200} value={reason}
                onChange={(e) => setReason(e.target.value)} placeholder="예시　개인 일정" />
            </label>
            <div className="knit-leave-check" role="status">
              {!dateProblem && <p>{half ? "반차" : "연차"}　{koDate(start)}
                {!half && start !== end && " – " + koDate(end, start.slice(0, 4) !== end.slice(0, 4))}
              </p>}
              {conflicts.length > 0 && <>
                <strong>기간이 겹치는 신청이 {conflicts.length}건 있습니다.</strong>
                {conflicts.map(r => <p key={r.id}>{koDate(r.startDate)}
                  {r.startDate !== r.endDate ? " – " + koDate(r.endDate) : ""}
                  {r.halfDay === 1 && " · 반차"} · {r.status === "pending" ? "승인 대기" : "승인"}</p>)}
              </>}
            </div>
            <div className="personal-actions">
              <button className="s-pill" onClick={submit} disabled={busy || isFetching || !!dateProblem} data-testid="button-submit-leave">
                {busy ? "신청 중…" : half ? "반차 신청" : "연차 신청"}
              </button>
              <button className="s-pill line" disabled={busy} onClick={() => setOpen(false)}>닫기</button>
            </div>
          </div>
        </>
      )}

      {/* 제도 안내 */}
      <div className="leave-guide">
        <button
          aria-expanded={guide} onClick={() => setGuide((v) => !v)}
          className="flex w-full items-center justify-between text-left"
          data-testid="button-toggle-leave-guide"
        >
          <span className="flex items-center gap-1.5 text-[13.5px] font-medium">
            <HelpCircle className="h-4 w-4" style={{ color: "var(--s-muted)" }} strokeWidth={1.6} />
            연차 제도 안내
          </span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${guide ? "rotate-180" : ""}`}
            style={{ color: "var(--s-faint)" }}
          />
        </button>
        {guide && (
          <div className="mt-3 space-y-3.5 pt-3" style={{ borderTop: "1px solid var(--s-hair)" }}>
            {GUIDE.map((g) => (
              <div key={g.q}>
                <div className="text-[13px] font-semibold">{g.q}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
                  {g.a}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 신청 내역 */}
      <div className="s-sect shift-target" id="leave-requests" tabIndex={-1}>신청 내역</div>
      {data.requests.length > 0 && <Choices label="신청 상태" value={scope} change={setScope} choices={[
        ["all", "전체", data.requests.length],
        ["pending", "승인 대기", data.requests.filter(r => r.status === "pending").length],
        ["approved", "승인", data.requests.filter(r => r.status === "approved").length],
        ["rejected", "반려", data.requests.filter(r => r.status === "rejected").length],
      ]}/>}
      {data.requests.length === 0 ? (
        <div className="s-card">
          <div className="s-empty" style={{ padding: "28px 20px" }}>
            신청한 연차가 없습니다.
          </div>
        </div>
      ) : scope !== "all" && !data.requests.some(r => r.status === scope) ? (
        <p className="s-empty" role="status">해당 상태의 신청 내역이 없습니다.</p>
      ) : (
        data.requests.filter(r => scope === "all" || r.status === scope).map((r) => {
          const st = r.status as LeaveStatus;
          return (
            <div key={r.id} className="personal-record" data-testid={`row-leave-${r.id}`}>
              <div className="personal-heading">
                <strong>{koDate(r.startDate)}{r.startDate !== r.endDate && ` – ${koDate(r.endDate)}`}</strong>
                <span className="personal-state" data-state={st}>{LEAVE_STATUS_LABEL[st] ?? r.status}</span>
              </div>
              <div className="leave-reason">
                <span>{d(r.days)}일{r.halfDay === 1 ? " (반차)" : ""}{r.reason && ` · ${r.reason}`}</span>
                {st === "pending" && (
                  <button className="personal-text-button" disabled={cancelId !== null} onClick={() => cancel(r.id)} aria-label="신청 취소">
                    {cancelId === r.id ? "취소 중…" : "신청 취소"}
                  </button>
                )}
              </div>
              {r.adminMemo && <p className="personal-note">관리자 메모　{r.adminMemo}</p>}
            </div>
          );
        })
      )}

      {/* 부여 내역 */}
      <div className="s-sect shift-target" id="leave-grants" tabIndex={-1}>부여 내역</div>
      {bal?.hireDate && <div className="personal-note">입사일 {koDate(bal.hireDate)}</div>}
      {data.grants.length === 0 ? (
        <div className="s-card">
          <div className="s-empty" style={{ padding: "28px 20px" }}>
            부여된 연차가 없습니다.
          </div>
        </div>
      ) : (
        <div className="personal-lines mt-2">
          {data.grants.map((g) => (
            <div key={g.id} className="s-li">
              <div className="min-w-0">
                <div className="text-[13px]">{koDate(g.grantDate)}</div>
                <div className="s-k">
                  {LEAVE_GRANT_KIND_LABEL[g.kind] ?? g.kind} · {koDate(g.expiresAt)} 소멸
                </div>
              </div>
              <span className="text-[13px] font-semibold">{g.days > 0 ? "+" : ""}{d(g.days)}일</span>
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 px-2 text-center text-[11px] leading-relaxed" style={{ color: "var(--s-muted)" }}>
        연차는 발생일로부터 1년 안에 쓰지 않으면 없어집니다.
      </p>
    </StaffLayout>
  );
}
