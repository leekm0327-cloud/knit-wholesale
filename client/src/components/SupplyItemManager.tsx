import { useMemo, useState } from 'react';
import { useSupplyItems } from './SupplyItemInput';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { apiRequest, queryClient } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/format';
import { itemLabel, type SupplyItem } from '@shared/supply-lines';
import { compatiblePacks, matchScore } from '@shared/supply-matching';

type Pair = [SupplyItem,SupplyItem];
type Change = {pair:Pair; primary:number} | {item:SupplyItem; alias:SupplyItem['aliases'][number]};

function suggestedPairs(items:SupplyItem[]) {
  const pairs:Pair[]=[];
  for (let i=0;i<items.length;i++) {
    const first=items[i];
    for (let j=i+1;j<items.length;j++) {
      const other=items[j];
      if (matchScore(first,other) && compatiblePacks(first,other)) pairs.push([first,other]);
      if (pairs.length>=8) return pairs;
    }
  }
  return pairs;
}

export function SupplyItemManager() {
  const [open,setOpen]=useState(false);
  const [first,setFirst]=useState(0);
  const [second,setSecond]=useState(0);
  const [change,setChange]=useState<Change>();
  const [busy,setBusy]=useState(false);
  const {toast}=useToast();
  const catalog=useSupplyItems(true,open);
  const items=catalog.data ?? [];
  const pairs=useMemo(()=>open?suggestedPairs(items):[],[open,items]);
  const left=items.find(i=>i.id===first);
  const choices=left?items.filter(i=>i.id!==left.id && compatiblePacks(left,i)):[];
  const right=choices.find(i=>i.id===second);
  const merged=items.filter(i=>i.aliases.length);
  async function apply() {
    if (!change || busy) return;
    const action='pair' in change ? {
      action:'merge',sourceId:change.pair[1-change.primary].id,targetId:change.pair[change.primary].id,
    } : { action:'separate',sourceId:change.alias.id,targetId:change.item.id };
    setBusy(true);
    try {
      await apiRequest('POST','/api/admin/staff/supply-items',action);
      setFirst(0);setSecond(0);
      toast({title:action.action==='merge'?'대표 품목으로 통합했어요.':'품목을 다시 분리했어요.'});
    } catch(e) {
      toast({title:errMsg(e),variant:'destructive'});
    } finally {
      await queryClient.invalidateQueries({predicate:q=>q.queryKey[0]==='supply-board' ||
        /^\/api\/(admin\/)?staff\/supply-(items|board)/.test(String(q.queryKey[0]))});
      setChange(undefined);
      setBusy(false);
    }
  }
  return <details className="sl-manage" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>품목 통합</summary>
    {open && <>
      <p className="ops-meta">전체 기간의 발주 기록에 적용돼요. 같은 규격의 품목만 묶을 수 있어요.</p>
      {catalog.isError ? <p role="alert">품목을 불러오지 못했어요. <button onClick={()=>catalog.refetch()}>다시 시도</button></p> :
      catalog.isLoading ? <p>품목을 불러오는 중…</p> : <>
        {pairs.length>0 && <section>
          <h3>이름이 비슷한 품목</h3>
          {pairs.map(pair=><button className="sl-pair" key={pair[0].id+'-'+pair[1].id}
            onClick={()=>setChange({pair,primary:0})}>
            {pair.map(i=><span key={i.id}>{itemLabel(i)} <small>{i.orders}건</small></span>)}
            <b>비교</b>
          </button>)}
        </section>}
        {items.length<2 ? <p className="ops-meta">통합할 다른 품목이 없어요.</p> : <section>
          <h3>직접 선택</h3>
          <div className="sl-choose">
            <select aria-label="첫 번째 품목" value={first} onChange={e=>{setFirst(Number(e.target.value));setSecond(0);}}>
              <option value={0}>품목 선택</option>{items.map(i=><option key={i.id} value={i.id}>{itemLabel(i)}</option>)}
            </select>
            <select aria-label="두 번째 품목" disabled={!choices.length} value={second} onChange={e=>setSecond(Number(e.target.value))}>
              <option value={0}>{left && !choices.length?'같은 규격 없음':'같은 규격의 품목 선택'}</option>
              {choices.map(i=><option key={i.id} value={i.id}>{itemLabel(i)}</option>)}
            </select>
            <button disabled={!left || !right} onClick={()=>left && right && setChange({pair:[left,right],primary:0})}>비교</button>
          </div>
        </section>}
        {merged.length>0 && <section>
          <h3>통합한 품목</h3>
          {merged.map(item=>item.aliases.map(alias=><div className="sl-linked" key={alias.id}>
            <span>{itemLabel(alias)} → <b>{itemLabel(item)}</b></span>
            <button onClick={()=>setChange({item,alias})}>분리</button>
          </div>))}
        </section>}
      </>}
    </>}
    {change && <Dialog open onOpenChange={v=>{if (!v && !busy) setChange(undefined);}}>
      <DialogContent className="sl-confirm">
        <DialogTitle>{'pair' in change?'대표 품목 선택':'품목을 다시 분리할까요?'}</DialogTitle>
        {'pair' in change ? <>
          <DialogDescription>품목과 포장 단위가 같은지 확인해 주세요. 발주 원본은 유지되고 전체 기간의 집계와 추천에 적용돼요.</DialogDescription>
          {change.pair.map((item,index)=><label className="sl-primary" key={item.id}>
            <input type="radio" name="primary-item" checked={change.primary===index} disabled={busy}
              onChange={()=>setChange({...change,primary:index})}/>
            <span><b>{itemLabel(item)}</b><small>발주 {item.orders}건{item.aliases.length?' · 함께 이동할 이름 '+item.aliases.map(itemLabel).join(', '):''}</small></span>
          </label>)}
        </> : <DialogDescription>‘{itemLabel(change.alias)}’로 입력한 기록을 ‘{itemLabel(change.item)}’에서 분리해 따로 집계해요.</DialogDescription>}
        <button type="button" className="sl-keep" disabled={busy} onClick={apply}>{busy?'반영 중…':'pair' in change?'선택한 품목으로 통합':'품목 분리'}</button>
        <button type="button" className="sl-back" disabled={busy} onClick={()=>setChange(undefined)}>취소</button>
      </DialogContent>
    </Dialog>}
  </details>;
}
