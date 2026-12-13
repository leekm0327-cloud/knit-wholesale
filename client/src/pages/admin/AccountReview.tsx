import { useState } from "react";
import { won } from "@/lib/format";
import { ReviewSelect, ReviewTools, orderRows } from "./FinanceReview";
import { matchesSearch } from "@/lib/record-search";
import "./account-review.css";

export function BalanceSplit({ rows, supplier = false }: {
  rows: readonly { balance: number }[]; supplier?: boolean;
}) {
  const due = rows.reduce((sum,r) => sum + Math.max(0,r.balance),0);
  const advance = rows.reduce((sum,r) => sum + Math.max(0,-r.balance),0);
  return <div className="account-split no-print" role="status">
    <span>목록 합계 · {rows.length}곳</span>
    <span>{supplier ? "미지급" : "미수금"} <b>{won(due)}</b></span>
    <span>{supplier ? "선지급" : "선입금"} <b>{won(advance)}</b></span>
  </div>;
}

export function paidDate(date: string | null) {
  return date ? date.replaceAll("-", ".") : "없음";
}

export function recentFirst(a: number | null, b: number | null) {
  return (b ?? -Infinity) - (a ?? -Infinity) || 0;
}

export function monthOptions(dates: string[]) {
  const keys = Array.from(new Set(dates.map(day=>day?.slice(0,7)).filter(key=>/^\d{4}-\d\d$/.test(key))));
  return [["","전체 월"] as const,...keys.sort().reverse().map(key=>[key,key.replace("-",".")] as const)];
}

type Trade = { id: number; supplierId: number; locked?: boolean | number };
export function useTradeList<T extends Trade>({ data, title, supplierName, date, amount, fields, types, typeOf, purchases }: {
  data: readonly T[] | undefined;
  title: string;
  supplierName: (id:number)=>string;
  date: (r:T)=>string;
  amount: (r:T)=>number;
  fields: (r:T)=>unknown[];
  types: readonly (readonly [string,string])[];
  typeOf: (r:T)=>string;
  purchases?:boolean;
}) {
  const [term,setTerm] = useState("");
  const [supplier,setSupplier] = useState("");
  const [month,setMonth] = useState("");
  const [type,setType] = useState("");
  const [order,setOrder] = useState("default");
  const [lock,setLock] = useState("");
  const active = !!term || !!supplier || !!month || !!type || !!lock || order!=="default";
  const reset = () => {
    setTerm(""); setSupplier(""); setMonth(""); setType(""); setOrder("default"); setLock("");
  };
  const list = data ?? [];
  const ids = Array.from(new Set(list.map(r=>r.supplierId)));
  if (supplier && !ids.includes(Number(supplier))) ids.push(Number(supplier));
  const choices = ids.map(id=>[String(id),supplierName(id)] as const).sort((a,b)=>a[1].localeCompare(b[1],"ko"));
  const months = monthOptions([...list.map(date),month]);
  const filtered = list.filter(row=>
    (!supplier || String(row.supplierId)===supplier) &&
    (!month || date(row)?.startsWith(month)) && (!type || typeOf(row)===type) &&
    (!lock || Boolean(row.locked)===(lock==="locked")) &&
    (!term.trim() || matchesSearch(term,[supplierName(row.supplierId),date(row),won(amount(row)),...fields(row)])));
  // Keep the same day and id order used by the purchase register.
  if (purchases) filtered.sort((a,b)=>(date(b)||"").localeCompare(date(a)||"") || b.id-a.id);
  const results = orderRows(filtered,order,date,amount);
  const controls = <ReviewTools active={active} reset={reset}
    info={data ? <>{results.length}건 · 목록 합계{purchases ? " (부가세 포함)" : ""} <strong>{won(results.reduce((sum,r)=>sum+amount(r),0))}</strong></> : undefined}>
    <input type="search" id={purchases ? "purchase-lookup" : "payment-lookup"} aria-label={title+" 목록 검색"}
      placeholder={purchases ? "발주번호·공급처·거래처·품목·금액" : "공급처·지급일·수단·메모·금액"}
      value={term} onChange={e=>setTerm(e.target.value)}/>
    <ReviewSelect label={title+" 공급처 필터"} value={supplier} change={setSupplier} options={[["","전체 공급처"],...choices]}/>
    <ReviewSelect label={title+" 월"} value={month} change={setMonth} options={months}/>
    <ReviewSelect label={title+" 구분"} value={type} change={setType} options={types}/>
    {purchases && <ReviewSelect label="발주 확정 상태" value={lock} change={setLock}
      options={[["","전체 상태"],["locked","출고·정산 확정"],["open","미확정"]]}/>}
    <ReviewSelect label={title+" 목록 정렬"} value={order} change={setOrder}/>
  </ReviewTools>;
  return { controls, results, active };
}
