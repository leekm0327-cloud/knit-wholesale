import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { kstDay } from "@shared/staff-alerts";
import type { ShiftType } from "@shared/shift-types";
import type { EspressoLog, StaffHome } from "@shared/schema";
import type { BeanStock, SupplyRecord } from "@shared/supply-workflow";
import { apiRequest } from "@/lib/queryClient";
import { arrival, belowMinimum, shiftStage } from "@/lib/storeActivity";
import { discardRecorded, missingDiscard, needsCount } from "@/lib/dailyRecords";
import "./staff-brief.css";

type Daily = { date: string; rows: { producedByName: string; discardedByName: string; qty: number; discardQty: number }[] };
type Task = { label: string; note: string; href: string; target: string; urgent?: boolean };
type Role = ShiftType["role"];
const refresh = { staleTime: 30000, refetchOnWindowFocus: true, refetchInterval: 90000 } as const;

export default function ShiftBrief({ day, role }: { day: StaffHome; role: Role }) {
  const [, go] = useLocation();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const date = day.today;
  const month = date.slice(0, 7);
  const current = date === kstDay(now);
  const stage = shiftStage(date, day.shift?.endTime, now);
  const closing = stage !== "근무 중";
  const beans = useQuery<BeanStock[]>({ queryKey: ["/api/staff/bean-stock"], enabled: current, ...refresh });
  const supply = useQuery<SupplyRecord[]>({
    queryKey: ["supply-board", month], enabled: current, ...refresh,
    queryFn: async () => (await apiRequest("GET", "/api/staff/supply-board?month=" + month)).json(),
  });
  const shots = useQuery<EspressoLog[]>({
    queryKey: ["/api/staff/espresso-logs"], enabled: current && role === "recipe", ...refresh,
  });
  const bakery = role === "production" || role === "waste";
  const cakes = useQuery<Daily>({
    queryKey: ["/api/staff/dessert-logs/day?date=" + date], enabled: current && bakery, ...refresh,
  });
  if (!current) return <p className="personal-note" role="status">오늘 근무 정보를 다시 확인하고 있습니다.</p>;
  const waiting = beans.isPending || supply.isPending || (role === "recipe" && shots.isPending) || (bakery && cakes.isPending);
  const tasks: Task[] = [];
  const push = (label:string, note:string, href:string, target:string, urgent=false) =>
    tasks.push({label, note, href:"/staff/" + href, target, urgent});
  const important = day.handoverNew.filter(r => r.important === 1).length;
  if (day.handoverUnread) push("인수인계 읽기", (important ? "중요 " + important + "건 포함 · " : "") + "미확인 " + day.handoverUnread + "건", "handover", "unread", !!important);
  const board = supply.isError ? [] : supply.data ?? [];
  const overdue = board.filter(r => arrival(r, date) === "late");
  const due = board.filter(r => arrival(r, date) === "today");
  const needed = board.filter(r => r.status === "needed");
  const stock = beans.isError ? [] : (beans.data ?? []).filter(r => r.tracked);
  const low = stock.filter(belowMinimum);
  const missing = stock.filter(r => needsCount(r,date));
  const linked = low.filter(r => board.some(s => s.productId === r.productId && ["needed","ordered","partial"].includes(s.status)));
  const pending = cakes.data?.date === date ? cakes.data.rows.filter(missingDiscard).length : 0;
  const recorded = role === "recipe"
    ? !shots.isError && shots.data?.some(r => r.logDate === date)
    : !cakes.isError && cakes.data?.date === date && cakes.data.rows.some(r =>
      role === "production" ? !!r.producedByName || r.qty > 0 : !pending && discardRecorded(r));
  const roleName = role === "recipe" ? "추출" : role === "production" ? "생산" : "폐기";
  const roleUnavailable = (bakery && (cakes.isError || (!!cakes.data && cakes.data.date !== date))) || (role === "recipe" && shots.isError);
  if (role !== "none" && !recorded && !roleUnavailable && !(bakery ? cakes : shots).isPending && (role !== "waste" || closing || !day.shift?.endTime)) {
    const note = role === "waste" && pending ? "미확인 " + pending + "종" : "오늘 기록 없음";
    push(roleName + " 기록하기", note, role === "recipe" ? "espresso" : "dessert", role);
  }
  if (overdue.length) push("입고 확인", "예정일 지남 " + overdue.length + "건", "supply", "late", true);
  if (low.length) push("원두 재고 확인", "기준 미만 " + low.length + "종" + (linked.length ? " · 발주 목록에 " + linked.length + "종" : ""), "supply/stock", "low", true);
  if (needed.length) push("발주 필요 목록", needed.length + "건", "supply", "needed");
  if (due.length) push("오늘 입고 예정", due.length + "건", "supply", "today");
  if (missing.length) push("원두 실측", "오늘 미입력 " + missing.length + "종", "supply/stock", "missing");
  if (day.prepTodo) push("준비 작업", day.prepTodo + "개 남음", "dessert", "left");
  if (day.unreadAnnouncements) push("공지 읽기", "미확인 " + day.unreadAnnouncements + "건", "notices", "unread");

  const failures = [beans.isError && "원두 재고", supply.isError && "발주", roleUnavailable && roleName].filter(Boolean);
  const pinned = tasks.filter((t,i) => i === 0 || t.target === "waste" || t.target === "missing");
  const remaining = tasks.filter(t => !pinned.includes(t));
  const action = (t: Task) => <button type="button" key={t.target} data-task={t.target}
    onClick={() => go(t.href, { state: { staffTask: t.target } })}>
    <span>{t.label}</span><small data-alert={!!t.urgent}>{t.note}</small><span aria-hidden>→</span>
  </button>;
  return <section className="shift-brief" aria-label="이번 근무 확인">
    <header><h2>{closing ? stage : "이번 근무"}</h2>
      {role !== "none" && <small>{roleName} 담당{recorded ? " · 오늘 기록 있음" : role === "waste" && !closing ? (pending ? " · 미확인 " + pending + "종 · 마감 시 기록" : " · 마감 시 기록") : ""}</small>}
    </header>
    {pinned.length ? pinned.map(action) : <p role="status">{waiting ? "근무 항목 확인 중…" : failures.length ? "조회하지 못한 항목이 있습니다." : "지금 확인할 항목이 없습니다."}</p>}
    {remaining.length > 0 && <details><summary>나머지 {remaining.length}개 항목</summary>{remaining.map(action)}</details>}
    {failures.length > 0 && <button type="button" className="shift-retry" onClick={() => {
      if (beans.isError) void beans.refetch();
      if (supply.isError) void supply.refetch();
      if (roleUnavailable) void (bakery ? cakes : shots).refetch();
    }}>{failures.join(" · ")} 다시 조회</button>}
    {closing && action({label:"인수인계 쓰기",note:"다음 근무자에게",href:"/staff/handover",target:"write"})}
  </section>;
}
