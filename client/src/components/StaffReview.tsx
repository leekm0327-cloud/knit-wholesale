import "./staff-review.css";

// Home links carry only a filter or calendar day for this history entry.
export function entryScope(scope: "unread" | "left"): string {
  return typeof window !== "undefined" && window.history.state?.staffTask === scope ? scope : "all";
}

export function entryDay(): string | undefined {
  const day = typeof window === "undefined" ? null : window.history.state?.staffDay;
  if (typeof day !== "string" || !/^20\d\d-\d\d-\d\d$/.test(day)) return;
  const date = new Date(day + "T00:00:00Z");
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day) return day;
}

export function focusQuantity(id: string) {
  requestAnimationFrame(() => {
    const field = document.getElementById(id);
    if (!(field instanceof HTMLInputElement)) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
    field.select();
  });
}

export function difference(current: number, before: number, unit: string) {
  const delta = Number((current - before).toFixed(3));
  return delta ? (delta > 0 ? "+" : "−") + Math.abs(delta).toLocaleString("ko-KR") + unit : "동일";
}

export function brewRatio(dose: number, amount: number) {
  const ratio = amount / dose;
  return dose > 0 && amount > 0 && Number.isFinite(ratio) && ratio >= 0.005 ? "1 : " + ratio.toFixed(2) : "";
}

type Recipe = { doseG: number; yieldG: number; timeSec: number };
export function BrewReview({ current, previous }: { current: Recipe; previous?: Recipe }) {
  const ratio = brewRatio(current.doseG, current.yieldG);
  const fields = [["doseG", "도징", " g"], ["yieldG", "추출량", " g"], ["timeSec", "시간", "초"]] as const;
  return <div className="sr-brew" role="status" data-testid="brew-review">
    <div className="sr-line"><span>추출 비율</span><strong>{ratio || "도징과 추출량을 입력하세요"}</strong></div>
    {previous && <div className="sr-deltas">
      {fields.map(([key, label, unit]) => {
        const old = previous[key];
        const value = current[key];
        return <div key={key}>
          <span>직전 {label}</span>
          <span>{old > 0 ? old + unit : "미기록"}</span>
          <b>{old > 0 && value > 0 && Number.isFinite(value) ? difference(value, old, unit) : "—"}</b>
        </div>;
      })}
    </div>}
  </div>;
}
