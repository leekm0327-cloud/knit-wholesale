import { useState } from "react";
import { supplyCatalog, supplyCategories, supplyUnits, type SupplySelection } from "@/lib/supply-catalog";
import "./store-tools.css";

const normalized = (text: string) => text.replace(/\s/g, "").toLowerCase();

export default function StaffSupplyPicker({ value, onChange }: {
  value: SupplySelection[]; onChange: (value: SupplySelection[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("전체");
  const [onlyChosen, setOnlyChosen] = useState(false);
  const selected = new Set(value.map(r => r.id));
  const shown = supplyCatalog.filter(i => (category === "전체" || category === i.category)
    && normalized(i.name + " " + i.aliases).includes(normalized(search)));
  function toggle(id: string) {
    const item = supplyCatalog.find(i => i.id === id)!;
    onChange(selected.has(id) ? value.filter(r => r.id !== id) : [...value, { id, quantity: "1", unit: item.unit }]);
    if (selected.size === 1 && selected.has(id)) setOnlyChosen(false);
  }
  const change = (id: string, patch: Partial<SupplySelection>) =>
    onChange(value.map(r => r.id === id ? { ...r, ...patch } : r));
  const reviewing = onlyChosen;
  return <section className="supply-picker" aria-label="식재료 선택">
    <header>
      <h3>식재료 골라 담기</h3>
      <button type="button" aria-expanded={!reviewing} onClick={() => setOnlyChosen(!reviewing)}>
        {reviewing ? "재료 목록 펼치기" : value.length ? `선택한 재료 ${value.length}개 보기` : "재료 목록 접기"}
      </button>
    </header>
    {!reviewing && <>
      <div className="ingredients-filter">
        <input className="s-input" type="search" aria-label="식재료 검색" placeholder="우유, 버터, 난백…" value={search} onChange={e => setSearch(e.target.value)}/>
        <select className="s-input" aria-label="식재료 분류" value={category} onChange={e => setCategory(e.target.value)}>
          {supplyCategories.map(c => <option key={c} value={c}>{c === "전체" ? "전체 분류" : c}</option>)}
        </select>
      </div>
      <div className="ingredients-list" role="group" aria-label="재료 목록" key={category + ":" + search}>
        {shown.map(i => <button type="button" key={i.id} aria-pressed={selected.has(i.id)} onClick={() => toggle(i.id)}>
          <span>{i.name}</span><span aria-hidden="true">{selected.has(i.id) ? "✓" : "+"}</span>
        </button>)}
        {!shown.length && <p>목록에 없는 품목은 아래에 직접 입력해 주세요.
          <button type="button" onClick={() => { setSearch(""); setCategory("전체"); }}>검색 초기화</button></p>}
      </div>
    </>}
    {!!value.length && <>
      <p role="status">선택한 재료 {value.length}개 · 수량과 단위를 확인해 주세요.</p>
      {value.map(row => {
        const name = supplyCatalog.find(i => i.id === row.id)?.name || row.id;
        return <div key={row.id} className="ingredient-qty">
          <strong>{name}</strong>
          <button type="button" aria-label={name + " 빼기"} onClick={() => toggle(row.id)}>빼기</button>
          <label>수량<input className="s-input" inputMode="decimal" aria-label={name + " 수량"}
            value={row.quantity} onChange={e => change(row.id, { quantity: e.target.value })}/></label>
          <label>단위<select className="s-input" aria-label={name + " 단위"} value={row.unit} onChange={e => change(row.id, { unit: e.target.value })}>
            {supplyUnits.map(u => <option key={u}>{u}</option>)}
          </select></label>
        </div>;
      })}
    </>}
  </section>;
}
