import "../admin-records.css";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { kstDay } from "./order-tools";
import "@/pages/admin/admin-online.css";

export function OnlineHeading({ channel, title, busy, refresh }: {
  channel: string; title: string; busy: boolean; refresh: () => void;
}) {
  return (
    <div className="on-heading">
      <div><div className="eyebrow">{channel}</div><h1>{title}</h1></div>
      <Button variant="outline" disabled={busy} onClick={refresh}><RefreshCw />새로고침</Button>
    </div>
  );
}

export function OnlineError({ message, retry }: { message: string; retry?: () => void }) {
  return <div role="alert" className="on-error">{message}
    {retry && <button className="on-link" onClick={retry}>다시 조회</button>}
  </div>;
}

export function localTime(value: string, full = false) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value || "—";
  const stamp = new Date(ms + 9 * 3600000).toISOString();
  return stamp.slice(full ? 0 : 5, 10).replaceAll("-", ".") + " " + stamp.slice(11, 16);
}

const periods = [1, 7, 30, 90];
export function OrderRange({ basis, applied, busy, preset, submit, fields, extra, active }: {
  basis: string; applied: { start: string; end: string }; busy: boolean;
  preset: (days: number) => void; submit: (start: string, end: string) => string | void;
  fields?: ReactNode; extra?: ReactNode; active?: ReactNode;
}) {
  const [start, setStart] = useState(applied.start);
  const [end, setEnd] = useState(applied.end);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  function choose(days: number) {
    setStart(kstDay(1 - days));
    setEnd(kstDay());
    setError("");
    setOpen(false);
    preset(days);
  }
  return (
    <section className="on-range" aria-label={basis + " 조회"}>
      <div className="on-periods">
        {periods.map(days => (
          <button key={days} disabled={busy}
            aria-pressed={applied.start === kstDay(1 - days) && applied.end === kstDay()}
            onClick={() => choose(days)}>{days === 1 ? "오늘" : "최근 " + days + "일"}</button>
        ))}
        <button aria-expanded={open} aria-controls="online-filters" onClick={() => setOpen(!open)}>
          상세 조회 <span aria-hidden>{open ? "−" : "+"}</span>
        </button>
      </div>
      <div className="on-criteria">
        <span>{basis} {applied.start.replaceAll("-", ".")} – {applied.end.replaceAll("-", ".")}</span>
        {active}
      </div>
      <div id="online-filters" hidden={!open}>
        <form className="on-form" onSubmit={event => {
          event.preventDefault();
          const diff = Date.parse(end) - Date.parse(start);
          if (!Number.isFinite(diff) || diff < 0 || diff >= 90 * 86400000) {
            setError("시작일과 종료일을 확인해 주세요. 최대 90일까지 조회할 수 있습니다.");
            return;
          }
          const problem = submit(start, end);
          setError(problem || "");
          if (!problem) setOpen(false);
        }}>
          <label>{basis} 시작<Input type="date" value={start} onChange={e => setStart(e.target.value)} required /></label>
          <label>{basis} 종료<Input type="date" value={end} onChange={e => setEnd(e.target.value)} required /></label>
          {fields}
          <Button type="submit" disabled={busy}>기간 조회</Button>
        </form>
        {error && <OnlineError message={error} />}
        {extra}
      </div>
    </section>
  );
}

type Queue<T> = { title: string; short?: string; match: (order: T) => boolean; alert?: boolean };
type Row = { id: string; buyerName: string };
type ListProps<T> = {
  summary: (order: T) => string;
  orders: T[]; queues: Queue<T>[]; searchText: (order: T) => string;
  status?: { labels: Record<string, string>; value: (order: T) => string };
  render: (order: T) => ReactNode; select: (id: string) => void; download: (orders: T[]) => void;
};

const pageSize = 50;
export function OnlineOrders<T extends Row>({ orders, queues, searchText, summary, status, render, select, download }: ListProps<T>) {
  const [queue, setQueue] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const results = useRef<HTMLDivElement>(null);
  const groups: Queue<T>[] = [{ title: "전체", match: () => true }, ...queues];
  const active = groups.find(group => group.title === queue) ?? groups[0];
  const term = text.trim().toLowerCase();
  const filtered = orders.filter(o => active.match(o) && (!state || status?.value(o) === state)
    && (!term || matchesSearch(term, [o.id, o.buyerName, searchText(o)])));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const ids = new Set(chosen);
  const selected = filtered.filter(o => ids.has(o.id));
  const otherPages = selected.filter(o => !visible.some(row => row.id === o.id)).length;
  const allVisible = visible.length > 0 && visible.every(o => ids.has(o.id));
  function resetSelection() {
    setPage(1);
    setChosen([]);
  }
  function resetFilters() {
    resetSelection();
    setQueue("");
    setText("");
    setState("");
  }
  function changePage(next: number) {
    setPage(next);
    results.current?.scrollIntoView({ block: "start" });
    results.current?.focus({ preventScroll: true });
  }
  return (
    <>
      <div className="on-queues" role="group" aria-label="처리 상태별 주문 수">
        {groups.map(group => {
          const count = orders.filter(group.match).length;
          return (
            <button key={group.title} aria-pressed={active === group}
              aria-label={group.title + " " + count + "건"} onClick={() => {
                resetSelection(); setQueue(group.title);
              }}>
              <span>{group.title}</span><span>{group.short ?? group.title}</span>
              <strong data-alert={group.alert && count > 0}>{count}</strong>
            </button>
          );
        })}
      </div>
      {active.short && active.short !== active.title && <p className="on-filter-caption">{active.title} · {filtered.length}건</p>}
      <div className="on-search">
        <Input type="search" aria-label="주문번호, 구매자, 상품, 옵션, 날짜, 금액 검색" placeholder="번호·구매자·상품·금액 검색"
          value={text} onChange={e => { resetSelection(); setText(e.target.value); }} />
        {status && <select value={state} aria-label="상품주문 상태" onChange={e => { resetSelection(); setState(e.target.value); }}>
          <option value="">전체 상태</option>
          {Object.entries(status.labels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>}
      </div>
      {!!orders.length && (!!text || !!state || active !== groups[0]) &&
        <div className="work-result">
          <span role="status">조회 {orders.length}건 중 {filtered.length}건 표시</span>
          <ResetFilters active reset={resetFilters} />
        </div>}
      <div ref={results} className="on-results" tabIndex={-1}>
        {filtered.length === 0 ? (
          <div role="status" className="on-empty">
            {orders.length ? "조건에 맞는 주문이 없습니다." : "조회한 기간과 조건에 해당하는 주문이 없습니다."}
          </div>
        ) : (
          <>
            <div className="on-bulk" data-bulk={!!selected.length}>
              <label>
                <input type="checkbox" checked={allVisible}
                  ref={node => { if (node) node.indeterminate = !allVisible && visible.some(o => ids.has(o.id)); }}
                  onChange={e => {
                    const next = new Set(chosen);
                    for (const order of visible) {
                      if (e.target.checked) next.add(order.id);
                      else next.delete(order.id);
                    }
                    setChosen(Array.from(next));
                  }} />
                현재 페이지
              </label>
              <span aria-live="polite">{selected.length ? "선택 " + selected.length : "결과 " + filtered.length}건</span>
              {selected.length > 0 && <button className="on-link" onClick={() => setChosen([])}>선택 해제</button>}
              <button disabled={!selected.length} onClick={() => download(selected)} aria-label={`선택한 주문 ${selected.length}건 준비 목록 CSV 다운로드`}>
                <Download size={15} />준비 목록 CSV
              </button>
            </div>
            {!!selected.length && <details className="record-review no-print">
              <summary>선택 내역 확인 · {selected.length}건{otherPages > 0 && ` (다른 페이지 ${otherPages}건 포함)`}</summary>
              <p>아래 주문이 준비 목록 CSV에 포함됩니다. 검색어나 필터를 바꾸면 선택이 해제됩니다.</p>
              <ul>{selected.map(order => (
                <li key={order.id}>
                  <div><strong>{order.buyerName || "주문자 정보 없음"} · {order.id}</strong>
                    <span>{summary(order)}</span></div>
                  <button type="button" aria-label={order.id + " 선택에서 제외"}
                    onClick={() => setChosen(prev => prev.filter(id => id !== order.id))}>제외</button>
                </li>
              ))}</ul>
            </details>}
            {visible.map(order => (
              <div key={order.id} className="on-record" data-selected={ids.has(order.id)}>
                <label>
                  <input type="checkbox" aria-label={order.id + " 선택"} checked={ids.has(order.id)}
                    onChange={e => setChosen(e.target.checked ? [...chosen, order.id] : chosen.filter(id => id !== order.id))} />
                </label>
                <button className="on-order" aria-haspopup="dialog" onClick={() => select(order.id)}>
                  {render(order)}
                  <span className="on-more">주문·배송 상세 <ChevronRight size={14} /></span>
                </button>
              </div>
            ))}
            {pages > 1 && <div className="on-pagination">
              <Button variant="outline" disabled={current <= 1} onClick={() => changePage(current - 1)}><ChevronLeft />이전</Button>
              <span>{current} / {pages} 페이지</span>
              <Button variant="outline" disabled={current >= pages} onClick={() => changePage(current + 1)}>다음<ChevronRight /></Button>
            </div>}
          </>
        )}
      </div>
    </>
  );
}
