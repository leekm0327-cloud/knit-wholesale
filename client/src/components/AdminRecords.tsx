import { useState } from "react";
import { jumpToSection } from "./AdminDeskTools";
import { matchesSearch } from "./AdminListTools";
import "./admin-records.css";

type Day = [date: string, count: number];

export function DayIndex({ prefix, days, label = "주문일" }: {
  prefix: string; days: Day[]; label?: string;
}) {
  const valid = days.filter(([date, count]) => date && count);
  if (valid.length < 2) return null;
  return <nav className="record-index no-print" aria-label={label + "별 이동"}>
    <label>
      <select value="" aria-label={label + " 선택"} onChange={e => jumpToSection(prefix + e.target.value)}>
        <option value="" disabled>{label}로 이동 · {valid.length}일</option>
        {valid.map(([day, n]) => (
          <option key={day} value={day}>{day.replaceAll("-", ".")}　{n}건</option>
        ))}
      </select>
    </label>
    <button type="button" onClick={() => jumpToSection(prefix + valid[0][0])}>최신 날짜</button>
    <button type="button" onClick={() => jumpToSection(prefix + valid[valid.length - 1][0])}>최초 날짜</button>
  </nav>;
}

export function BackToSearch({ target, visible, title = "검색으로 돌아가기" }: {
  target: string; visible: boolean; title?: string;
}) {
  return visible ? <div className="record-return no-print">
    <button type="button" onClick={() => jumpToSection(target)}>↑ {title}</button>
  </div> : null;
}

export function useLedgerRows<T extends { kind: string; debit: number; credit: number; balance: number }>(
  data: readonly T[], primary: string, names: [string, string], fields: (row: T) => unknown[],
) {
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState("all");
  const matched = data.filter(r => matchesSearch(term, [
    ...fields(r), r.debit ? `${r.debit}원` : "", r.credit ? `${r.credit}원` : "", `${r.balance}원`,
  ]));
  const entries = kind === "all" ? matched : matched.filter(r => r.kind === kind);
  const active = !!term.trim() || kind !== "all";
  const tabs = [["all", "전체"], [primary, names[0]], ["payment", names[1]]];
  const controls = <div className="record-ledger no-print">
    <div className="record-choices" role="group" aria-label="거래 구분">
      {tabs.map(([key, title]) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>
        {title} {key === "all" ? matched.length : matched.filter(r => r.kind === key).length}
      </button>)}
    </div>
    <div className="record-index">
      <input type="search" id="ledger-search" aria-label="거래 원장 검색" placeholder={`날짜·${names[0]}번호·금액·메모 검색`}
        value={term} onChange={e => setTerm(e.target.value)} />
      {(term || active) && <button type="button" onClick={() => { setTerm(""); setKind("all"); }}>조건 초기화</button>}
    </div>
    {active && <p role="status">{entries.length}건 표시 · 잔액은 각 거래 당시 기준입니다.</p>}
  </div>;
  return { entries, controls, active };
}
