import {useShiftTypes} from '@/components/ShiftTypesEditor';
import { StaffWorkStatus } from "@/components/StaffWorkStatus";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import StaffWeekTeam from "@/components/StaffWeekTeam";
import StaffQueryError from "@/components/StaffQueryError";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import { isStaffMobile } from "@shared/staff-phone";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { type StaffHome as StaffHomeData } from "@shared/schema";
import { LogIn, LogOut, Loader2, ChevronRight, AlertCircle, Check, Package, ShoppingBasket } from "lucide-react";

function hhmm(ts: number | null | undefined): string {
  if (!ts) return "--:--";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function fmtMinutes(m: number): string {
  if (!m) return "0시간";
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm === 0 ? `${h}시간` : `${h}시간 ${mm}분`;
}

function fmtToday(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${dow}요일`;
}

export default function StaffHome() {
  const {label:slotLabel}=useShiftTypes(false);
  const { data: me } = useStaff();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery<StaffHomeData>({
    queryKey: ["/api/staff/home"],
    refetchInterval: 60000,
  });

  const att = data?.attendance ?? null;
  const workedIn = !!att?.clockInAt;
  const workedOut = !!att?.clockOutAt;

  async function punch(kind: "clock-in" | "clock-out") {
    if (busy) return;
    if (kind === "clock-out" && !window.confirm("지금 퇴근을 기록할까요? 잘못 기록한 경우 관리자에게 정정을 요청해 주세요.")) return;
    setBusy(true);
    try {
      await apiRequest("POST", `/api/staff/attendance/${kind}`);
      toast({ title: kind === "clock-in" ? "출근 기록되었습니다." : "퇴근 기록되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
      queryClient.invalidateQueries({ queryKey: ["/api/staff/work-status"] });
    } catch (err) {
      toast({ variant: "destructive", title: "실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function readHandover(id: number) {
    try {
      await apiRequest("POST", `/api/staff/handover/${id}/read`);
      queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] });
    } catch (err) {
      toast({ variant: "destructive", title: "실패", description: errMsg(err) });
    }
  }

  const newHandovers = data?.handoverNew ?? [];

  if (isError) return <StaffLayout title="오늘" greeting><StaffQueryError retry={refetch} /></StaffLayout>;
  if (isLoading || !data) return <StaffLayout title="오늘" greeting><div className="s-card mt-3" role="status">오늘 근무 정보를 불러오는 중…</div></StaffLayout>;

  return (
    <StaffLayout title="오늘" greeting>
      {/* 오늘 근무 — 화면에서 가장 중요한 하나 */}
      <button
        onClick={() => navigate("/staff/schedule")}
        className="s-dark flex w-full items-center justify-between text-left"
        data-testid="banner-today-shift"
      >
        <div>
          <div className="s-k">{fmtToday(data?.today ?? "")}</div>
          <div className="mt-0.5 text-[19px] font-semibold tracking-wide">
            {data?.shift ? (data.shift.position ? slotLabel(data.shift.position).toUpperCase() : "근무") : "휴무"}
          </div>
        </div>
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ background: "#fff", color: "var(--s-ink)" }}
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2} />
        </span>
      </button>

      {/* 출퇴근 */}
      <div className="s-sect">출퇴근</div>
      <div className="s-card">
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-xl" style={{ background: "var(--s-bg)" }} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="s-k">출근</div>
                <div className={`s-big ${workedIn ? "" : "off"}`}>{hhmm(att?.clockInAt)}</div>
              </div>
              <div>
                <div className="s-k">퇴근</div>
                <div className={`s-big ${workedOut ? "" : "off"}`}>{hhmm(att?.clockOutAt)}</div>
              </div>
            </div>

            {/* 상태에 맞는 버튼 하나만 — 눌러야 할 버튼만 크게 */}
            {!workedIn ? (
              <button
                className="s-pill wide mt-3"
                onClick={() => punch("clock-in")}
                disabled={busy}
                data-testid="button-clock-in"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" strokeWidth={1.8} />}
                출근
              </button>
            ) : !workedOut ? (
              <button
                className="s-pill wide mt-3"
                onClick={() => punch("clock-out")}
                disabled={busy}
                data-testid="button-clock-out"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" strokeWidth={1.8} />}
                퇴근
              </button>
            ) : (
              <div
                className="mt-3 rounded-full px-3 py-2 text-center text-[12px] font-medium"
                style={{ background: "var(--s-accent-soft)", color: "var(--s-accent)" }}
                data-testid="badge-clock-done"
              >
                오늘 근무를 마쳤습니다
              </div>
            )}

            <div className="mt-3 flex justify-between text-[11px]" style={{ color: "var(--s-muted)" }}>
              <span>이번 주 {fmtMinutes(data?.weekMinutes ?? 0)}</span>
              <span>이번 달 {fmtMinutes(data?.monthMinutes ?? 0)}</span>
            </div>
          </>
        )}
      </div>

      <StaffWorkStatus />
      {me && !isStaffMobile(me.phone || '') && <button type="button" className="s-card mt-3 w-full text-left" onClick={() => navigate('/staff/me')} data-testid="register-my-phone"><span className="text-sm font-medium">알림 받을 휴대전화번호 등록하기 →</span><p className="mt-1 text-xs" style={{ color: 'var(--s-muted)' }}>근무·업무 기록 안내를 받을 본인 번호를 확인해 주세요.</p></button>}

      {/* 새 인수인계 — 출퇴근 아래에서 펼쳐 읽고 확인한다 */}
      {newHandovers.length > 0 && (
        <details className="s-card group mt-3" style={{ padding: "13px 15px", boxShadow: "0 2px 10px rgba(92,115,87,.16)" }}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden" data-testid="toggle-home-handovers">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold">새 인수인계 {newHandovers.length}건</span>
              {newHandovers.some((h) => h.important === 1) && (
                <span className="flex items-center gap-1 text-[12px] font-medium" style={{ color: "#a2483f" }}>
                  <AlertCircle className="h-3.5 w-3.5" />
                  중요 {newHandovers.filter((h) => h.important === 1).length}건
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[12px]" style={{ color: "var(--s-muted)" }}>
              <span className="group-open:hidden">펼치기</span>
              <span className="hidden group-open:inline">접기</span>
              <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" />
            </span>
          </summary>
          {newHandovers.map((h) => (
            <div key={h.id} className="mt-2.5" data-testid={`home-handover-${h.id}`}>
              <div className="flex items-center gap-1.5">
                {h.important === 1 && (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" style={{ color: "#a2483f" }} strokeWidth={1.8} />
                )}
                <span className="text-[12.5px] font-semibold">{h.staffName}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed">{h.body}</p>
              <button
                className="mt-2 flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                style={{ background: "var(--s-ink)", color: "#fff" }}
                onClick={() => readHandover(h.id)}
                data-testid={`home-read-handover-${h.id}`}
              >
                <Check className="h-3 w-3" strokeWidth={2.6} />
                확인
              </button>
            </div>
          ))}
          <button
            className="mt-3 text-[11.5px]"
            style={{ color: "var(--s-muted)" }}
            onClick={() => navigate("/staff/handover")}
          >
            인수인계 전체 보기 ›
          </button>
        </details>
      )}

      {/* 이번 주 */}
      {data && (
        <>
          <div className="s-sect flex items-baseline justify-between">
            <span>이번 주</span>
            <span className="text-[11px] font-normal" style={{ color: "var(--s-muted)" }}>
              근무 {data.weekShifts.length}일
            </span>
          </div>
          <StaffWeekTeam
            from={data.weekFrom}
            today={data.today}
            staffId={data.staff.id}
            myShifts={data.weekShifts}
            onOpenSchedule={() => navigate("/staff/schedule")}
          />
        </>
      )}

      {/* 오늘 인수인계 · 준비 작업 */}
      <div className="s-sect">오늘 할 일</div>
      <div className="s-card" style={{ padding: "4px 16px" }}>
        <button
          onClick={() => navigate("/staff/handover")}
          className="s-li w-full text-left"
          data-testid="link-handover"
        >
          <span className="s-a">인수인계</span>
          <span className="flex items-center gap-1.5">
            {(data?.handoverUnread ?? 0) > 0 ? (
              <span
                className="rounded-full px-2 py-[3px] text-[10.5px] font-medium"
                style={{ background: "var(--s-accent-soft)", color: "var(--s-accent)" }}
              >
                미확인 {data?.handoverUnread}
              </span>
            ) : (
              <span className="s-b">{(data?.handoverCount ?? 0) > 0 ? `${data?.handoverCount}건 확인함` : "없음"}</span>
            )}
            <ChevronRight className="h-4 w-4" style={{ color: "var(--s-faint)" }} />
          </span>
        </button>
        <button onClick={() => navigate("/staff/dessert")} className="s-li w-full text-left" data-testid="link-prep">
          <span className="s-a">준비 작업</span>
          <span className="flex items-center gap-1.5">
            {(data?.prepTodo ?? 0) > 0 ? (
              <span
                className="rounded-full px-2 py-[3px] text-[10.5px] font-medium"
                style={{ background: "var(--s-ink)", color: "#fff" }}
              >
                {data?.prepTodo}개 남음
              </span>
            ) : (
              <span className="s-b">{(data?.prepTotal ?? 0) > 0 ? "모두 완료" : "없음"}</span>
            )}
            <ChevronRight className="h-4 w-4" style={{ color: "var(--s-faint)" }} />
          </span>
        </button>
      </div>

      <section aria-labelledby="staff-stock-shortcuts">
        <h2 className="s-sect" id="staff-stock-shortcuts">매장 원두</h2>
        <div className="staff-stock-shortcuts">
          <button type="button" className="s-card" onClick={() => navigate("/staff/supply/stock")} data-testid="link-bean-stock">
            <Package aria-hidden="true" size={18} />
            <strong>재고 기록</strong><small>남은 원두 수량 입력</small>
          </button>
          <button type="button" className="s-card" onClick={() => navigate("/staff/supply/bean-orders")} data-testid="link-bean-orders">
            <ShoppingBasket aria-hidden="true" size={18} />
            <strong>매장 원두 주문</strong><small>요청 보내기·진행 확인</small>
          </button>
        </div>
      </section>

      {/* 공지 */}
      <div className="s-sect flex items-baseline justify-between">
        <span>공지사항</span>
        {(data?.unreadAnnouncements ?? 0) > 0 && (
          <span className="text-[11px] font-normal" style={{ color: "var(--s-accent)" }}>
            읽지 않음 {data?.unreadAnnouncements}
          </span>
        )}
      </div>
      <button
        onClick={() => navigate("/staff/notices")}
        className="s-card block w-full text-left"
        data-testid="link-latest-announcement"
      >
        {data?.latestAnnouncement ? (
          <div className="s-li" style={{ padding: "2px 0" }}>
            <span className="s-a truncate">{data.latestAnnouncement.title}</span>
            <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--s-faint)" }} />
          </div>
        ) : (
          <div className="py-0.5 text-[12px]" style={{ color: "var(--s-muted)" }}>
            등록된 공지가 없습니다.
          </div>
        )}
      </button>

      {/* 연차 */}
      {data?.leaveEnabled && (
        <>
          <div className="s-sect">연차</div>
          <button
            onClick={() => navigate("/staff/leave")}
            className="s-card block w-full text-left"
            data-testid="link-leave"
          >
            <div className="s-li" style={{ padding: "2px 0" }}>
              <span className="s-a">잔여</span>
              <span className="s-b">
                <b>{data.leaveRemaining}일</b>
                {data.leavePending > 0 ? ` · 대기 ${data.leavePending}일` : ""}
              </span>
            </div>
          </button>
        </>
      )}
    </StaffLayout>
  );
}
