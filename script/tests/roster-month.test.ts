import assert from "node:assert/strict";
import { emptyShifts, monthWeeks, weekDays } from "../../shared/roster-month";

const weeks = monthWeeks(2027, 0);
assert.equal(weeks.length, 5);
assert.equal(weeks[0][0], "2026-12-28");
assert.equal(weeks[4][6], "2027-01-31");
assert.equal(monthWeeks(2027, 1).length, 4, "2027년 2월은 월요일에 시작해 꼭 4주다");

const slots = ["Open", "Close"];
const shifts = weeks.slice(0, 4).flat().filter(d => d !== "2027-01-01").flatMap(workDate => {
  const sunday = new Date(workDate + "T00:00:00Z").getUTCDay() === 0;
  return (sunday ? ["Open"] : slots).map((position, i) => ({ staffId: i + 1, workDate, position }));
});
const without = (...cells: string[]) => shifts.filter(s => !cells.includes(s.workDate + "|" + s.position));
assert.deepEqual(emptyShifts(weeks, slots, shifts, "2027-01-02"), [], "일요일 Close, 쉬는 날, 안 짠 주는 빈 근무가 아니다");
assert.deepEqual(emptyShifts(weeks, slots, without("2027-01-09|Close"), "2027-01-02"), [{ date: "2027-01-09", slot: "Close" }]);
assert.deepEqual(emptyShifts(weeks, slots, without("2027-01-09|Close"), "2027-01-10"), [], "지난 날은 세지 않는다");

const count = weekDays(weeks[1], [...shifts, { staffId: 1, workDate: weeks[1][0], position: "Part" }]);
assert.equal(count.get(1), 7, "하루에 두 조를 맡아도 1일");
assert.equal(count.get(2), 6);
console.log("roster-month ok");
