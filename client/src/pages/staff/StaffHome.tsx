import ShiftBrief from "@/components/ShiftBrief";
import { SectionLinks } from "@/components/StaffTools";
import "@/components/staff-personal.css";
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
import { staffFeedback } from "@/lib/staff-feedback";
import { type StaffHome as StaffHomeData } from "@shared/schema";
import { LogIn, LogOut, Loader2, ChevronRight, AlertCircle, Check, Package, ShoppingBasket } from "lucide-react";

function hhmm(ts: number | null | undefined): string {
  if (!ts) return "--:--";
  const d = new Date(ts + 9 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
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
  const {label:slotLabel, types, isSuccess: hasRoles}=useShiftTypes(false);
  const { data: me } = useStaff();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [reading, setReading] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, isLoading, isError, refetch, error, isFetching } = useQuery<StaffHomeData>({
    queryKey: ["/api/staff/home"],
    enabled: !!me, staleTime: 15000, refetchOnWindowFocus: true, refetchInterval: 60000,
  });

  const openDay = (staffDay?: string) => navigate("/staff/schedule", { state: { staffDay } });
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/staff/work-status"] }),
      ]);
    } catch (err) {
      toast({ variant: "destructive", title: kind === "clock-in" ? "출근 기록을 확인해 주세요." : "퇴근 기록을 확인해 주세요.", description: staffFeedback(err) });
    } finally {
      setBusy(false);
    }
  }

  async function readHandover(id: number) {
    if (reading !== null) return;
    setReading(id);
    try {
      await apiRequest("POST", `/api/staff/handover/${id}/read`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/staff/home"] }),
        queryClient.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/staff/handover?date=") }),
      ]);
    } catch (err) {
      toast({ variant: "destructive", title: "인수인계 확인을 저장하지 못했습니다.", description: staffFeedback(err) });
    } finally {
      setReading(null);
    }
  }

  const newHandovers = data?.handoverNew ?? [];

  if (isError) return <StaffLayout title="오늘" greeting><StaffQueryError retry={refetch} subject="오늘 근무 정보" error={error} loading={isFetching} /></StaffLayout>;
  if (isLoading || !data) return <StaffLayout title="오늘" greeting><div className="s-card mt-3" role="status">오늘 근무 정보를 불러오는 중…</div></StaffLayout>;

  return (
    <StaffLayout title="오늘" greeting>
      <div className="personal-home">
        {/* 오늘 근무 — 화면에서 가장 중요한 하나 */}
        <button
          onClick={() => openDay(data?.today)}
          className="staff-shift-row flex w-full items-center justify-between text-left"
          data-testid="banner-today-shift"
        >
          <div className="staff-shift-facts min-w-0">
            <span className="s-k">{fmtToday(data?.today ?? "")}</span>
            <span className="staff-shift-title min-w-0 [overflow-wrap:anywhere]">
              {data?.shift ? (data.shift.position ? slotLabel(data.shift.position).toUpperCase() : "근무") : "휴무"}
            </span>
            {data?.shift?.startTime && data.shift.endTime && <span className="staff-shift-hours">{data.shift.startTime}–{data.shift.endTime}</span>}
          </div>
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </span>
        </button>

        {/* 출퇴근 */}
        <section className="punch-panel" aria-label="출퇴근">
          <div className="personal-heading">
            <h2>출퇴근</h2>
            <span className="personal-state" role="status">
              {workedOut ? <span data-testid="badge-clock-done">오늘 근무를 마쳤습니다</span> : workedIn ? "근무 중" : "출근 전"}
            </span>
          </div>
          <div className="punch-row">
            <div>
              <div className="s-k">출근</div>
              <div className={`s-big ${workedIn ? "" : "off"}`}>{hhmm(att?.clockInAt)}</div>
            </div>
            <div>
              <div className="s-k">퇴근</div>
              <div className={`s-big ${workedOut ? "" : "off"}`}>{hhmm(att?.clockOutAt)}</div>
            </div>
            {!workedIn ? (
              <button className="s-pill staff-primary" onClick={() => punch("clock-in")} disabled={busy} data-testid="button-clock-in">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
                출근
              </button>
            ) : !workedOut && (
              <button className="s-pill staff-primary" onClick={() => punch("clock-out")} disabled={busy} data-testid="button-clock-out">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
                퇴근
              </button>
            )}
          </div>
          <dl className="punch-totals">
            <div><dt>이번 주</dt><dd>{fmtMinutes(data.weekMinutes ?? 0)}</dd></div>
            <div><dt>이번 달</dt><dd>{fmtMinutes(data.monthMinutes ?? 0)}</dd></div>
          </dl>
        </section>

        {workedIn && !workedOut && me && me.id === data.staff.id && <ShiftBrief
          key={me.id + "-" + data.today} day={data}
          role={(hasRoles && types.find(t => t.id === data.shift?.position)?.role) || "none"} />}
        <StaffWorkStatus />
        {me && !isStaffMobile(me.phone || '') && <button type="button" className="personal-shortcut" onClick={() => navigate('/staff/me')} data-testid="register-my-phone"><span className="text-sm font-medium">알림 받을 휴대전화번호 등록하기 →</span><p className="mt-1 text-xs" style={{ color: 'var(--s-muted)' }}>근무·업무 기록 안내를 받을 본인 번호를 확인해 주세요.</p></button>}

        {/* 새 인수인계 — 출퇴근 아래에서 펼쳐 읽고 확인한다 */}
        {newHandovers.length > 0 && (
          <details className="personal-disclosure group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden" data-testid="toggle-home-handovers">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">새 인수인계 {newHandovers.length}건</span>
                {newHandovers.some((h) => h.important === 1) && (
                  <span className="flex items-center gap-1 text-[12px] font-medium" style={{ color: "var(--knit-alert, #b04626)" }}>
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
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--knit-alert, #b04626)" }} strokeWidth={1.8} />
                  )}
                  <span className="text-[12.5px] font-semibold">{h.staffName}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed">{h.body}</p>
                <button
                  className="s-pill mt-2 flex items-center gap-1"
                  disabled={reading !== null} aria-busy={reading === h.id}
                  onClick={() => readHandover(h.id)}
                  data-testid={`home-read-handover-${h.id}`}
                >
                  <Check className="h-3 w-3" strokeWidth={2.6} />
                  확인
                </button>
              </div>
            ))}
            <button
              className="personal-text-button mt-1"
              onClick={() => navigate("/staff/handover")}
            >
              인수인계 전체 보기 ›
            </button>
          </details>
        )}

        {/* 오늘 인수인계 · 준비 작업 */}
        {data && <SectionLinks links={[
          ["staff-week", "이번 주"], ["staff-stock-shortcuts", "매장 원두"],
          ["staff-news", "공지"],
          ...(data.leaveEnabled ? [["staff-leave", "연차"]] as const : []),
        ]}/>}
        <h2 className="s-sect">오늘 할 일</h2>
        <div className="personal-lines">
          <button
            onClick={() => navigate("/staff/handover", { state: { staffTask: data?.handoverUnread ? "unread" : "all" } })}
            className="s-li w-full text-left"
            data-testid="link-handover"
          >
            <span className="s-a">인수인계</span>
            <span className="flex items-center gap-1.5">
              {(data?.handoverUnread ?? 0) > 0 ? (
                <span className="personal-state">미확인 {data?.handoverUnread}</span>
              ) : (
                <span className="s-b">{(data?.handoverCount ?? 0) > 0 ? `${data?.handoverCount}건 확인함` : "없음"}</span>
              )}
              <ChevronRight className="h-4 w-4" style={{ color: "var(--s-faint)" }} />
            </span>
          </button>
          <button onClick={() => navigate("/staff/dessert", { state: { staffTask: data?.prepTodo ? "left" : "prep" } })} className="s-li w-full text-left" data-testid="link-prep">
            <span className="s-a">준비 작업</span>
            <span className="flex items-center gap-1.5">
              {(data?.prepTodo ?? 0) > 0 ? (
                <span className="personal-state">{data?.prepTodo}개 남음</span>
              ) : (
                <span className="s-b">{(data?.prepTotal ?? 0) > 0 ? "모두 완료" : "없음"}</span>
              )}
              <ChevronRight className="h-4 w-4" style={{ color: "var(--s-faint)" }} />
            </span>
          </button>
          {!!data?.unreadAnnouncements && (
            <button type="button" className="s-li w-full text-left" data-testid="link-unread-notices"
              onClick={() => navigate("/staff/notices", { state: { staffTask: "unread" } })}>
              <span className="s-a">공지사항</span>
              <span className="personal-state flex items-center gap-1.5">읽지 않음 {data.unreadAnnouncements}<ChevronRight size={16} aria-hidden /></span>
            </button>
          )}
        </div>

        {/* 이번 주 */}
        {data && (
          <>
            <button type="button" className="s-li w-full text-left" onClick={() => openDay(data.tomorrow)} data-testid="link-tomorrow">
              <span className="s-a shrink-0">내일 근무 <small> {Number(data.tomorrow.slice(5, 7))}/{Number(data.tomorrow.slice(8))}</small></span>
              <span className="flex items-center text-right gap-1.5 text-[13px] [overflow-wrap:anywhere]">
                {data.tomorrowShift ? [slotLabel(data.tomorrowShift.position), data.tomorrowShift.startTime + "–" + data.tomorrowShift.endTime].join(" · ") : "배정 없음"}
                <ChevronRight size={16} className="shrink-0" aria-hidden />
              </span>
            </button>
            <div className="s-sect flex items-baseline justify-between">
              <span id="staff-week" className="shift-target" tabIndex={-1}>이번 주</span>
              <span className="text-[11px] font-normal" style={{ color: "var(--s-muted)" }}>
                근무 {new Set(data.weekShifts.map((s) => s.workDate)).size}일
              </span>
            </div>
            <StaffWeekTeam
              from={data.weekFrom}
              today={data.today}
              staffId={data.staff.id}
              myShifts={data.weekShifts}
              shiftLabel={slotLabel}
              onOpenSchedule={openDay}
            />
          </>
        )}

        <section aria-labelledby="staff-stock-shortcuts">
          <h2 className="s-sect shift-target" id="staff-stock-shortcuts" tabIndex={-1}>매장 원두</h2>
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
          <span id="staff-news" className="shift-target" tabIndex={-1}>공지사항</span>
          {(data?.unreadAnnouncements ?? 0) > 0 && (
            <span className="text-[11px] font-normal" style={{ color: "var(--s-accent)" }}>
              읽지 않음 {data?.unreadAnnouncements}
            </span>
          )}
        </div>
        <button
          onClick={() => navigate("/staff/notices")}
          className="personal-shortcut"
          data-testid="link-latest-announcement"
        >
          {data?.latestAnnouncement ? (
            <div className="s-li">
              <span className="s-a">{data.latestAnnouncement.title}</span>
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
            <div className="s-sect shift-target" id="staff-leave" tabIndex={-1}>연차</div>
            <button
              onClick={() => navigate("/staff/leave")}
              className="personal-shortcut"
              data-testid="link-leave"
            >
              <div className="s-li">
                <span className="s-a">잔여</span>
                <span className="s-b">
                  <b>{data.leaveRemaining}일</b>
                  {data.leavePending > 0 ? ` · 대기 ${data.leavePending}일` : ""}
                </span>
              </div>
            </button>
          </>
        )}
      </div>
    </StaffLayout>
  );
}
