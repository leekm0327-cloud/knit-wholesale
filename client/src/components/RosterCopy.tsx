import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { monthWeeks } from "@shared/roster-month";
import type { PublicStaff, Shift } from "@shared/schema";

const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const range = (week: string[]) => `${short(week[0])} – ${short(week[6])}`;

/** 한 주를 골라 한 달 전체나 다른 한 주에 복사한다. */
export function RosterCopy({ year, month, close, done }: {
  year: number; month: number; close: () => void; done: () => void;
}) {
  const before = monthWeeks(year, month - 1);
  const target = monthWeeks(year, month);
  const weeks = [...before, ...target].filter((w, i, all) => all.findIndex(x => x[0] === w[0]) === i);
  const { data, isError } = useQuery<{ shifts: Shift[]; staff: PublicStaff[] }>({
    queryKey: [`/api/admin/staff/shifts?from=${weeks[0][0]}&to=${weeks[weeks.length - 1][6]}`],
    staleTime: 0,
  });
  const filled = (week: string[]) => (data?.shifts ?? []).filter(s => week.includes(s.workDate)).length;
  const sources = weeks.filter(w => filled(w) > 0);
  // 공휴일이 낀 주보다 가장 많이 채운 주를 기준으로 삼는다. 같으면 더 나중 주.
  const best = [...sources].sort((a, b) => filled(b) - filled(a) || b[0].localeCompare(a[0]))[0]?.[0] ?? "";
  const [picked, setPicked] = useState("");
  const [to, setTo] = useState("month");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const from = picked || best;
  const mondays = (to === "month" ? target.map(w => w[0]) : [to]).filter(monday => monday !== from);

  async function copy() {
    if (to !== "month" && overwrite && !confirm("이 주의 근무표를 모두 지우고 복사한 주로 덮어씁니다. 진행할까요?")) return;
    setBusy(true);
    setMessage("");
    let copied = 0, kept = 0;
    const leave = new Set<number>();
    try {
      for (const toMonday of mondays) {
        const res = await apiRequest("POST", "/api/admin/staff/shifts/copy-week", {
          fromMonday: from, toMonday, mode: to !== "month" && overwrite ? "overwrite" : "fill",
        });
        const r = await res.json();
        copied += r.copied;
        kept += r.skippedFilled;
        for (const x of r.skippedLeave ?? []) leave.add(x.staffId);
      }
      const names = Array.from(leave, id => data?.staff.find(s => s.id === id)?.name ?? "직원").join(", ");
      setMessage([`${copied}칸을 채웠습니다.`, kept && `이미 차 있던 ${kept}칸은 그대로 두었습니다.`,
        names && `연차인 날의 ${names} 근무는 넣지 않았습니다.`].filter(Boolean).join(" "));
    } catch (e) {
      setMessage(`${copied ? copied + "칸을 채운 뒤 멈췄습니다. " : ""}${errMsg(e)}`);
    } finally {
      setBusy(false);
      done();
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent className="week-dialog month-copy">
        <DialogTitle>{month + 1}월 근무 짜기</DialogTitle>
        <DialogDescription>기준이 되는 한 주를 골라 같은 요일에 복사합니다.</DialogDescription>
        {isError ? <p role="alert">근무표를 불러오지 못했습니다. 닫고 다시 열어 주세요.</p>
          : data && !sources.length ? <p>복사할 근무가 없습니다. 달력에서 한 주를 먼저 채워 주세요.</p> : <>
          <label>기준 주
            <select value={from} disabled={busy} onChange={e => { setPicked(e.target.value); setMessage(""); }}>
              {sources.map(w => <option key={w[0]} value={w[0]}>{range(w)} · {filled(w)}칸</option>)}
            </select>
          </label>
          <label>채울 곳
            <select value={to} disabled={busy} onChange={e => { setTo(e.target.value); setMessage(""); }}>
              <option value="month">{month + 1}월 전체 · 빈 칸만</option>
              {weeks.map(w => <option key={w[0]} value={w[0]} disabled={w[0] === from}>{range(w)} 한 주</option>)}
            </select>
          </label>
          {to !== "month" && <label className="month-check">
            <input type="checkbox" checked={overwrite} onChange={e => setOverwrite(e.target.checked)} />
            이미 있는 근무를 지우고 덮어쓰기
          </label>}
          {message && <p role="status">{message}</p>}
          <button type="button" className="month-primary" disabled={busy || !from || !mondays.length} onClick={() => void copy()}>
            {busy ? "채우는 중" : "근무 채우기"}
          </button>
        </>}
      </DialogContent>
    </Dialog>
  );
}
