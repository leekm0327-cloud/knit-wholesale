import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { queryClient } from '@/lib/queryClient';
import { won } from '@/lib/format';
import { itemKey, itemLabel, type ItemLabel, type SupplyItem, type SupplyLine } from '@shared/supply-lines';
import { similarItems, suggestItems } from '@shared/supply-matching';
import type { DraftLine } from './SupplyLines';

export const itemUrl=(admin:boolean)=>admin?'/api/admin/staff/supply-items':'/api/staff/supply-items';
export function useSupplyItems(admin:boolean,enabled=true) {
  return useQuery<SupplyItem[]>({queryKey:[itemUrl(admin)],enabled,staleTime:15000,refetchOnWindowFocus:true});
}

export function SupplyItemInput({row,index,items,change,next}:{
  row:DraftLine; index:number; items:SupplyItem[]; change:(patch:Partial<DraftLine>)=>void;
  next:(field:'spec'|'quantity')=>void;
}) {
  const listId=useId();
  const [open,show]=useState(false);
  const [active,setActive]=useState(-1);
  const options=open?suggestItems(items,row):[];
  const exact=options.some(item=>[item,...item.aliases].some(label=>itemKey(label)===itemKey(row)));
  const newOption=!!row.name.trim() && !exact;
  const visible=open && (!!options.length || newOption);
  const count=options.length+Number(newOption);
  const id='sl-'+row.key+'-';
  function close() { show(false); setActive(-1); }
  function select(item?:SupplyItem) {
    close();
    if (!item) { next('spec'); return; }
    const fill=!row.unitPrice || row.autoPrice;
    change({name:item.name,spec:item.spec || '',...(fill?{unitPrice:String(item.lastPrice),autoPrice:true}:{})});
    next('quantity');
  }
  function update(field:'name'|'spec',text:string) {
    change({[field]:text,...(row.autoPrice?{unitPrice:'',autoPrice:false}:{})});
    if (field==='name') { show(true); setActive(-1); }
  }
  return <div className="sl-product" onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
  }}>
    <label className="sl-name">
      <span>품목</span>
      <input id={id+'name'} aria-label={(index+1)+'번 품목'} type="text" autoComplete="off"
        placeholder="품목명" maxLength={100} value={row.name} enterKeyHint="next"
        role="combobox" aria-autocomplete="list" aria-expanded={visible}
        aria-controls={visible?listId:undefined} aria-activedescendant={visible && active>=0?listId+'-'+active:undefined}
        onFocus={()=>show(true)} onClick={()=>show(true)} onChange={e=>update('name',e.target.value)}
        onKeyDown={e=>{
          if (e.nativeEvent.isComposing || e.keyCode===229) return;
          if (e.key==='Escape') { close(); return; }
          if (e.key==='ArrowDown' || e.key==='ArrowUp') {
            e.preventDefault();
            if (!visible) { show(true); return; }
            const idx=e.key==='ArrowDown'?(active+1)%count:(active<=0?count-1:active-1);
            setActive(idx);
            document.getElementById(listId+'-'+idx)?.scrollIntoView({block:'nearest'});
          } else if (e.key==='Enter') {
            e.preventDefault();
            if (visible && active>=0) select(options[active]);
            else { close(); next('spec'); }
          }
        }}/>
    </label>
    {visible && <div className="sl-suggestions" role="listbox" id={listId} aria-label="발주 품목 추천"
      onMouseDown={e=>e.preventDefault()}>
      {options.map((item,i)=><button type="button" key={item.id} tabIndex={-1}
        role="option" id={listId+'-'+i} aria-selected={active===i} onClick={()=>select(item)}>
        <span><b>{item.name}</b><small>{item.spec || '규격 미입력'}</small></span>
        <span><strong>{won(item.lastPrice)}</strong><small>발주 {item.orders}회</small></span>
      </button>)}
      {newOption && <button type="button" className="sl-new" role="option" tabIndex={-1}
        id={listId+'-'+options.length} aria-selected={active===options.length} onClick={()=>select()}>
        ＋ 새 품목으로 입력
      </button>}
    </div>}
    <label className="sl-spec">
      <span>규격</span>
      <input id={id+'spec'} aria-label={(index+1)+'번 규격'} type="text" autoComplete="off"
        placeholder="예) 450g, 1L × 12팩" maxLength={60} value={row.spec ?? ''} enterKeyHint="next"
        onFocus={close} onChange={e=>update('spec',e.target.value)}
        onKeyDown={e=>{
          if (e.key==='Enter' && !e.nativeEvent.isComposing && e.keyCode!==229) { e.preventDefault(); next('quantity'); }
        }}/>
    </label>
  </div>;
}

type Check = { line: SupplyLine; index:number; candidates: ItemLabel[] };
export function useSupplyItemReview(admin:boolean) {
  const [current,setCurrent]=useState<Check>();
  const pending=useRef<(answer:ItemLabel|null)=>void>();
  const mounted=useRef(true);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{ mounted.current=false; pending.current?.(null); };
  },[]);
  function answer(choice:ItemLabel|null) {
    setCurrent(undefined);
    pending.current?.(choice);
    pending.current=undefined;
  }
  async function review(lines:SupplyLine[], keptNew?:Map<string,string>) {
    // Check again at save time, including purchases entered by other staff since the sheet opened.
    const items=await queryClient.fetchQuery<SupplyItem[]>({queryKey:[itemUrl(admin)],staleTime:0});
    if (!mounted.current) return null;
    const result:SupplyLine[]=[];
    const decisions=new Map<string,ItemLabel>();
    for (let index=0;index<lines.length;index++) {
      const line=lines[index];
      const key=itemKey(line);
      let choice=decisions.get(key);
      if (!choice) {
        const candidates=similarItems(line,items,result);
        if (candidates.length) {
          // Retry only the same draft's explicit "keep mine" answer, never an implicit rename.
          const suggestions=JSON.stringify(candidates.map(itemKey).sort());
          const selected=keptNew?.get(key)===suggestions ? line : await new Promise<ItemLabel|null>(resolve=>{
            pending.current=resolve;
            setCurrent({line,index,candidates});
          });
          if (!selected || !mounted.current) return null;
          if (selected===line) keptNew?.set(key,suggestions);
          else keptNew?.delete(key);
          choice=selected;
          decisions.set(key,choice);
        }
      }
      result.push(choice?{...line,name:choice.name,spec:choice.spec || ''}:line);
    }
    return result;
  }
  const dialog=current && <Dialog open onOpenChange={open=>{if(!open) answer(null);}}>
    <DialogContent className="sl-confirm">
      <DialogTitle>혹시 같은 품목인가요?</DialogTitle>
      <DialogDescription>품목명과 규격만 바뀌어요. 입력한 수량과 단가, 비고는 유지돼요.</DialogDescription>
      <div className="sl-entered"><small>{current.index+1}번째 입력 품목</small>
        <b>{itemLabel(current.line)}</b></div>
      <div className="sl-matches">
        {current.candidates.map(item=><button key={itemKey(item)} type="button" onClick={()=>answer(item)}>
          <b>{itemLabel(item)}</b><span>기존 품목 사용</span>
        </button>)}
      </div>
      <button type="button" className="sl-keep" onClick={()=>answer(current.line)}>새 품목으로 등록</button>
      <button type="button" className="sl-back" onClick={()=>answer(null)}>돌아가서 수정</button>
    </DialogContent>
  </Dialog>;
  return {review,dialog};
}
