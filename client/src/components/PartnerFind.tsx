import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import "./partner-find.css";

function normalize(value: unknown) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s.,()–-]/g, "");
}

// Match each word against fields already available on the current page.
export function partnerSearch(value: string) {
  const words = value.trim().split(/\s+/).filter(Boolean).map(normalize);
  return (fields: readonly unknown[]) => {
    if (!words.length) return true;
    if (words.every(word => !word)) return false;
    const values = fields.map(normalize);
    return words.every(word => values.some(field => field.includes(word)));
  };
}

export function goToPartnerItem(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  el.focus({preventScroll:true});
  el.scrollIntoView({block:"start", inline:"nearest"});
}

export function PartnerLinks({label, links}: {label: string; links: [string,string][]}) {
  return <nav aria-label={label} className="partner-shortcuts no-print">
    {links.map(([id, title]) =>
      <button key={id} type="button" aria-controls={id} onClick={() => goToPartnerItem(id)}>{title}</button>
    )}
  </nav>;
}

export function PartnerFind({label, placeholder, rows, hint, compact = false}: {
  label: string;
  placeholder: string;
  rows: {id: string; fields: unknown[]}[];
  hint?: string;
  compact?: boolean;
}) {
  const [query,setQuery] = useState("");
  const [current,setCurrent] = useState("");
  const active = !!query.trim();
  const matches = partnerSearch(query);
  const hits = active ? rows.filter(row => matches(row.fields)) : [];
  const index = hits.findIndex(row => row.id === current);
  const selected = index < 0 ? "" : current;
  useEffect(() => {
    if (!selected) return;
    const row = document.getElementById(selected);
    row?.setAttribute("data-located", "true");
    return () => row?.removeAttribute("data-located");
  }, [selected]);

  function change(next: string) {
    setQuery(next);
    setCurrent("");
  }
  function move(direction: number) {
    if (!hits.length) return;
    const next = index === -1 ? (direction === 1 ? 0 : hits.length - 1) : (index + direction + hits.length) % hits.length;
    const id = hits[next].id;
    setCurrent(id);
    const target = document.getElementById(id);
    if (target) {
      const list = compact && target.closest('[role="log"]');
      if (list) {
        list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top
          - Math.max(0, (list.clientHeight - target.clientHeight) / 2);
      } else {
        target.scrollIntoView({block:"center",inline:"nearest"});
      }
      if (!compact) target.focus({preventScroll:true});
    }
  }
  if (rows.length < 2) return null;
  return <div className="partner-locate no-print" role="search" aria-label={label}>
    <label>
      <Search size={16} aria-hidden="true"/>
      <input type="search" aria-label={label} placeholder={placeholder} value={query}
        onChange={e=>change(e.target.value)} onKeyDown={e=>{
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            move(e.shiftKey ? -1 : 1);
          }
        }}/>
    </label>
    {active && <>
      <span role="status">{index>=0 ? `${index+1} / ${hits.length}건` : `${hits.length}건 일치`}</span>
      {hits.length>1 && <button type="button" onClick={()=>move(-1)}>이전</button>}
      {hits.length>0 && <button type="button" onClick={()=>move(1)}>{hits.length===1?"이동":"다음"}</button>}
      <button type="button" onClick={()=>change("")}>지우기</button>
      {hint && <small>{hint}</small>}
    </>}
  </div>;
}

export function PartnerFilter({label, placeholder, count, query, onQuery}: {
  label: string;
  placeholder: string;
  count: number;
  query: string;
  onQuery: (value: string) => void;
}) {
  return <div className="partner-locate no-print" role="search" aria-label={label}>
    <label>
      <Search size={16} aria-hidden="true" />
      <input aria-label={label} type="search" placeholder={placeholder} value={query}
        onChange={e => onQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
    </label>
    {query.trim() && <>
      <span role="status">{count ? `검색 결과 ${count}건` : "검색 결과가 없습니다."}</span>
      <button type="button" onClick={() => onQuery("")}>지우기</button>
    </>}
  </div>;
}

export function CopyOrderNumber({value}: {value: string}) {
  const [result, setResult] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("복사 완료");
    } catch {
      setResult("주문번호를 직접 선택해 복사해 주세요.");
    }
  }
  return <div className="partner-shortcuts no-print">
    <button type="button" onClick={copy}>주문번호 복사</button>
    <span role="status">{result}</span>
  </div>;
}
