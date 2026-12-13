import { useState } from "react";
import { matchesSearch, ResetFilters } from "./AdminListTools";

export function jumpToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  // A shortcut may point inside a collapsed editor.
  for (let node: HTMLElement | null = target; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true;
  }
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

export function SectionLinks({ label, items }: { label: string; items: [string, string][] }) {
  return <nav className="desk-jumps no-print" aria-label={label}>
    {items.map(([id, title]) => (
      <button key={id} type="button" aria-controls={id} onClick={() => jumpToSection(id)}>{title}</button>
    ))}
  </nav>;
}

type FindProps = {
  label: string;
  placeholder: string;
  value: string;
  change: (text: string) => void;
  count: number;
  reset?: () => void;
  active?: boolean;
};

export function FindRows({ label, placeholder, value, change, count, reset, active }: FindProps) {
  return (
    <div className="desk-find no-print">
      <input type="search" aria-label={label} placeholder={placeholder} value={value}
        onChange={e => change(e.target.value)} />
      <span role="status">{count.toLocaleString("ko-KR") + (value.trim() || active ? "건 일치" : "건")}</span>
      <ResetFilters active={!!value || !!active} reset={reset ?? (() => change(""))} />
    </div>
  );
}

// Jump without filtering. Reconciliation and bulk actions keep their original scope.
export function LocateRow({ label, placeholder, items }: {
  label: string;
  placeholder: string;
  items: { id: string; text: string }[];
}) {
  const [term,setTerm] = useState("");
  const [current, setCurrent] = useState("");
  if (items.length < 2) return null;
  const found = term.trim() ? items.filter(item =>
    matchesSearch(term.replace(/,/g,""), [item.text.replace(/,/g,"")])) : [];
  const index = found.findIndex(item => item.id === current);
  function go(id: string) {
    setCurrent(id);
    jumpToSection(id);
  }
  function move(direction: number) {
    if (!found.length) return;
    const start = direction < 0 ? found.length - 1 : 0;
    go(found[index < 0 ? start : (index + direction + found.length) % found.length].id);
  }
  function update(text: string) { setTerm(text); setCurrent(""); }
  return <div className="desk-find no-print" role="search" aria-label={label}>
    <input type="search" aria-label={label} placeholder={placeholder} value={term}
      onChange={e => update(e.target.value)}
      onKeyDown={e => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          move(e.shiftKey ? -1 : 1);
        }
      }}/>
    {!!term.trim() && <>
      <span role="status">{index >= 0 ? `${index + 1} / ${found.length}건` : `${found.length}건 일치`}</span>
      {found.length > 1 && <button type="button" className="desk-inline" onClick={()=>move(-1)}>이전</button>}
      {found.length > 0 && <button type="button" className="desk-inline" onClick={()=>move(1)}>{found.length === 1 ? "이동" : "다음"}</button>}
      <button type="button" className="desk-inline" onClick={()=>update("")}>검색 지우기</button>
      {found.length > 0 && <select aria-label="일치하는 항목으로 이동" value="" onChange={e=>go(e.target.value)}>
        <option value="" disabled>목록에서 위치 찾기</option>
        {found.map(item=><option key={item.id} value={item.id}>{item.text}</option>)}
      </select>}
      <small>위치만 이동합니다. 선택한 항목과 전체 목록은 유지됩니다.</small>
    </>}
  </div>;
}
