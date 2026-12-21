import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useTodayTarget, useTodayScroll } from '@/lib/today-target';
import { SupplyItemManager } from '@/components/SupplyItemManager';
import { itemUrl } from '@/components/SupplyItemInput';
import { SupplyLineList, ItemReport } from "@/components/SupplyLines";
import { SupplyOrderEdit } from '@/components/SupplyOrderEdit';
import { supplyLabels, supplyStates, type SupplyRecord } from '@shared/supply-workflow';
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import "./admin-store-ops.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import type { SupplyOrder, SupplyOrderSummary, SupplyVendor } from "@shared/schema";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function monthStart(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
function won(n: number): string {
  return n.toLocaleString("ko-KR");
}
function fmtDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${iso} (${dow})`;
}

export default function AdminStaffSupply() {
  const todayTarget = useTodayTarget('supply');
  const [pendingOnly, setPendingOnly] = useState(!!todayTarget);
  const { toast } = useToast();
  const { user } = useAuth();
  // 서버가 requireOwner 로 막는 삭제는 매니저에게 버튼 자체를 보이지 않는다 (누르면 403 나던 문제)
  const isOwner = (user as any)?.adminRole === "owner";
  const [from, setFrom] = useState(todayTarget?.date || monthStart());
  const [to, setTo] = useState(todayTarget?.date || today());
  const [vName, setVName] = useState("");
  const [manage, setManage] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const valid = !!from && !!to && from <= to;

  const key = `/api/admin/staff/supply-orders?from=${from}&to=${to}`;
  const totals = useQuery<{ rows: SupplyOrder[]; summary: SupplyOrderSummary }>({ queryKey: [key], enabled: valid });
  const { data: vendors, isError: vendorError, refetch: reloadVendors } = useQuery<SupplyVendor[]>({ queryKey: ["/api/admin/staff/supply-vendors"] });

  const boardKey = `/api/admin/staff/supply-board?from=${from}&to=${to}${pendingOnly?'&pending=1':''}`;
  const board = useQuery<SupplyRecord[]>({ queryKey: [boardKey], staleTime: 0, enabled: valid });
  useTodayScroll(`supply-task-${todayTarget?.id}`,!!todayTarget?.id&&!!board.data);
  const invalidate = () => {
    queryClient.invalidateQueries({queryKey:[itemUrl(true)]});
    queryClient.invalidateQueries({queryKey:[itemUrl(false)]});
    queryClient.invalidateQueries({queryKey:[boardKey]});
    queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/staff/supply-vendors"] });
  };

  async function addVendor() {
    if (!vName.trim()) {
      toast({ variant: "destructive", title: "구입처 이름을 입력해 주세요." });
      return;
    }
    try {
      await apiRequest("POST", "/api/admin/staff/supply-vendors", { name: vName.trim() });
      setVName("");
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "등록 실패", description: errMsg(err) });
    }
  }

  async function moveVendor(id: number, dir: -1 | 1) {
    try {
      await apiRequest("POST", `/api/admin/staff/supply-vendors/${id}/move`, { dir });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "이동 실패", description: errMsg(err) });
    }
  }

  async function delVendor(v: SupplyVendor) {
    if (!confirm(`'${v.name}' 을(를) 목록에서 지울까요?\n이미 남긴 기록은 그대로 있습니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/supply-vendors/${v.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  async function delOrder(r: Pick<SupplyOrder, "id" | "orderDate" | "vendor">) {
    if (!confirm(`${r.orderDate} ${r.vendor || ""} 기록을 지울까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/supply-orders/${r.id}`);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  const summary = totals.data?.summary;
  const previousEnd = new Date(Date.parse(monthStart()) - 86400000).toISOString().slice(0, 10);
  const ranges = [
    { label: "오늘", start: today(), end: today() },
    { label: "이번 달", start: monthStart(), end: today() },
    { label: "지난달", start: previousEnd.slice(0, 7) + "-01", end: previousEnd },
  ];
  const term = search.trim().toLowerCase();
  const matches = (board.data ?? []).filter(r =>
    (!status || r.status === status) &&
    (!term || matchesSearch(term, [r.vendor, r.body, r.staffName, r.orderDate, r.amount, supplyLabels[r.status], ...(r.lines?.flatMap(l=>[l.remark,l.canonical?.name,l.canonical?.spec]) ?? [])]))
  );

  const visibleIds = new Set(matches.map(r => r.id));

  return (
    <AdminLayout>
      <div className="admin-desk erp-page store-ops">
        <div className="ops-heading">
          <div><div className="eyebrow">Supply</div><h1>발주 기록</h1></div>
          <Button variant="outline" aria-expanded={manage} aria-controls="ops-vendors" onClick={() => setManage(v => !v)}>
            {manage ? "관리 닫기" : "구입처 관리"}
          </Button>
        </div>
        <AdminFold id="AdminStaffSupply.tsx-intro-0">
          <p>직원이 남긴 매장 소모품과 식자재 발주 기록입니다. 주문과 결제는 기존 방식으로 진행합니다. 원두 발주는 매입·공장 메뉴에서 관리합니다.</p>
        </AdminFold>
        <section id="ops-vendors" className="ops-vendors" hidden={!manage}>
          <h2>구입처 목록 {vendors && <span>{vendors.length}곳</span>}</h2>
          <p className="ops-meta">등록한 순서대로 직원 앱에 표시됩니다. 화살표로 순서를 바꿀 수 있습니다.</p>
          <div className="ops-form ops-vendor-form">
            <label>구입처 이름<Input value={vName} onChange={e => setVName(e.target.value)}
              placeholder="우유 대리점, 식자재 마트 등" data-testid="input-vendor-name" /></label>
            <Button onClick={addVendor} data-testid="button-add-vendor"><Plus />추가</Button>
          </div>
          {vendorError && <p role="alert" className="ops-empty">구입처를 불러오지 못했습니다. <button onClick={() => reloadVendors()}>다시 시도</button></p>}
          {(vendors ?? []).map((v, i, arr) => (
            <div key={v.id} className="ops-reorder" data-testid={`vendor-row-${v.id}`}>
              <strong>{v.name}</strong>
              <div className="ops-tools">
                <Button size="icon" variant="ghost" onClick={() => moveVendor(v.id, -1)} disabled={i === 0} aria-label="위로"><ArrowUp /></Button>
                <Button size="icon" variant="ghost" onClick={() => moveVendor(v.id, 1)} disabled={i === arr.length - 1} aria-label="아래로"><ArrowDown /></Button>
                <Button size="icon" variant="ghost" onClick={() => delVendor(v)} aria-label="삭제"><Trash2 /></Button>
              </div>
            </div>
          ))}
        </section>
        <div className="ops-range">
          <div className="ops-dates">
            <label>시작일<Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label>종료일<Input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
          </div>
          <div className="ops-options" role="group" aria-label="조회 기간">
            {ranges.map(range => (
              <button key={range.label} aria-pressed={range.start === from && range.end === to}
                onClick={() => { setFrom(range.start); setTo(range.end); }}>{range.label}</button>
            ))}
          </div>
        </div>

        {!valid ? (
          <p className="ops-empty" role="alert">시작일과 종료일을 순서대로 선택해 주세요.</p>
        ) : totals.isError ? (
          <p className="ops-empty" role="alert">합계를 불러오지 못했습니다. <button onClick={() => totals.refetch()}>다시 시도</button></p>
        ) : !summary ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <section className="ops-totals" aria-label="발주 합계">
            <div className="ops-heading">
              <h2>기간 합계 <span>{summary.count}건</span></h2>
              <strong>{won(summary.total)}원</strong>
            </div>
            <p className="ops-meta">선택한 기간 기준 · 발주 필요, 취소, 환불 완료 제외</p>
            <div className="ops-breakdown">
              <details className="ops-fold">
                <summary>구입처별 합계 <span>{summary.byVendor.length}곳</span></summary>
                {!summary.byVendor.length && <p className="ops-empty">기록이 없습니다.</p>}
                {summary.byVendor.map((v, i) => (
                  <div key={i} className="ops-total-row">
                    <span>{v.vendor || "구입처 미입력"} · {v.count}건</span><strong>{won(v.amount)}원</strong>
                  </div>
                ))}
              </details>
              <details className="ops-fold">
                <summary>담당자별 합계 <span>{summary.byStaff.length}명</span></summary>
                {!summary.byStaff.length && <p className="ops-empty">기록이 없습니다.</p>}
                {summary.byStaff.map((v, i) => (
                  <div key={i} className="ops-total-row">
                    <span>{v.staffName || "담당자 미입력"} · {v.count}건</span><strong>{won(v.amount)}원</strong>
                  </div>
                ))}
              </details>
            </div>
          </section>
        )}

        {valid && !pendingOnly && board.isSuccess && <ItemReport records={board.data}/>}
        <SupplyItemManager/>
        {valid && (
          <section className="ops-supply" aria-label="발주 내역">
            <div className="ops-heading">
              <h2>발주 내역 {board.isSuccess && <span aria-live="polite">{matches.length}건</span>}</h2>
              <label>
                <input type="checkbox" checked={pendingOnly} onChange={e => { setPendingOnly(e.target.checked); setStatus(""); }} />
                진행 중만 보기 · 전체 기간
              </label>
            </div>
            {pendingOnly && <p className="ops-meta" data-accent="true">목록에 전체 기간의 진행 중인 발주를 표시합니다. 위 합계는 선택한 기간 기준입니다.</p>}
            <div className="ops-search">
              <Input type="search" aria-label="발주 검색" placeholder="구입처·품목·담당자·금액·일자 검색"
                value={search} onChange={e => setSearch(e.target.value)} />
              <select aria-label="발주 상태" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="">전체 상태</option>
                {supplyStates.filter(state => state === status || board.data?.some(r => r.status === state)).map(state =>
                  <option key={state} value={state}>{supplyLabels[state]}</option>
                )}
              </select>
            </div>
            {(!!search || !!status) && <div className="desk-result">
              {board.isSuccess && <span role="status">발주 {matches.length}건 · 위 합계는 조회 기간 기준</span>}
              <ResetFilters active reset={()=>{setSearch("");setStatus("")}}/>
            </div>}
            {board.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : board.isError ? (
              <p role="alert" className="ops-empty">발주 기록을 불러오지 못했습니다. <button onClick={() => board.refetch()}>다시 시도</button></p>
            ) : !matches.length ? (
              <p className="ops-empty" role="status">{search || status ? (
                "조건에 맞는 발주가 없습니다."
              ) : pendingOnly ? "진행 중인 발주가 없습니다." : "이 기간에 남겨진 기록이 없습니다."}</p>
            ) : null}
            {!board.isError && board.data?.map(r => (
              <article key={r.id} id={`supply-task-${r.id}`} tabIndex={-1} hidden={!visibleIds.has(r.id)}
                className={`ops-order ${todayTarget?.id === r.id ? 'today-target' : ''}`} data-testid={`admin-supply-${r.id}`}>
                <div className="ops-heading">
                  <h3>{r.lines ? r.lines[0].name + (r.lines.length>1 ? " 외 "+(r.lines.length-1)+"개" : "") : r.vendor || "구입처 미입력"}</h3>
                  {(r.lines || r.amount > 0) && <strong>{won(r.amount)}원</strong>}
                </div>
                <p className="ops-meta">{fmtDay(r.orderDate)} · {r.staffName}</p>
                {r.lines ? <SupplyLineList lines={r.lines}/> : <p className="ops-copy">{r.body}</p>}
                {r.expectedDate && ["ordered", "partial"].includes(r.status) && (
                  <p className="ops-meta" data-alert={r.expectedDate < today()}>입고 예정 {r.expectedDate}</p>
                )}
                <div className="ops-order-actions" data-state={r.status}>
                  <SupplyOrderEdit row={r} onSaved={invalidate} />
                  {isOwner && <Button size="icon" variant="ghost" onClick={() => delOrder(r)} aria-label="삭제"><Trash2 /></Button>}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </AdminLayout>
  );
}
