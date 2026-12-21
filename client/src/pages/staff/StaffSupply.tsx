import { itemUrl, useSupplyItemReview } from '@/components/SupplyItemInput';
import { itemKey, maxSupplyLines } from '@shared/supply-lines';
import { addSupplyRow, draftLine, readLines, SupplyLineEditor, SupplyLineList, SupplyTotal, type DraftLine } from '@/components/SupplyLines';
import { Plus, X } from 'lucide-react';
import { Choices, matchesSearch } from "@/components/StaffTools";
import { staffFeedback } from "@/lib/staff-feedback";
import StaffBeanOrders from '@/components/StaffBeanOrders';
import StaffSupplyPicker from "@/components/StaffSupplyPicker";
import { appendSupplyText, type SupplySelection } from "@/lib/supply-catalog";
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { StaffLayout, useStaff } from '@/components/StaffLayout';
import StaffQueryError from '@/components/StaffQueryError';
import StaffBeanStock from '@/components/StaffBeanStock';
import { apiRequest, queryClient } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/format';
import { canEditSupply, supplyLabels, supplyLinkIssue, type SupplyState, type SupplyRecord, type SupplyTemplate, type SupplyEvent } from '@shared/supply-workflow';
import type { SupplyVendor } from '@shared/schema';
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
import { arrival } from "@/lib/storeActivity";
const won = (n: number) => n.toLocaleString('ko-KR');
const when = (n: number) => new Date(n).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
type Form = {
    selection?: SupplySelection[];
    rows?: DraftLine[];
    reference?: string;
    previousAmount?: number;
    id?: number;
    version?: number;
    convert?: boolean;
    orderDate: string;
    vendor: string;
    body: string;
    amount: string;
    status: 'needed' | 'ordered' | 'received';
    destination: string;
    expectedDate: string;
    link: string;
    note: string;
};
const empty = (status: Form['status'] = 'ordered'): Form => ({ orderDate: today(), vendor: '', body: '', amount: '', status, destination: '', expectedDate: '', link: '', note: '' });
export default function StaffSupply() { const { data: me } = useStaff(); return <StaffLayout title="발주 · 재고" subtitle="매장 운영"><div className="staff-work work-supply">{me && <SupplyBoard key={me.id} me={me}/>}</div></StaffLayout>; }
function SupplyBoard({ me }: {
    me: {
        id: number;
        name: string;
    };
}) {
    const { toast } = useToast();
    const [validation,setValidation] = useState('');
    const [location, navigate] = useLocation();
    const area = location.endsWith('/stock') ? 'stock' : location.endsWith('/bean-orders') ? 'bean-orders' : 'ordered';
    const [due, setDue] = useState<string>(() => {
        const task = window.history.state?.staffTask;
        return task === "late" || task === "today" ? task : "all";
    });
    const [supplyTab, setSupplyTab] = useState(() => window.history.state?.staffTask === 'needed' ? 'needed' : 'ordered');
    const tab = area === 'ordered' ? supplyTab : area;
    const [month, setMonth] = useState(today().slice(0, 7)), [filter, setFilter] = useState(''), [search, setSearch] = useState('');
    const [saveStep, setSaveStep] = useState<'review' | 'save' | null>(null);
    const busy = saveStep !== null;
    const draftKey = `knit.supplyDraft:${me.id}`;
    const [form, setForm] = useState<Form | null>(() => { try {
        const v = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
        return v && typeof v.body === 'string' && typeof v.orderDate === 'string' && typeof v.amount === 'string' && ['needed', 'ordered', 'received'].includes(v.status) ? v : null;
    }
    catch {
        return null;
    } });
    useEffect(() => { try {
        if (form)
            sessionStorage.setItem(draftKey, JSON.stringify(form));
        else
            sessionStorage.removeItem(draftKey);
    }
    catch { } }, [form, draftKey]);
    useEffect(() => { if (!form)
        return; const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', guard); return () => window.removeEventListener('beforeunload', guard); }, [!!form]);
    const q = useQuery<SupplyRecord[]>({ queryKey: ['supply-board', month], staleTime: 30000, refetchOnWindowFocus: true, enabled: area === 'ordered', queryFn: async () => { const res = await apiRequest('GET', `/api/staff/supply-board?month=${month}`); return res.json(); } });
    const {review,dialog}=useSupplyItemReview(false);
    const keptNew = useRef(new Map<string,string>());
    const v = useQuery<SupplyVendor[]>({ queryKey: ['/api/staff/supply-vendors'], enabled: area === 'ordered' && !!form && !form.rows });
    const t = useQuery<SupplyTemplate[]>({ queryKey: ['/api/staff/supply-templates'], enabled: area === 'ordered' && !!form && !form.rows });
    const invalidate = () => {
        void queryClient.invalidateQueries({queryKey:[itemUrl(false)]});
        queryClient.invalidateQueries({ queryKey: ['supply-board'] }); queryClient.invalidateQueries({ queryKey: ['/api/staff/supply-orders'] }); };
    function close() { if (!busy && confirm('작성 중인 내용을 닫을까요? 저장하지 않은 입력은 지워집니다.'))
        setForm(null); }
    function start(next: Form) { if (form && !confirm('작성 중인 내용을 새 입력으로 바꿀까요?'))
        return; keptNew.current.clear(); setValidation(''); setForm(next); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    function from(r: SupplyRecord, mode: 'edit' | 'convert' | 'copy') {
        const useRows = !!r.lines || mode !== 'edit';
        start({
            ...empty(), ...r,
            id: mode === 'copy' ? undefined : r.id, version: r.updatedAt, convert: mode === 'convert',
            orderDate: mode === 'edit' ? r.orderDate : today(), expectedDate: mode === 'copy' ? '' : r.expectedDate,
            status: mode === 'edit' && r.status === 'needed' ? 'needed' : 'ordered',
            amount: mode === 'edit' && r.amount ? String(r.amount) : '',
            note: mode === 'copy' || mode === 'convert' ? '' : r.note,
            rows: useRows ? (r.lines?.map(line=>draftLine(mode==='copy' && line.canonical?{...line,...line.canonical}:line)) || [draftLine()]) : undefined,
            previousAmount: mode === 'copy' ? r.amount : undefined,
            reference: useRows && !r.lines ? [r.body,r.note].filter(Boolean).join('\n') : undefined,
        });
    }
    async function save() { if (!form || busy)
        return;
        setValidation('');
        if (supplyLinkIssue(form.link)) {
            const input = document.getElementById('supply-link');
            const details = input?.closest('details');
            if (details) details.open = true;
            input?.focus({preventScroll:true});
            input?.scrollIntoView({block:'center'});
            return;
        }
        const {selection, rows, reference, previousAmount, ...fields}=form;
        let payload;
        if (rows) {
            if (!form.orderDate) return setValidation('발주 날짜를 선택해 주세요.');
            try {
                payload = { orderDate:form.orderDate, status:form.status, lines:readLines(rows), version:form.version,
                    destination:form.destination, expectedDate:form.expectedDate, link:form.link, note:form.note };
            } catch(e) { setValidation(errMsg(e)); return; }
        } else {
            let body: string;
            try { body = appendSupplyText(form.body, selection || []); } catch (e) { toast({ variant: 'destructive', title: errMsg(e) }); return; }
            if (!body.trim()) {
                toast({ variant: 'destructive', title: '품목과 수량을 적어주세요.' });
                return;
            }
            if (form.amount && !/^\d+$/.test(form.amount)) {
                toast({ variant: 'destructive', title: '금액은 0 이상의 정수로 입력해 주세요.' });
                return;
            }
            payload = { ...fields, body, amount: form.status === 'needed' ? 0 : Number(form.amount) || 0 };
        }
        let reviewing = 'lines' in payload;
        try {
        if ('lines' in payload) {
            setSaveStep('review');
            const entered=payload.lines;
            const checked=await review(entered,keptNew.current);
            if (!checked) return;
            // Keep explicit replacements visible on a failed write. Empty rows have no payload index.
            const replacements=new Map(entered.map((line,i)=>[itemKey(line),checked[i]] as const)
                .filter(([key,line])=>key!==itemKey(line)));
            if (rows && replacements.size) {
                update({rows:rows.map(row=>{
                    const choice=replacements.get(itemKey(row));
                    return choice ? {...row,name:choice.name,spec:choice.spec || '',autoPrice:false} : row;
                })});
            }
            payload.lines=checked;
            reviewing=false;
        }
        setSaveStep('save');
        if (form.convert)
            await apiRequest('POST', `/api/staff/supply-board/${form.id}/status`, { version: form.version, status: form.status, note: form.note, order: payload });
        else
            await apiRequest(form.id ? 'PATCH' : 'POST', `/api/staff/supply-board${form.id ? '/' + form.id : ''}`, payload);
        if (rows) {
            setFilter(''); setSearch(''); setDue('all');
            setMonth(form.orderDate.slice(0,7));
            setSupplyTab(form.status==='received' || (form.id && !form.convert) ? 'all' : 'ordered');
            window.scrollTo(0,0);
        }
        setForm(null);
        invalidate();
        toast({ title: '기록을 저장했어요.',duration:2000 });
    }
    catch (e) {
        if (reviewing) {
            setValidation('품목 목록을 불러오지 못해 아직 저장하지 않았어요. ' + staffFeedback(e, true));
        } else if (rows) {
            setValidation('발주 기록 저장을 확인하지 못했습니다. ' + staffFeedback(e));
        } else {
            toast({ variant: 'destructive', title: '발주 기록 저장을 확인하지 못했습니다.', description: staffFeedback(e) });
        }
    }
    finally {
        setSaveStep(null);
    } }
    async function template(r: SupplyRecord) { const name = prompt('자주 사는 품목 이름', r.vendor || r.body.split('\n')[0].slice(0, 60)); if (!name?.trim())
        return; try {
        await apiRequest('POST', '/api/staff/supply-templates', { name, vendor: r.vendor, body: r.body, link: r.link, destination: r.destination });
        queryClient.invalidateQueries({ queryKey: ['/api/staff/supply-templates'] });
        toast({ title: '자주 사는 품목에 저장했어요.' });
    }
    catch (e) {
        toast({ variant: 'destructive', title: '자주 사는 품목 저장을 확인하지 못했습니다.', description: staffFeedback(e) });
    } }
    const all = q.data || [];
    const active = (r: SupplyRecord) => ['ordered', 'partial', 'refund_pending'].includes(r.status);
    const now = today();
    const records = all.filter(r => tab === 'needed' ? r.status === 'needed' : tab === 'ordered' ? active(r) : r.orderDate.startsWith(month));
    const matched = records.filter(r => (!filter || r.vendor === filter) &&
        matchesSearch(search, [r.vendor, r.body, r.staffName, r.orderDate, r.amount, supplyLabels[r.status], r.note, r.destination, r.expectedDate, ...(r.lines?.flatMap(l=>[l.remark,l.canonical?.name,l.canonical?.spec]) ?? [])]));
    const matchesDue = (r: SupplyRecord, id: string) => id === 'all' || arrival(r, now) === id || r.status === id;
    const narrowed = tab === 'ordered' && due !== 'all';
    const shown = narrowed ? matched.filter(r => matchesDue(r, due)) : matched;
    const visible = new Set(shown.map(r => r.id));
    const paid = shown.filter(r => !['needed', 'cancelled', 'refunded'].includes(r.status));
    const update = (patch: Partial<Form>) => { setValidation(''); setForm(f => f ? { ...f, ...patch } : f); };
    if (area==='ordered' && form?.rows) {
        return <section className="sl-sheet" data-testid="supply-form">
          <div className="sl-heading">
            <h2>{form.convert?'발주 완료 기록':form.id?'발주 기록 수정':'발주 기록'}</h2>
            <button onClick={close} disabled={busy} aria-label="기록 닫기"><X size={21}/></button>
          </div>
          <fieldset disabled={busy}>
            <div className="sl-meta">
              <label>발주일<input id="supply-date" type="date" value={form.orderDate} onChange={e=>update({orderDate:e.target.value})}/></label>
              {(!form.id || form.convert) && <label>입고 상태<select value={form.status} onChange={e=>update({status:e.target.value as Form['status']})}>
                <option value="ordered">입고 대기</option><option value="received">입고 완료</option>
              </select></label>}
            </div>
            {form.previousAmount !== undefined && <p className="sl-reference">
              지난 발주 {won(form.previousAmount)}원 · 이번 수량과 단가를 확인해 주세요.</p>}
            {form.reference && <div className="sl-reference"><strong>{form.convert?'발주 요청 내용':'이전 기록'}</strong>
              <p>{form.reference}</p><span>위 내용을 참고해 실제 주문한 품목을 입력해 주세요.</span></div>}
            <SupplyLineEditor rows={form.rows} onChange={rows=>update({rows})}/>
            <SupplyExtras form={form} update={update}/>
            <div className="sl-save">
              {validation && <div role="alert">{validation}</div>}
              <SupplyTotal rows={form.rows}/>
              <button type="button" className="sl-more" disabled={form.rows.length>=maxSupplyLines}
                onClick={()=>addSupplyRow(form.rows!,rows=>update({rows}))}><Plus size={16}/>품목 추가</button>
              <button type="button" onClick={save}>{saveStep==='review'?'품목 확인 중…':busy?'저장 중…':form.id && !form.convert?'수정 저장':'기록 저장'}</button>
            </div>
          </fieldset>
          {dialog}
        </section>;
    }
    return <>
 <div className="s-seg mb-3" role="group" aria-label="발주 및 재고 메뉴">{[['ordered', '발주 관리'], ['stock', '원두 재고'], ['bean-orders','매장 원두 주문']].map(([id, label]) => <button key={id} aria-pressed={area === id} className={area === id ? 'on' : ''} disabled={busy} onClick={() => { if (form && id !== 'ordered') {
        toast({ title: '작성 중인 기록을 먼저 저장하거나 닫아주세요.' });
        return;
    } navigate(id === 'ordered' ? '/staff/supply' : '/staff/supply/' + id); }}>{label}</button>)}</div>
 {tab === 'bean-orders' ? <StaffBeanOrders staffId={me.id} /> : tab === 'stock' ? <StaffBeanStock /> : <>
 {!form ? <div className="grid grid-cols-2 gap-2 mb-3"><button className="s-pill sl-start" onClick={() => start({...empty(),rows:[draftLine()]})}><Plus size={16}/> 발주 기록</button><button className="s-pill line" onClick={() => start(empty('needed'))}>발주 필요 추가</button></div> : <div className="s-card" data-testid="supply-form"><div className="flex justify-between items-center mb-4"><h2 className="text-base font-semibold">{form.convert ? '발주 완료 기록' : form.id ? '기록 수정' : form.status === 'needed' ? '발주할 것 남기기' : '결제한 발주 기록'}</h2><button className="s-pill line" onClick={close} disabled={busy}>닫기</button></div>
 <fieldset disabled={busy} className="space-y-4">
 {!form.id && <details><summary className="text-sm cursor-pointer min-h-9">자주 사는 품목 불러오기</summary>{t.isError ? <StaffQueryError subject="자주 사는 품목" error={t.error} loading={t.isFetching} retry={t.refetch}/> : <div className="flex flex-wrap gap-2 mt-2">{t.data?.map(x => <button key={x.id} className="s-chip" onClick={() => { if ((form.body || form.selection?.length) && !confirm('작성한 품목을 바꿀까요?'))
                return; update({ vendor: x.vendor, body: x.body, selection: [], link: x.link, destination: x.destination, amount: '' }); }}>{x.name}</button>)}{!t.isLoading && !t.data?.length && <p className="text-xs" style={{ color: 'var(--s-muted)' }}>기록의 ‘자주 사는 품목으로 저장’으로 추가할 수 있어요.</p>}</div>}</details>}
 <div><label className="s-label" htmlFor="supply-date">{form.status === 'needed' ? '기록 날짜' : '발주 날짜'}</label><input id="supply-date" className="s-input" type="date" value={form.orderDate} onChange={e => update({ orderDate: e.target.value })}/></div>
 <div><label className="s-label" htmlFor="supply-vendor">구입처</label><input id="supply-vendor" className="s-input" list="supply-vendors" maxLength={40} value={form.vendor} onChange={e => update({ vendor: e.target.value })} placeholder="선택하거나 직접 입력"/><datalist id="supply-vendors">{v.data?.map(x => <option key={x.id} value={x.name}/>)}</datalist>{v.isError && <div className="mt-1 text-sm" role="status">구입처를 직접 입력하거나 <button type="button" className="work-reload" disabled={v.isFetching} onClick={()=>void v.refetch()}>목록을 다시 불러와 주세요.</button></div>}</div>
 <StaffSupplyPicker value={form.selection || []} onChange={selection => update({ selection })}/>
 <div><label className="s-label" htmlFor="supply-body">{form.selection?.length ? "직접 입력 · 추가 재료 / 규격 (선택)" : "직접 입력 · 품목 / 수량"}</label><textarea id="supply-body" className="s-input" rows={4} maxLength={2000} value={form.body} onChange={e => update({ body: e.target.value })} placeholder={form.selection?.length ? '추가 재료나 규격을 적어주세요. 예: 버터는 500g 제품' : '목록에 없는 재료도 적을 수 있어요.\n예: 생레몬 5개'}/></div>
 {form.status !== 'needed' && <><div><label className="s-label" htmlFor="supply-amount">이번 결제금액 (원 · 모르면 비워두기)</label><input id="supply-amount" className="s-input" inputMode="numeric" value={form.amount} onChange={e => update({ amount: e.target.value.replace(/,/g, '') })} placeholder="예: 43190"/></div>{(!form.id || form.convert) && <div><label className="s-label" htmlFor="supply-receipt">입고 상태</label><select id="supply-receipt" className="s-input" value={form.status} onChange={e => update({ status: e.target.value as Form['status'] })}><option value="ordered">아직 도착하지 않았어요</option><option value="received">이미 받았어요 · 직접 구매</option></select></div>}</>}
 <SupplyExtras form={form} update={update}/>
 <button className="s-pill wide" onClick={save}>{busy ? '저장 중…' : '저장'}</button><p className="text-xs" style={{ color: 'var(--s-muted)' }}>저장 전에는 다른 직원에게 보이지 않아요.</p>
 </fieldset></div>}
 <div className="s-seg mt-4" role="group" aria-label="발주 상태">{[['needed', '발주 필요'], ['ordered', '입고 대기'], ['all', '전체 기록']].map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => {setSupplyTab(id); setDue("all");}}>{label}{id !== 'all' && !q.isLoading && !q.isError ? ` ${all.filter(r => id === 'needed' ? r.status === 'needed' : active(r)).length}` : ''}</button>)}</div>
 <div className="s-card mt-3 space-y-2">{tab === 'all' && <div><label className="s-label" htmlFor="supply-month">조회 월</label><input id="supply-month" className="s-input" type="month" value={month} onChange={e => { if (e.target.value)
            setMonth(e.target.value); }}/></div>}<div className="grid grid-cols-2 gap-2"><input className="s-input" aria-label="발주 검색" type="search" placeholder="품목·금액·메모 등" value={search} onChange={e => setSearch(e.target.value)}/><select className="s-input" aria-label="구입처 필터" value={filter} onChange={e => setFilter(e.target.value)}><option value="">모든 구입처</option>{Array.from(new Set(all.map(r => r.vendor).filter(Boolean))).sort().map(x => <option key={x}>{x}</option>)}</select></div></div>
 {q.isError ? <StaffQueryError subject="발주 기록" error={q.error} loading={q.isFetching} retry={q.refetch}/> : q.isLoading ? <p className="s-empty">기록을 불러오는 중…</p> : <>
 {tab === "ordered" && <Choices label="입고 구분" value={due} change={setDue} choices={[
   ["all", "전체"], ["late", "예정일 지남"], ["today", "오늘 예정"], ["partial", "일부 입고"], ["refund_pending", "환불 대기"],
 ].map(([id, label]) => [id, label, matched.filter(r => matchesDue(r, id)).length] as const)}/>}
 {(filter || search || narrowed) && <div className="shift-hint flex items-center justify-between">
   <span role="status">조건에 맞는 발주 {shown.length}건</span>
   <button type="button" onClick={() => { setFilter(""); setSearch(""); setDue("all"); }}>조건 초기화</button>
 </div>}
 {tab === 'all' && <div className="px-2 mb-3 text-xs leading-relaxed" style={{ color: 'var(--s-muted)' }}>조회 결과 {shown.length}건 · 입력된 금액 {won(paid.reduce((s, r) => s + r.amount, 0))}원<br />금액 미입력 {paid.filter(r => !r.amount && !r.lines).length}건 · 발주 필요/취소/환불 완료 제외{paid.some(r => r.status === 'refund_pending') ? ' · 환불 대기 금액 포함' : ''}</div>}
 {!shown.length && <p className="s-empty">{filter || search || narrowed ? '조건에 맞는 기록이 없습니다.' : tab === 'needed' ? '발주할 것이 생기면 위에서 추가해 주세요.' : tab === 'ordered' ? '입고를 기다리는 발주가 없어요.' : '조건에 맞는 기록이 없어요.'}</p>}
 {records.map(r => <Record timing={arrival(r, now)} hidden={!visible.has(r.id)} key={r.id} r={r} me={me.id} onEdit={() => from(r, 'edit')} onConvert={() => from(r, 'convert')} onCopy={() => from(r, 'copy')} onTemplate={() => template(r)} invalidate={invalidate}/>)}</>}
 <p className="mt-4 px-2 text-xs leading-relaxed" style={{ color: 'var(--s-muted)' }}>주문과 결제는 이용하던 구매처에서 진행해 주세요. 이 화면은 발주와 입고 기록을 공유하는 곳이에요.</p>
 </>}
 </>;
}
function SupplyExtras({form,update}:{form:Form;update:(patch:Partial<Form>)=>void}) {
    const issue = supplyLinkIssue(form.link);
    const canMove = issue && !/[:/\\?#\r\n]/.test(form.link);
    const mergedNote = [form.note, form.link.trim()].filter(Boolean).join('\n');
    return <details open={!!form.destination || !!form.expectedDate || !!form.link || !!form.note}>
      <summary className="text-sm cursor-pointer min-h-9">배송 정보 및 메모</summary>
      <div className="space-y-3 mt-2">
        <div><label className="s-label" htmlFor="supply-destination">배송지</label>
          <input id="supply-destination" className="s-input" maxLength={100} value={form.destination}
            onChange={e=>update({destination:e.target.value})} placeholder="매장 / 아뜰리에"/></div>
        <div><label className="s-label" htmlFor="supply-expected">도착 예정일</label>
          <input id="supply-expected" className="s-input" type="date" value={form.expectedDate}
            onChange={e=>update({expectedDate:e.target.value})}/></div>
        <div><label className="s-label" htmlFor="supply-link">구매 링크 (선택)</label>
          <input id="supply-link" className="s-input" type="url" value={form.link}
            aria-invalid={!!issue} aria-describedby={issue ? 'supply-link-issue' : undefined}
            onChange={e=>update({link:e.target.value})} placeholder="https://"/>
          {issue && <div className="mt-2 text-sm leading-relaxed">
            <p id="supply-link-issue" role="status" className="text-red-700">{issue}</p>
            {canMove && (mergedNote.length <= 1000
              ? <button type="button" className="s-pill line mt-2" onClick={()=>update({link:'',note:mergedNote})}>
                  {form.rows ? '전체 메모로 옮기기' : '전달사항으로 옮기기'}
                </button>
              : <p>옮길 내용까지 합쳐 메모가 1,000자를 넘어요. 내용을 줄여 주세요.</p>)}
          </div>}
        </div>
        <div><label className="s-label" htmlFor="supply-note">{form.rows ? '전체 메모' : '규격 · 전달사항'}</label>
          <textarea id="supply-note" className="s-input" rows={2} maxLength={1000} value={form.note}
            onChange={e=>update({note:e.target.value})}/></div>
      </div>
    </details>;
}
function Record({ r, hidden, timing, me, onEdit, onConvert, onCopy, onTemplate, invalidate }: {
    r: SupplyRecord;
    hidden: boolean;
    timing: string;
    me: number;
    onEdit: () => void;
    onConvert: () => void;
    onCopy: () => void;
    onTemplate: () => void;
    invalidate: () => void;
}) {
    const { toast } = useToast();
    const [target, setTarget] = useState<SupplyState | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [history, setHistory] = useState(false);
    const h = useQuery<SupplyEvent[]>({ queryKey: [`/api/staff/supply-board/${r.id}/events`], enabled: history });
    async function status() { if (!target || busy)
        return; setBusy(true); try {
        await apiRequest('POST', `/api/staff/supply-board/${r.id}/status`, { status: target, version: r.updatedAt, note });
        setTarget(null);
        setNote('');
        invalidate();
        queryClient.invalidateQueries({ queryKey: [`/api/staff/supply-board/${r.id}/events`] });
        toast({ title: '상태를 기록했어요.' });
    }
    catch (e) {
        toast({ variant: 'destructive', title: '발주 상태 변경을 확인하지 못했습니다.', description: staffFeedback(e) });
    }
    finally {
        setBusy(false);
    } }
    const actions: Partial<Record<SupplyState, SupplyState[]>> = { needed: ['cancelled'], ordered: ['received', 'partial', 'cancelled', 'refund_pending'], partial: ['received', 'refund_pending'], received: ['refund_pending'], refund_pending: ['refunded', 'ordered', 'received'], recorded: ['ordered', 'received', 'cancelled', 'refund_pending'] };
    return <article hidden={hidden} className="s-card work-record shift-hidden" data-testid={`supply-record-${r.id}`}><div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">{r.lines ? r.lines[0].name + (r.lines.length>1?' 외 '+(r.lines.length-1)+'개':'') : r.vendor || '구입처 미입력'}</h3><p className="mt-1 text-xs" style={{ color: 'var(--s-muted)' }}>{r.orderDate.slice(5).replace('-', '.')} · {r.staffName}</p></div><span className="work-state">{supplyLabels[r.status]}</span></div>{r.lines ? <SupplyLineList lines={r.lines}/> : <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap break-words">{r.body}</p>}
 <div className="mt-3 flex justify-between items-center text-xs gap-2"><span style={{ color: 'var(--s-muted)' }}>{r.destination ? `배송지 ${r.destination}` : ''}{r.expectedDate && <>
    {r.destination ? " · " : ""}<span className="sr-arrival" data-late={timing === "late"}>
      {timing === "late" ? "예정일 지남" : timing === "today" ? "오늘 예정" : "도착 예정"} {r.expectedDate.slice(5).replace("-", ".")}
    </span>
  </>}</span>{r.status !== 'needed' && <strong className="text-sm shrink-0">{r.lines ? '합계 '+won(r.amount)+'원' : r.amount ? `${won(r.amount)}원` : '금액 미입력'}</strong>}</div>
 {r.link && /^https?:\/\//i.test(r.link) && <a className="inline-block mt-2 text-xs underline min-h-8" href={r.link} target="_blank" rel="noopener noreferrer">구매처 열기</a>}{r.note && <p className="mt-2 text-xs whitespace-pre-wrap break-words" style={{ color: 'var(--s-muted)' }}>{r.note}</p>}{r.receivedAt && <p className="mt-2 text-xs" style={{ color: 'var(--s-muted)' }}>입고 확인 {r.receivedBy} · {when(r.receivedAt)}</p>}
 <div className="work-supply-actions">{r.staffId === me && canEditSupply(r) && <button className="s-pill line" onClick={onEdit}>수정</button>}{r.status === 'needed' && <button className="s-pill" onClick={onConvert}>발주했어요</button>}{(actions[r.status] || []).map(s => <button key={s} data-state={s} className="s-pill line" disabled={busy} onClick={() => { setTarget(s); setNote(''); }}>{supplyLabels[s]}</button>)}</div>
 {target && <fieldset disabled={busy} className="mt-3 border-t pt-3"><p className="text-sm mb-2">‘{supplyLabels[target]}’로 기록할까요?</p><textarea className="s-input" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder={['partial', 'cancelled', 'refund_pending', 'refunded'].includes(target) ? '누락 품목 · 취소/환불 내용을 남겨주세요 (필수)' : '전달사항 (선택)'}/><div className="flex gap-2 mt-2"><button className="s-pill" onClick={status}>확인</button><button className="s-pill line" onClick={() => setTarget(null)}>닫기</button></div></fieldset>}
 <details className="mt-3"><summary className="text-xs cursor-pointer min-h-9" style={{ color: 'var(--s-muted)' }}>기록 메뉴</summary><div className="flex flex-wrap gap-2"><button className="s-pill line" onClick={onCopy}>같은 품목 발주</button>{!r.lines && <button className="s-pill line" onClick={onTemplate}>자주 사는 품목으로 저장</button>}<button className="s-pill line" onClick={() => setHistory(!history)}>변경 내역</button></div>{history && (h.isError ? <StaffQueryError subject="발주 변경 내역" error={h.error} loading={h.isFetching} retry={h.refetch}/> : <div className="mt-2 text-xs space-y-2">{h.isLoading ? '불러오는 중…' : h.data?.length ? h.data.map(e => <p key={e.id} className="whitespace-pre-wrap">{supplyLabels[e.status]} · {e.staffName} · {when(e.createdAt)}<br />{e.note}</p>) : '이전 기록에는 상태 변경 내역이 없습니다.'}</div>)}</details></article>;
}
