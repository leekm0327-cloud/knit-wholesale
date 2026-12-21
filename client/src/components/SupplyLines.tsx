import { SupplyItemInput, useSupplyItems } from './SupplyItemInput';
import { useRef, useState } from 'react';
import { Plus, Trash2, Undo2 } from 'lucide-react';
import { cleanItemName, itemKey, itemLabel, lineAmount, maxSupplyAmount, maxSupplyLines, maxSupplyQuantity, orderAmount, summarizeItems,
  type SupplyLine } from '@shared/supply-lines';
import type { SupplyRecord } from '@shared/supply-workflow';
import { won } from '@/lib/format';
import './supply-lines.css';

export type DraftLine = {
  key:string; name:string; spec?:string; autoPrice?:boolean; quantity:string; unitPrice:string; remark:string;
};
export const draftLine = (line?: SupplyLine): DraftLine => ({
  key: Math.random().toString(36).slice(2), name: line?.name ?? '', spec:line?.spec ?? '', quantity: line ? String(line.quantity) : '',
  unitPrice: line ? String(line.unitPrice) : '', remark: line?.remark ?? '',
});
const blank = (l:DraftLine) => !l.name.trim() && !l.spec?.trim() && !l.quantity && !l.unitPrice && !l.remark.trim();
const qtyOk = (v:string) => /^(?:\d+|\d*\.\d{1,3})$/.test(v) && Number(v)>0 && Number(v)<=maxSupplyQuantity;
const priceOk = (v:string) => /^\d+$/.test(v) && Number(v)<=maxSupplyAmount;
const amount = (l:DraftLine) => qtyOk(l.quantity) && priceOk(l.unitPrice)
  ? lineAmount({quantity:Number(l.quantity),unitPrice:Number(l.unitPrice)}) : null;

export function readLines(rows: DraftLine[]) {
  const lines:SupplyLine[] = [];
  for (let i=0;i<rows.length;i++) {
    const r=rows[i];
    if (blank(r)) continue;
    const field = !r.name.trim() ? 'name' : !qtyOk(r.quantity) ? 'quantity' : !priceOk(r.unitPrice) ? 'unitPrice' : null;
    if (field) {
      const message = { name:'품목명을 입력해 주세요.', quantity:'수량은 0보다 크고 10만 이하로, 소수점 셋째 자리까지 입력해 주세요.',
        unitPrice:'단가를 0원부터 1억 원까지 정수로 입력해 주세요.' }[field];
      document.getElementById('sl-'+r.key+'-'+field)?.focus();
      throw Error((i+1)+'번째 품목 · '+message);
    }
    lines.push({name:cleanItemName(r.name),spec:cleanItemName(r.spec || ''),quantity:Number(r.quantity),unitPrice:Number(r.unitPrice),remark:r.remark.trim()});
  }
  if (!lines.length) {
    document.getElementById('sl-'+rows[0].key+'-name')?.focus();
    throw Error('품목을 한 줄 이상 입력해 주세요.');
  }
  if (orderAmount(lines)>maxSupplyAmount) throw Error('발주 합계는 1억 원까지 저장할 수 있어요.');
  return lines;
}

export function SupplyTotal({rows}:{rows:DraftLine[]}) {
  const entered=rows.filter(l=>!blank(l));
  const incomplete=entered.some(r=>!r.name.trim() || amount(r)===null);
  const total=entered.reduce((sum,r)=>sum+(amount(r)??0),0);
  return <div className="sl-total" aria-live="polite">
    <span>품목 {entered.length}개 · {incomplete ? '입력 중' : '합계'}</span>
    <strong>{incomplete ? '—' : won(total)}</strong>
  </div>;
}

export function addSupplyRow(rows:DraftLine[],onChange:(rows:DraftLine[])=>void) {
  if (rows.length>=maxSupplyLines) return;
  const next=draftLine();
  onChange([...rows,next]);
  requestAnimationFrame(()=>{
    const input=document.getElementById('sl-'+next.key+'-name');
    input?.focus({preventScroll:true});
    input?.scrollIntoView({block:'center'});
  });
}

export function SupplyLineEditor({rows,onChange,admin=false}:{rows:DraftLine[];onChange:(rows:DraftLine[])=>void;admin?:boolean}) {
  const items=useSupplyItems(admin);
  const root=useRef<HTMLDivElement>(null);
  const [notes,show]=useState<Record<string,boolean>>({});
  const [removed,remember]=useState<{row:DraftLine;index:number}>();
  function focus(r:DraftLine,field='name') {
    requestAnimationFrame(()=> {
      const input=document.getElementById('sl-'+r.key+'-'+field);
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:'nearest'});
    });
  }
  function add() {
    addSupplyRow(rows,onChange);
  }
  function remove(i:number) {
    if (!blank(rows[i])) remember({row:rows[i],index:i});
    const rest=rows.filter((_,index)=>index!==i);
    onChange(rest.length ? rest : [draftLine()]);
  }
  return <div className="sl-editor" ref={root}>
    {items.isError && <p role="alert">추천 품목을 불러오지 못했어요. <button type="button" onClick={()=>items.refetch()}>다시 시도</button></p>}
    <div className="sl-columns sl-head" aria-hidden="true">
      <span></span><span>품목명 · 규격</span><span>수량</span><span>단가 (원)</span><span>총액 (원)</span><span>비고</span>
    </div>
    {rows.map((r,i)=>{
      const noteOpen=notes[r.key] ?? !!r.remark;
      const total=amount(r);
      function patch(values:Partial<DraftLine>) {
        onChange(rows.map((line,index)=>index===i?{...line,...values}:line));
      }
      function input(field:'quantity'|'unitPrice'|'remark',label:string,placeholder:string) {
        const price=field==='unitPrice', qty=field==='quantity';
        const value=r[field];
        return <label className={'sl-'+field} data-expanded={noteOpen}>
          <span>{price && r.autoPrice?'최근 단가 (원)':label}</span>
          <input id={'sl-'+r.key+'-'+field} aria-label={(i+1)+'번 '+label} type="text"
            inputMode={price?'numeric':qty?'decimal':'text'} enterKeyHint="next"
            autoComplete="off" maxLength={field==='remark'?200:16}
            value={price && priceOk(value) ? Number(value).toLocaleString('ko-KR') : value}
            placeholder={placeholder}
            aria-invalid={!!value && ((price && !priceOk(value)) || (qty && !qtyOk(value)))}
            onChange={e=>{
              let next=e.target.value;
              if (price) {
                const el=e.currentTarget;
                const trailing=next.slice(el.selectionStart ?? next.length).replace(/\D/g,'').length;
                next=next.trim().replace(/^₩\s*/,'').replace(/\s*원$/,'');
                if ((e.nativeEvent as InputEvent).inputType!=='insertFromPaste' || /^\d{1,3}(,\d{3})+$/.test(next))
                  next=next.replace(/,/g,'');
                if (trailing && priceOk(next)) requestAnimationFrame(()=>{
                  if (document.activeElement!==el) return;
                  let pos=el.value.length;
                  for (let n=0;pos>0 && n<trailing;) if (/\d/.test(el.value[--pos])) n++;
                  if (el.value[pos-1]===',') pos--;
                  el.setSelectionRange(pos,pos);
                });
              }
              if (qty && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(next)) next=next.replace(/,/g,'');
              patch({[field]:next,...(price?{autoPrice:false}:{})});
            }}
            onKeyDown={e=>{
              if (e.key!=='Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (qty) focus(r,'unitPrice');
              else if (price && root.current?.querySelector<HTMLElement>('#sl-'+r.key+'-remark')?.offsetWidth) focus(r,'remark');
              else if (rows[i+1]) focus(rows[i+1]);
              else add();
            }}/>
          {price && r.autoPrice && <small className="sl-last-price">최근 단가</small>}
        </label>;
      }
      return <div className="sl-columns sl-row" key={r.key} role="group" aria-label={(i+1)+'번째 품목'}>
        <span className="sl-number">{String(i+1).padStart(2,'0')}</span>
        <SupplyItemInput row={r} index={i} items={items.data ?? []} change={patch} next={field=>focus(r,field)}/>
        {input('quantity','수량','0')}
        {input('unitPrice','단가 (원)','0')}
        <div className="sl-amount"><span>총액</span><output>{total===null ? '—' : won(total)}</output></div>
        <button type="button" className="sl-note-toggle" aria-expanded={noteOpen} aria-label={(i+1)+'번 비고 '+(noteOpen?'접기':'추가')}
          onClick={()=>{show({...notes,[r.key]:!noteOpen}); if (!noteOpen) focus(r,'remark');}}>
          {noteOpen?'접기':r.remark?'비고 •':'+ 비고'}
        </button>
        {input('remark','비고','비고 입력')}
        <button type="button" className="sl-delete" disabled={rows.length===1 && blank(r)}
          aria-label={(i+1)+'번 품목 삭제'} onClick={()=>remove(i)}><Trash2 size={17} strokeWidth={1.6}/></button>
      </div>;
    })}
    {removed && rows.length<maxSupplyLines && <button className="sl-undo" type="button" onClick={()=>{
      const next=rows.length===1 && blank(rows[0]) ? [] : rows.slice();
      next.splice(removed.index,0,removed.row);
      onChange(next); remember(undefined);
    }}><Undo2 size={15}/>삭제한 품목 복원</button>}
    <button type="button" className="sl-add" onClick={add} disabled={rows.length>=maxSupplyLines}>
      <Plus size={17}/>{rows.length>=maxSupplyLines?'최대 100개 품목':'품목 추가'}
    </button>
  </div>;
}

export function SupplyLineList({lines}:{lines:SupplyLine[]}) {
  return <div className="sl-list">{lines.map((l,i)=><div key={i}>
    <span><b>{itemLabel(l)}</b>{l.canonical && <small>대표 품목 · {itemLabel(l.canonical)}</small>}<small>{l.quantity} × {won(l.unitPrice)}{l.remark && ' · '+l.remark}</small></span>
    <strong>{won(lineAmount(l))}</strong>
  </div>)}</div>;
}

export function ItemReport({records}:{records:SupplyRecord[]}) {
  const items=summarizeItems(records);
  if (!items.length) return null;
  return <details className="sl-report">
    <summary>품목별 발주 집계 <span>{items.length}개 품목</span></summary>
    <p className="ops-meta">선택 기간의 새 양식만 집계 · 대표 품목과 규격 기준 · 취소 및 환불 완료 제외</p>
    <table><thead><tr><th>품목</th><th>발주 건수</th><th>수량</th><th>총액</th></tr></thead>
      <tbody>{items.map(item=><tr key={itemKey(item)}><td>{item.name}{item.spec && <small>{item.spec}</small>}</td><td>{item.orders}건</td>
        <td>{item.quantityMilli/1000}</td><td>{won(item.amount)}</td></tr>)}</tbody></table>
  </details>;
}
