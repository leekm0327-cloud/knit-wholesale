import { fmtDate, won } from "@/lib/format";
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

export function useLedgerRows<T extends { kind: string; date: number; debit: number; credit: number; balance: number }>(
  data: readonly T[], primary: string, names: [string, string], fields: (row: T) => unknown[],
) {
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState("all");
  const [month,setMonth] = useState("");
  const [order,setOrder] = useState("");
  const [scope,setScope] = useState("");
  const keyOf = (row:T) => fmtDate(row.date).slice(0,7);
  const months = Array.from(new Set(data.map(keyOf).concat(month).filter(Boolean))).sort().reverse();
  // In a money-only search, 5,000 must not also match 55,000.
  const money = term.normalize("NFKC").trim().replace(/−/g, "-").replace(/\s+/g, "").replace(/^₩|원$/g, "");
  const value = /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(money) ? Number(money.replaceAll(",", "")) : NaN;
  const matched = data.filter(r => {
    if (month && keyOf(r)!==month) return false;
    if (!term.trim()) return true;
    if (scope === "balance") return r.balance === value;
    if (scope === "amount") {
      const signed = r.debit - r.credit;
      return value === (/^[+-]/.test(money) ? signed : Math.abs(signed));
    }
    const amounts = [r.debit ? won(r.debit) : "", r.credit ? won(r.credit) : ""];
    return matchesSearch(term,[...fields(r),...amounts,won(r.balance)]);
  });
  const entries = kind === "all" ? matched : matched.filter(r => r.kind === kind);
  if (order==="new") entries.sort((a,b)=>b.date-a.date);
  if (order==="old") entries.sort((a,b)=>a.date-b.date);
  if (order==="high") entries.sort((a,b)=>Math.abs(b.debit-b.credit)-Math.abs(a.debit-a.credit));
  const active = !!term || kind !== "all" || !!order || !!month || !!scope;
  function reset() { setTerm(""); setKind("all"); setMonth(""); setOrder(""); setScope(""); }
  const tabs = [["all", "전체"], [primary, names[0]], ["payment", names[1]]];
  const controls = <div className="record-ledger no-print">
    <div className="record-choices" role="group" aria-label="거래 구분">
      {tabs.map(([key, title]) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>
        {title} {key === "all" ? matched.length : matched.filter(r => r.kind === key).length}
      </button>)}
    </div>
    <div className="record-index ledger-filters">
      <input type="search" id="ledger-search" aria-label="거래 원장 검색"
        placeholder={scope==="balance" ? "거래 당시 잔액과 일치하는 금액" : scope==="amount" ? "거래금액 정확히 입력" : `날짜·${names[0]}번호·금액·메모 검색`}
        value={term} onChange={e => setTerm(e.target.value)} />
      <select aria-label="원장 검색 범위" value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="">전체 항목</option><option value="amount">거래금액만</option><option value="balance">잔액만</option>
      </select>
      <select aria-label="원장 거래 월" value={month} onChange={e=>setMonth(e.target.value)}>
        <option value="">전체 월</option>
        {months.map(key=><option key={key} value={key}>{key}</option>)}
      </select>
      <select aria-label="원장 정렬" value={order} onChange={e=>setOrder(e.target.value)}>
        <option value="">기본 순서</option><option value="new">최신순</option>
        <option value="old">오래된순</option><option value="high">고액순</option>
      </select>

    </div>
    {active && <div role="status" className="ledger-totals">
      <span>{entries.length}건 표시</span>
      <span>{primary==="order" ? "청구" : "발주"} <b>{won(entries.reduce((sum,r)=>sum+r.debit,0))}</b></span>
      <span>{names[1]} <b>{won(entries.reduce((sum,r)=>sum+r.credit,0))}</b></span>
      <div><p>잔액은 거래 당시 기준입니다.</p>
        <button type="button" onClick={reset}>조건 초기화</button>
      </div>
    </div>}
  </div>;
  return { entries, controls, active };
}
