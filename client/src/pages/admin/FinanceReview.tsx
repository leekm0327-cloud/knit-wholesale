import { useState, type ReactNode } from "react";
import { matchesSearch } from "@/lib/record-search";
import { won } from "@/lib/format";
import "./finance-review.css";

export const dateOrders = [["default","기본 순서"],["latest","최신순"],["oldest","오래된순"],["high","금액 높은순"],["low","금액 낮은순"]] as const;

export function orderRows<T>(rows: T[], order: string, date: (row: T) => string, amount: (row: T) => number) {
  if (order === "default") return rows;
  return [...rows].sort((a,b) => {
    if (order === "high") return amount(b) - amount(a);
    if (order === "low") return amount(a) - amount(b);
    const left = date(a), right = date(b);
    if (!left || !right) return Number(!left) - Number(!right);
    return order === "oldest" ? left.localeCompare(right) : right.localeCompare(left);
  });
}

export function ReviewTools({ children, active, reset, info }: {
  children: ReactNode; active: boolean; reset: () => void; info?: ReactNode;
}) {
  return <div className="finance-review-tools no-print">
    <div>{children}</div>
    {(active || info != null) && <div className="finance-review-result">
      <span role="status">{info}</span>
      {active && <button type="button" onClick={reset}>조건 초기화</button>}
    </div>}
  </div>;
}

export function ReviewSelect({ label, value, change, options = dateOrders, disabled }: {
  label: string; value: string; change: (v: string) => void;
  options?: readonly (readonly [string, string])[]; disabled?: boolean;
}) {
  return <select aria-label={label} value={value} onChange={e => change(e.target.value)} disabled={disabled}>
    {options.map(([key,text]) => <option key={key} value={key}>{text}</option>)}
  </select>;
}

type Item = { key: string | number; title: string; note?: string; amount?: number };

// Keep the original selection and its order independent of the review search.
export function ReviewSelection({ label, items, deselect, disabled }: {
  label: string; items: Item[]; deselect?: (key: Item["key"]) => void; disabled?: boolean;
}) {
  const [term,setTerm] = useState("");
  const visible = items.filter(r => matchesSearch(term, [r.title, r.note, r.amount == null ? "" : won(r.amount)]));
  return <details className="finance-selection no-print" onToggle={e=>{if (!e.currentTarget.open) setTerm("");}}>
    <summary>{label} <span>{items.length}건</span></summary>
    <ReviewTools active={!!term} reset={()=>setTerm("")}
      info={term.trim() ? `검색 결과 ${visible.length}건 · 전체 선택 ${items.length}건 유지` : undefined}>
      <input type="search" aria-label={label+" 검색"} placeholder="선택 목록 안에서 검색" value={term} onChange={e=>setTerm(e.target.value)}/>
    </ReviewTools>
    <ul aria-label={label}>
      {visible.map(item => <li key={item.key}>
        <div><strong>{item.title}</strong>{item.note && <small>{item.note}</small>}</div>
        <div>{item.amount != null && <strong>{won(item.amount)}</strong>}
          {deselect && <button type="button" disabled={disabled} aria-label={item.title+" 선택 해제"}
            onClick={()=>deselect(item.key)}>선택 해제</button>}
        </div>
      </li>)}
    </ul>
    {!visible.length && <p role="status">검색 결과가 없습니다.</p>}
  </details>;
}

export function AmountBreakdown({ items }: { items: {label:string;amount:number;count?:number}[] }) {
  const [term,setTerm] = useState("");
  const [order,setOrder] = useState("default");
  const visible = orderRows(items.filter(r=>matchesSearch(term,[r.label,won(r.amount)])),order,()=>"",r=>r.amount);
  return <>
    <ReviewTools active={!!term || order!=="default"} reset={()=>{setTerm("");setOrder("default")}}
      info={term ? `전체 ${items.length}건 중 ${visible.length}건 표시 · 상단 금액은 전체 기준` : undefined}>
      <input type="search" aria-label="산출 내역 검색" value={term} onChange={e=>setTerm(e.target.value)} placeholder="항목·금액 검색"/>
      <ReviewSelect label="산출 내역 정렬" value={order} change={setOrder}
        options={[dateOrders[0],dateOrders[3],dateOrders[4]]}/>
    </ReviewTools>
    <ul className="finance-sources divide-y text-sm">
      {visible.map((item,i) => <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
        <span className="min-w-0 break-words">{item.label}{item.count !== undefined && <span className="ml-2 text-xs text-muted-foreground">{item.count}건</span>}</span>
        <span className="shrink-0 tabular">{won(item.amount)}</span>
      </li>)}
    </ul>
    {!visible.length && <p role="status">일치하는 항목이 없습니다.</p>}
  </>;
}
