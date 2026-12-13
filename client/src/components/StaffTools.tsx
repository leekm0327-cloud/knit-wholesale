import { useRef } from "react";
import { Search, X } from "lucide-react";
import "./staff-tools.css";

export { matchesSearch } from "@/lib/record-search";

type Choice = readonly [id: string, label: string, count?: number];

export function Choices({ label, choices, value, change }: {
  label: string; choices: readonly Choice[]; value: string; change: (next: string) => void;
}) {
  return <div className="shift-choices" role="group" aria-label={label}>
    {choices.map(([id, title, count]) =>
      <button key={id} type="button" aria-pressed={value === id} onClick={() => change(id)}>
        {title}{count != null && <span>{count}</span>}
      </button>)}
  </div>;
}

export function FindRow({ label, value, change, count }: {
  label: string; value: string; change: (text: string) => void; count: number;
}) {
  const field = useRef<HTMLInputElement>(null);
  return <div className="shift-find">
    <Search size={16} aria-hidden />
    <input ref={field} type="search" aria-label={label} placeholder={label} value={value}
      onChange={e => change(e.target.value)} autoComplete="off"
      onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }}/>
    <span role="status">{value.trim() && `${count}건`}</span>
    {value && <button type="button" aria-label="검색어 지우기" onClick={() => { change(""); field.current?.focus(); }}>
      <X size={17} aria-hidden />
    </button>}
  </div>;
}

export function SectionLinks({ links }: { links: readonly (readonly [string, string])[] }) {
  function go(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "start" });
  }
  return <nav className="shift-sections" aria-label="화면 내 이동">
    {links.map(([id, label]) => <button type="button" key={id} onClick={() => go(id)}>{label}</button>)}
  </nav>;
}
