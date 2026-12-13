import { kstDay } from "@shared/staff-alerts";
import { beanForecast, type Count } from "@/lib/beanForecast";
import { difference } from "@/components/StaffReview";
import { Choices, FindRow, matchesSearch } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import { useEffect, useState } from 'react';
import { needsCount } from "@/lib/dailyRecords";
import { useQuery } from '@tanstack/react-query';
import { apiRequest, queryClient } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';

import type { BeanStock } from '@shared/supply-workflow';
import StaffQueryError from './StaffQueryError';
const key = '/api/staff/bean-stock';
const stamp = (v: number) => new Date(v).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
import { belowMinimum as isLow } from "@/lib/storeActivity";

function Forecast({ history, grams }: {history:Count[]; grams:number|null}) {
    const today = kstDay();
    const f = beanForecast(history,grams,today);
    return <div className="py-3 border-t text-sm leading-relaxed" role="status">
      <strong>{!f.date ? "소진 예상" : f.date < today ? "예상 소진일 경과 · 재고 확인" :
        f.date===today ? "오늘 소진 예상" : f.date.slice(5).replace("-", "/") + " 소진 예상"}</strong>
      {f.date ? <>
        <p>하루 약 {f.rate.toLocaleString("ko-KR",{maximumFractionDigits:1})}g 감소 · {f.days}일간 실측 {f.samples}회</p>
        <p className="text-xs mt-1 leading-relaxed">{f.asOf.slice(5).replace("-", "/")} 실측 기준입니다. 최근 14일 안에서 재고가 늘기 전의 기록은 제외합니다. 입고나 수량 정정이 있으면 실제와 다를 수 있어요.</p>
        <details className="mt-1 text-xs leading-relaxed">
          <summary className="cursor-pointer min-h-11 py-3 text-sm">{f.adjusted ? "최근 실측 3회로 보정" : "소진 예상 계산 근거"}</summary>
          <p>이전 기록만으로 다음 실측까지 하루 평균 감소량을 예측해 실제 감소량과 비교합니다.</p>
          {f.review.usualError===null ? <p>비교 가능한 구간이 {f.review.count}개입니다. 4개부터 보정 여부를 판단합니다.</p> :
            <p>과거 {f.review.count}구간의 평균 오차　전체 {f.review.usualError.toFixed(1)}g/일 · 최근 3회 {f.review.recentError.toFixed(1)}g/일</p>}
          <p>최근 3회 기준이 60% 이상의 구간에서 더 정확하고 평균 오차가 15% 이상 줄어들 때만 보정을 검토합니다.</p>
        </details>
      </> : <p>{f.note}</p>}
    </div>;
}

export default function StaffBeanStock() {
    const q = useQuery<BeanStock[]>({ queryKey: [key], staleTime: 30000, refetchOnWindowFocus: true, refetchInterval: 90000 });
    const [date,setDate] = useState(() => kstDay());
    useEffect(() => {
      const timer = window.setInterval(() => setDate(kstDay()),30000);
      return () => window.clearInterval(timer);
    },[]);
    const [term, setTerm] = useState("");
    const [scope, setScope] = useState<string>(() => {
        const task = window.history.state?.staffTask;
        return task === "low" || task === "missing" ? task : "all";
    });
    const [adding, setAdding] = useState(false), [search, setSearch] = useState('');
    if (q.isError)
        return <StaffQueryError subject="원두 재고" error={q.error} loading={q.isFetching} retry={q.refetch}/>;
    if (q.isLoading)
        return <p className="s-empty">원두 목록을 불러오는 중…</p>;
    const rows = q.data || [];
    const tracked = rows.filter(r => r.tracked);
    const untracked = rows.filter(r => !r.tracked);
    const matchesAdd = (r: BeanStock) => matchesSearch(search, [r.name]);
    const matched = tracked.filter(r => matchesSearch(term, [r.name]));
    const low = matched.filter(isLow);
    const missing = matched.filter(r => needsCount(r,date));
    const completed = tracked.filter(r => !needsCount(r,date)).length;
    const visible = scope === "low" ? low : scope === "missing" ? missing : matched;
    return <><div className="s-card"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">매장 원두 재고</h2><button className="s-pill line" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? '목록 닫기' : '원두 추가'}</button></div><p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--s-muted)' }}>개봉한 원두까지 합친 총량을 kg으로 입력해 주세요.<br />5.5kg = 1kg 5봉 + 개봉 잔량 약 500g</p></div>
 {adding && <div className="s-card"><label className="s-label" htmlFor="bean-search">등록된 원두 찾기</label><input id="bean-search" className="s-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="원두 이름 검색"/>{untracked.map(r => <BeanRow key={r.productId} row={r} adding hidden={!matchesAdd(r)}/>)}{!untracked.some(matchesAdd) &&
   <p role="status" className="s-empty">{!rows.length ? '등록된 원두 상품이 없습니다.' : search ? '추가할 수 있는 원두가 없습니다. 다른 이름으로 검색해 주세요.' : '모든 원두가 재고 목록에 있습니다.'}</p>}</div>}
 {!rows.some(r => r.tracked) && !adding && <p className="s-empty">원두 추가에서 매장에서 사용하는 원두를 선택해 주세요.</p>}
 {tracked.length > 0 && <>
   <div className="flex justify-between gap-3 px-1 py-3 text-sm" role="status" data-testid="daily-stock">
     <strong>오늘 재고 입력</strong>
     <span>{completed} / {tracked.length}종 · {completed === tracked.length ? "모두 입력" : (tracked.length-completed)+"종 남음"}</span>
   </div>
   <Choices label="재고 상태" value={scope} change={setScope} choices={[
     ["all", "전체", matched.length], ["low", "기준 미만", low.length], ["missing", "오늘 미입력", missing.length],
   ]}/>
   <FindRow label="재고 원두 검색" value={term} change={setTerm} count={visible.length}/>
   {!visible.length && <p role="status" className="s-empty">{scope==="missing" && completed===tracked.length ? "오늘은 모든 원두의 재고를 입력했습니다." : "조건에 맞는 원두가 없습니다."}</p>}
 </>}
 {tracked.map(r => <BeanRow key={r.productId} row={r} hidden={!visible.includes(r)}/>)}
 <p className="px-2 text-xs leading-relaxed" style={{ color: 'var(--s-muted)' }}>입고 확인이나 판매로 자동 증감하지 않아요. 실물을 확인한 현재 총재고를 기록해 주세요.</p></>;
}
function BeanRow({ row: r, adding = false, hidden = false }: {
    hidden?: boolean;
    row: BeanStock;
    adding?: boolean;
}) {
    const { toast } = useToast();
    const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [history, setHistory] = useState(false), [qty, setQty] = useState(''), [minimum, setMinimum] = useState('');
    const h = useQuery<{
        grams: number | null;
        minimumGrams: number | null;
        tracked: number;
        staffName: string;
        createdAt: number;
    }[]>({ queryKey: [`${key}/${r.productId}/history`], enabled: history && !hidden, staleTime:30000, refetchOnWindowFocus:true });
    const [version, setVersion] = useState(r.version);
    const low = isLow(r);
    const valid = (s: string) => s === '' || /^\d+(\.\d{1,3})?$/.test(s) && Number(s) <= 10000;
    const invalid = !valid(qty) || !valid(minimum);
    const grams = qty === '' ? null : Math.round(Number(qty) * 1000);
    const target = minimum === '' ? null : Math.round(Number(minimum) * 1000);
    const fmt = (g: number) => g.toLocaleString("ko-KR") + " g";
    function open() { setQty(r.grams === null ? '' : String(r.grams / 1000)); setMinimum(r.minimumGrams === null ? '' : String(r.minimumGrams / 1000)); setVersion(r.version); setEditing(true); }
    async function save(tracked = true) {
        if (busy)
            return;
        if (invalid) {
            toast({ variant: 'destructive', title: '0 이상의 kg 수량을 소수점 셋째 자리까지 입력해 주세요.' });
            return;
        }
        if (tracked && grams !== null && grams === r.grams && needsCount(r,kstDay()) &&
            !window.confirm(r.name + "의 현재 총재고를 확인하셨나요? 이전과 같은 " + fmt(grams) + "으로 오늘 재고를 저장합니다.")) return;
        setBusy(true);
        try {
            await apiRequest('PUT', `${key}/${r.productId}`, { kg: qty === '' ? null : Number(qty), minimumKg: minimum === '' ? null : Number(minimum), tracked, version });
            setEditing(false);
            await queryClient.invalidateQueries({ queryKey: [key] });
            queryClient.invalidateQueries({ queryKey: [`${key}/${r.productId}/history`] });
            toast({ title: '원두 재고가 저장됐어요.' });
        }
        catch (e) {
            toast({ variant: 'destructive', title: '재고 저장을 확인하지 못했습니다.', description: staffFeedback(e) });
        }
        finally {
            setBusy(false);
        }
    }
    async function request() { setBusy(true); try {
        const res = await apiRequest('POST', `${key}/${r.productId}/request`, {});
        const data = await res.json();
        queryClient.invalidateQueries({ queryKey: ['supply-board'] });
        toast({ title: data.existing ? '이미 진행 중인 발주가 있어요.' : '발주 필요 목록에 추가했어요.' });
    }
    catch (e) {
        toast({ variant: 'destructive', title: '발주 필요 목록 추가를 확인하지 못했습니다.', description: staffFeedback(e) });
    }
    finally {
        setBusy(false);
    } }
    return <div hidden={hidden} className={adding ? 'border-t py-3 mt-3 shift-hidden' : 's-card shift-hidden'} data-low={low} data-testid={`bean-stock-${r.productId}`}><div className="flex justify-between gap-3 items-center"><div className="min-w-0"><h3 className="text-sm font-semibold break-words">{r.name}</h3>{!r.available && <span className="text-xs" style={{ color: 'var(--s-muted)' }}>도매사이트 품절 상품</span>}{!adding && <p className="mt-1 text-xs" style={{ color: 'var(--s-muted)' }}>{r.updatedAt ? `${r.updatedBy} · ${stamp(r.updatedAt)}` : '아직 입력하지 않았어요'}</p>}</div><button className="s-pill line shrink-0 work-stock-amount" aria-expanded={editing} aria-label={`${r.name} ${adding ? "선택" : r.grams === null ? "재고 입력" : String(r.grams / 1000) + " kg 재고 수정"}`} onClick={open} disabled={busy || editing}>{adding ? '선택' : r.grams === null ? '입력' : `${r.grams / 1000} kg`}</button></div>
 {low && !editing && <div className="work-low"><span className="text-xs" style={{ color: 'var(--knit-alert, #b04626)' }}>{fmt(r.minimumGrams! - r.grams!)} 부족 · 기준 {r.minimumGrams! / 1000} kg</span><button className="s-pill line" onClick={request} disabled={busy}>발주 필요에 추가</button></div>}
 {editing && <fieldset disabled={busy} className="mt-4"><div className="work-stock-form"><label className="s-label">현재 총재고 (kg)<input className="s-input" inputMode="decimal" placeholder="예: 5.5" value={qty} onChange={e => setQty(e.target.value)} aria-label={`${r.name} 재고 kg`}/></label><label className="s-label">부족 기준 (kg · 선택)<input className="s-input" inputMode="decimal" value={minimum} onChange={e => setMinimum(e.target.value)} placeholder="기준 없음"/></label></div><p className="mt-2 text-xs" style={{ color: 'var(--s-muted)' }}>빈칸은 미입력, 0은 재고 없음이에요.</p>
   <div className="sr-stock" role="status">
     {invalid ? <span>0~10,000 kg 범위에서 소수점 셋째 자리까지 입력하세요.</span> :
       grams === null ? <span>{r.grams === null ? "재고 미입력" : "저장하면 기존 수량(" + fmt(r.grams) + ")이 미입력으로 바뀝니다."}</span> :
       <>
         <div className="sr-line"><strong>{fmt(grams)}</strong><span>{r.grams === null ? "기존 수량 미입력" : "직전 대비 " + difference(grams, r.grams, " g")}</span></div>
         {target !== null && <div data-low={grams < target}>{grams < target ? "기준까지 " + fmt(target - grams) + " 부족" : "기준 충족"}</div>}
       </>}
   </div><div className="mt-3 flex gap-2"><button className="s-pill" disabled={invalid} onClick={() => save()}>{busy ? '저장 중…' : '저장'}</button><button className="s-pill line" onClick={() => { if (confirm('입력한 값을 닫고 최신 재고를 다시 확인할까요?')) {
        setEditing(false);
        queryClient.invalidateQueries({ queryKey: [key] });
    } }}>닫기</button>{!adding && <button className="s-pill line" onClick={() => { if (confirm('매장 원두 목록에서 숨길까요? 재고 기록은 보관됩니다.'))
        save(false); }}>숨기기</button>}</div></fieldset>}
 {!adding && <button className="mt-2 text-sm underline min-h-11" style={{ color: 'var(--s-muted)' }} aria-label={r.name + " 소진 예상 및 변경 내역 " + (history ? "닫기" : "보기")} aria-expanded={history} onClick={() => setHistory(!history)}>소진 예상 · 변경 내역 {history ? '닫기' : '보기'}</button>}{history && (h.isError || (!h.isLoading && !Array.isArray(h.data)) ? <StaffQueryError subject="재고 변경 내역" error={h.error} loading={h.isFetching} retry={h.refetch}/> : h.isLoading ? <p className="text-xs">불러오는 중…</p> : <><Forecast history={h.data ?? []} grams={r.grams}/><div className="border-t pt-2">{h.data?.map((v, i) => <p key={i} className="py-1 text-xs leading-relaxed">{v.grams === null ? '미입력' : `${v.grams / 1000}kg`} · {v.staffName} · {stamp(v.createdAt)}{!v.tracked ? ' · 목록에서 숨김' : ''}</p>)}</div></>)}
 </div>;
}
