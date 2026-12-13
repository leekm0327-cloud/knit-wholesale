import { FindRows, SectionLinks } from "@/components/AdminDeskTools";
import { matchesSearch } from "@/components/AdminListTools";
import { useTodayTarget, useTodayScroll } from '@/lib/today-target';
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-people.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmtDateTime } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import {
  LEAVE_STATUS_LABEL,
  LEAVE_GRANT_KIND_LABEL,
  type LeaveBalance,
  type LeaveGrant,
  type LeaveRequest,
  type LeaveStatus,
  type PublicStaff,
} from "@shared/schema";
import { Loader2, Check, X, Trash2, Plus } from "lucide-react";

type Res = {
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  grants: LeaveGrant[];
  staff: PublicStaff[];
};

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function d(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export default function AdminStaffLeave() {
  const todayTarget = useTodayTarget('leave');
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";
  const [remaining, setRemaining] = useState<Record<number,{startTime:string;endTime:string}>>({});
  const [busy, setBusy] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  const [gStaff, setGStaff] = useState("");
  const [gDays, setGDays] = useState("1");
  const [gDate, setGDate] = useState(today());
  const [gMemo, setGMemo] = useState("");

  const { data, isLoading, isError, refetch } = useQuery<Res>({ queryKey: ["/api/admin/staff/leave"], refetchInterval: 60000, staleTime: 0 });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin/staff/leave"] });
    queryClient.invalidateQueries({ predicate:q=>String(q.queryKey[0]).includes("/staff/") });
  };

  const pending = (data?.requests ?? []).filter((r) => r.status === "pending");
  useTodayScroll(`leave-task-${todayTarget?.id}`, !!todayTarget?.id && !!data);
  const decided = (data?.requests ?? []).filter((r) => r.status !== "pending");
  const [balanceTerm, setBalanceTerm] = useState("");
  const [expiring, setExpiring] = useState(false);
  const balances = (data?.balances ?? []).filter(b =>
    (!expiring || b.expiringSoon > 0) && matchesSearch(balanceTerm, [b.name, b.hireDate]));
  const expiringCount = (data?.balances ?? []).filter(b=>b.expiringSoon > 0).length;
  const nameOf = new Map((data?.staff ?? []).map((s) => [s.id, s.name]));

  async function decide(id: number, status: "approved" | "rejected") {
    setBusy(true);
    try {
      await apiRequest("PATCH", `/api/admin/staff/leave/requests/${id}`, { status, remaining:remaining[id] });
      toast({ title: status === "approved" ? "승인했습니다." : "반려했습니다." });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "처리 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function addGrant() {
    const staffId = Number(gStaff);
    const days = Number(gDays);
    if (!staffId) {
      toast({ variant: "destructive", title: "직원을 선택해 주세요." });
      return;
    }
    if (!Number.isFinite(days) || days === 0) {
      toast({ variant: "destructive", title: "일수를 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff/leave/grants", {
        staffId,
        days,
        grantDate: gDate,
        memo: gMemo.trim(),
      });
      toast({ title: "부여되었습니다." });
      setGrantOpen(false);
      setGMemo("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "부여 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeGrant(id: number) {
    if (!confirm("이 부여 기록을 지울까요? 자동 부여분은 다음 조회 때 다시 생깁니다.")) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/leave/grants/${id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  return (
    <AdminLayout>
      <div className="admin-desk erp-page people-page">
        <div className="eyebrow">Annual Leave</div>
        <h1>연차 관리</h1>
        <AdminFold id="AdminStaffLeave.tsx-intro-0"><p>
          직원 계정에서 입사일을 입력하고 연차 적용을 켜면 입사일 기준으로 자동 부여됩니다. 연차는 발생일로부터 1년 뒤 소멸합니다.
        </p></AdminFold>
        {isError ? (
          <p role="alert" className="people-empty">연차 내역을 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : isLoading || !data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <SectionLinks label="연차 내역 바로가기" items={[
              ["desk-leave-requests", "승인 대기 " + pending.length + "건"], ["desk-leave-balance", "직원별 연차"],
              ["desk-leave-reviewed", "처리 내역"], ["desk-leave-grants", "부여 이력"]
            ]}/>
            <section className="people-block">
              <div className="people-heading">
                <h2 id="desk-leave-requests" tabIndex={-1}>승인 대기</h2><strong data-alert={pending.length > 0}>{pending.length}건</strong>
              </div>
              {pending.length === 0 ? (
                <p className="people-empty">대기 중인 신청이 없습니다.</p>
              ) : (
                <p className="people-note">{isOwner
                  ? "종일 연차를 승인하면 해당 근무 배정이 해제됩니다. 반차는 실제 근무할 시간을 입력해 주세요."
                  : "연차 승인과 반려는 대표만 가능합니다."}</p>
              )}
              {pending.map(r => (
                <article key={r.id} id={`leave-task-${r.id}`} tabIndex={-1}
                  className={`people-request ${todayTarget?.id === r.id ? "today-target" : ""}`}
                  data-testid={`row-pending-${r.id}`}>
                  <div>
                    <div className="people-identity">
                      <h3>{r.staffName}</h3><strong>{r.halfDay === 1 ? "반차 · " : ""}{d(r.days)}일</strong>
                    </div>
                    <div className="people-period">{r.startDate}{r.startDate !== r.endDate && ` ~ ${r.endDate}`}</div>
                    {r.reason && <p className="people-reason">{r.reason}</p>}
                    <p>신청 {fmtDateTime(r.createdAt)}</p>
                  </div>
                  {isOwner && (
                    <div className="people-decision">
                      {r.halfDay === 1 && (
                        <div className="people-dates">
                          <label>근무 시작
                            <Input aria-label="반차 근무 시작" type="time" value={remaining[r.id]?.startTime || ""}
                              onChange={e => setRemaining({ ...remaining, [r.id]: { ...remaining[r.id], startTime: e.target.value } })} />
                          </label>
                          <label>근무 종료
                            <Input aria-label="반차 근무 종료" type="time" value={remaining[r.id]?.endTime || ""}
                              onChange={e => setRemaining({ ...remaining, [r.id]: { ...remaining[r.id], endTime: e.target.value } })} />
                          </label>
                        </div>
                      )}
                      <div className="people-buttons">
                        <Button size="sm" onClick={() => decide(r.id, "approved")} disabled={busy}><Check />승인</Button>
                        <Button size="sm" variant="outline" onClick={() => decide(r.id, "rejected")} disabled={busy}><X />반려</Button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </section>

            <section className="people-block">
              <div className="people-heading">
                <h2 id="desk-leave-balance" tabIndex={-1}>직원별 연차</h2>
                {isOwner && (
                  <Button size="sm" variant="outline" aria-expanded={grantOpen}
                    onClick={() => setGrantOpen(v => !v)}>
                    {!grantOpen && <Plus />}{grantOpen ? "닫기" : "수동 부여"}
                  </Button>
                )}
              </div>
              {isOwner && grantOpen && (
                <div className="people-form">
                  <h3>연차 수동 부여</h3>
                  <p>차감할 때는 일수에 음수를 입력하세요. 수동 부여한 연차도 발생일로부터 1년 뒤 소멸합니다.</p>
                  <div className="people-manual">
                    <label>직원
                      <select value={gStaff} onChange={e => setGStaff(e.target.value)}>
                        <option value="">직원 선택</option>
                        {data.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </label>
                    <label>발생일<Input type="date" value={gDate} onChange={e => setGDate(e.target.value)} /></label>
                    <label>일수<Input value={gDays} onChange={e => setGDays(e.target.value)} /></label>
                    <label>메모<Input value={gMemo} onChange={e => setGMemo(e.target.value)} placeholder="포상 등" /></label>
                    <Button onClick={addGrant} disabled={busy} data-testid="button-add-grant">
                      {busy ? <Loader2 className="animate-spin" /> : "저장"}
                    </Button>
                  </div>
                </div>
              )}
              {!data.balances.length && (
                <p className="people-empty">연차 적용 중인 직원이 없습니다. 직원 계정에서 입사일과 연차 적용 여부를 확인해 주세요.</p>
              )}
              {data.balances.length > 0 && <>
                <FindRows label="직원별 연차 검색" placeholder="이름·입사일 검색" value={balanceTerm} change={setBalanceTerm}
                  count={balances.length} active={expiring} reset={()=>{setBalanceTerm("");setExpiring(false)}}/>
                <label className="desk-choice"><input type="checkbox" checked={expiring} onChange={e=>setExpiring(e.target.checked)}/>
                  소멸 예정만 보기 {expiringCount}명</label>
              </>}
              <ul>
                {balances.map(b => (
                  <li className="people-row" key={b.staffId}>
                    <div>
                      <h3>{b.name}</h3>
                      <p className="people-figures">
                        <span>입사 {b.hireDate || "미입력"}</span>
                        <span>부여 {d(b.granted)}일</span><span>사용 {d(b.used)}일</span>
                        {b.pending > 0 && <span>대기 {d(b.pending)}일</span>}
                      </p>
                      {b.expiringSoon > 0 && <p data-alert="true">{b.expiringDate}에 {d(b.expiringSoon)}일 소멸 예정</p>}
                    </div>
                    <div className="people-value">
                      <p>잔여</p><strong data-alert={b.remaining < 0}>{d(b.remaining)}일</strong>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <details className="people-fold" id="desk-leave-reviewed" tabIndex={-1}>
              <summary>처리 내역 <span>{decided.length}건</span></summary>
              {!decided.length && <p className="people-empty">처리된 신청이 없습니다.</p>}
              {decided.map(r => (
                <div key={r.id} className="people-row">
                  <div>
                    <div className="people-identity">
                      <h3>{r.staffName}</h3>
                      <strong data-accent={r.status === "approved"} data-alert={r.status === "rejected"}>
                        {LEAVE_STATUS_LABEL[r.status as LeaveStatus] ?? r.status}
                      </strong>
                    </div>
                    <div>{r.startDate}{r.startDate !== r.endDate ? ` ~ ${r.endDate}` : ""} · {d(r.days)}일</div>
                    <p>{[r.decidedByName, r.decidedAt && fmtDateTime(r.decidedAt)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <button className="people-delete" aria-label={`${r.staffName} ${r.startDate} 신청 기록 삭제`}
                    onClick={async () => {
                      if (!confirm("이 기록을 지울까요?")) return;
                      await apiRequest("DELETE", `/api/admin/staff/leave/requests/${r.id}`);
                      invalidate();
                    }}><Trash2 size={16} /></button>
                </div>
              ))}
            </details>
            <details className="people-fold" id="desk-leave-grants" tabIndex={-1}>
              <summary>부여 이력 <span>{data.grants.length}건</span></summary>
              {!data.grants.length && <p className="people-empty">부여 기록이 없습니다.</p>}
              {data.grants.map(g => (
                <div key={g.id} className="people-row">
                  <div>
                    <h3>{nameOf.get(g.staffId) ?? "-"}</h3>
                    <p>{g.grantDate} · {LEAVE_GRANT_KIND_LABEL[g.kind] ?? g.kind}</p>
                    <p>{g.expiresAt} 소멸{g.memo ? ` · ${g.memo}` : ""}</p>
                  </div>
                  <div className="people-grant">
                    <strong data-alert={g.days < 0}>{g.days > 0 ? "+" : ""}{d(g.days)}일</strong>
                    {isOwner && (
                      <button className="people-delete" aria-label={`${nameOf.get(g.staffId) ?? ""} ${g.grantDate} 부여 기록 삭제`}
                        onClick={() => removeGrant(g.id)}><Trash2 size={16} /></button>
                    )}
                  </div>
                </div>
              ))}
            </details>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
