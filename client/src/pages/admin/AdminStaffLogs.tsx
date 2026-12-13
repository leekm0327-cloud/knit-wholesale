import { dessertSignals, shotSignals, qualityGuide } from "@/lib/qualitySignals";
import "./operations-review.css";
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { EspressoSensorySummary } from "@/components/EspressoSensory";
import { readNotes } from "@shared/espresso-sensory";
import { AdminFold } from "@/components/AdminFold";
import { useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { EspressoLog, DessertLog, PublicStaff } from "@shared/schema";
import { Coffee, CakeSlice } from "lucide-react";

function monthStart(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

type Tab = "espresso" | "dessert";

export default function AdminStaffLogs() {
  const search = useSearch();
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(search).get("tab") ?? new URLSearchParams(window.location.search).get("tab")) === "dessert" ? "dessert" : "espresso");
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [staffId, setStaffId] = useState("");

  const valid = !!from && !!to && from <= to;
  const [term, setTerm] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);
  const qs = `from=${from}&to=${to}${staffId ? `&staffId=${staffId}` : ""}`;
  const { data: staffList } = useQuery<PublicStaff[]>({ queryKey: ["/api/admin/staff"] });
  const { data: espresso, isLoading: l1, isError: e1, refetch: reloadBeans } = useQuery<EspressoLog[]>({
    queryKey: [`/api/admin/staff/espresso-logs?${qs}`],
    staleTime: 30000, refetchOnWindowFocus: true, enabled: valid && tab === "espresso",
  });
  const { data: dessert, isLoading: l2, isError: e2, refetch: reloadDessert } = useQuery<DessertLog[]>({
    queryKey: [`/api/admin/staff/dessert-logs?${qs}`],
    staleTime: 30000, refetchOnWindowFocus: true, enabled: valid && tab === "dessert",
  });

  const { flagged, compared } = useMemo(() => tab === "espresso"
    ? shotSignals(espresso ?? []) : dessertSignals(dessert ?? []), [tab, espresso, dessert]);
  const needle = term.trim().toLowerCase();
  const shotResults = (espresso ?? []).filter(l => matchesSearch(needle, [l.beanName, l.machine, l.staffName, l.memo]));
  const cakeResults = (dessert ?? []).filter(l => matchesSearch(needle, [l.itemName, l.producedByName, l.discardedByName, l.memo]));
  const showFlagged = (r: {id:number}) => flagged.has(r.id);
  const matches = tab === "espresso" ? shotResults : cakeResults;
  const reviewCount = matches.filter(showFlagged).length;
  const beans = onlyReview ? shotResults.filter(showFlagged) : shotResults;
  const cakes = onlyReview ? cakeResults.filter(showFlagged) : cakeResults;
  const reason = (id:number) => flagged.get(id)?.reasons.map(note => <p className="record-signal" key={note}>{note}</p>);
  const failed = tab === "espresso" ? e1 : e2;
  const loading = tab === "espresso" ? l1 : l2;

  return (
    <AdminLayout>
      <div className="admin-desk erp-page desk-page desk-stafflogs">
        <div className="eyebrow">Staff Records</div>
        <h1 className="desk-title">직원 기록 조회</h1>
        <AdminFold id="AdminStaffLogs.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">직원들이 남긴 추출 기록과 생산일지를 기간별로 확인합니다.</p></AdminFold>

        <div className="desk-tabs">
          <TabButton active={tab === "espresso"} onClick={() => { setTerm(""); setOnlyReview(false); setTab("espresso"); }} icon={Coffee} label="에스프레소 추출" />
          <TabButton active={tab === "dessert"} onClick={() => { setTerm(""); setOnlyReview(false); setTab("dessert"); }} icon={CakeSlice} label="디저트 생산·폐기" />
        </div>

        {tab === "dessert" && <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-4"><p className="text-sm text-muted-foreground">입력할 디저트의 이름·단위·사용 여부를 변경하려면 목록 관리로 이동하세요.</p><Link href="/admin/dessert-items" className="inline-flex min-h-10 items-center text-sm font-semibold underline">디저트 목록 관리</Link></Card>}

        <Card className="mb-5 p-4">
          <div className="desk-log-filter">
            <div>
              <Label className="text-xs text-muted-foreground">시작일</Label>
              <Input aria-label="시작일" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">종료일</Label>
              <Input aria-label="종료일" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">직원</Label>
              <select
                aria-label="직원" value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="h-9 w-36 rounded-md border border-input bg-transparent px-2 text-sm"
              >
                <option value="">전체</option>
                {(staffList ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <label>기록 검색<Input type="search" value={term} onChange={e => setTerm(e.target.value)}
              placeholder={tab === "espresso" ? "원두·머신·메모" : "디저트·담당자·메모"} /></label>
            <div className="desk-result">
              {valid && !failed && !loading && <span role="status">{tab==="espresso" ? beans.length : cakes.length}건 표시</span>}
              <ResetFilters active={!!term || !!staffId || onlyReview} reset={()=>{setStaffId("");setTerm("");setOnlyReview(false)}}/>
            </div>
          </div>
        </Card>

        {valid && !failed && !loading && <section className="record-review" aria-label="품질 점검">
          <div className="record-review-top">
            <h2>품질 점검 <span>{reviewCount}건</span></h2>
            <button type="button" disabled={!onlyReview && !reviewCount} aria-pressed={onlyReview}
              onClick={() => setOnlyReview(v => !v)}>{onlyReview ? "전체 기록 보기" : "확인할 기록만"}</button>
          </div>
          <p role="status">{!compared ? "비교할 이전 기록이 부족합니다. 조회 기간을 늘려 보세요." :
            "변화 비교 " + compared + "건 · " + (reviewCount ? "표시된 기록을 확인해 주세요." : "현재 검색 결과에 표시할 변화가 없습니다.")}</p>
          <details><summary>비교 기준</summary><p>{qualityGuide[tab]}</p>
            <p>조회 기간과 직원 조건을 먼저 적용합니다. 검색어는 표시할 기록만 좁힙니다. 설정이나 생산 계획이 바뀐 날은 메모도 함께 확인하세요.</p></details>
        </section>}
        <Card className="overflow-hidden">
          {!valid ? <p className="desk-empty" role="alert">시작일과 종료일을 순서대로 선택해 주세요.</p>
            : failed ? <p className="desk-empty" role="alert">기록을 불러오지 못했습니다. <button onClick={() => void (tab === "espresso" ? reloadBeans() : reloadDessert())}>다시 조회</button></p>
            : loading ? (
            <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
          ) : tab === "espresso" ? (
            beans.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">기록이 없습니다.</p>
            ) : (
              <div className="divide-y">
                {beans.map((l) => {
                  const tags = readNotes(l.flavorTags);
                  return (
                    <div key={l.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-foreground">{l.beanName}</div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {l.logDate} · {l.staffName}{l.machine ? ` · ${l.machine}` : ""}
                          </div>
                        </div>
                        {l.rating > 0 && <span className="shrink-0 text-xs text-foreground">{"★".repeat(l.rating)}</span>}
                      </div>
                      <div className="font-display tabular mt-1.5 text-xs text-muted-foreground">
                        {l.doseG || 0}g → {l.yieldG || 0}g · {l.timeSec || 0}초 · {l.waterTemp || 0}℃
                        {l.grindSetting ? ` · 분쇄 ${l.grindSetting}` : ""}{l.tds ? ` · TDS ${l.tds}` : ""}
                      </div>
                      {reason(l.id)}
                      {tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {tags.map((t) => <Badge key={t} variant="outline" className="text-[10px]">{t}</Badge>)}
                        </div>
                      )}
                      <EspressoSensorySummary raw={l.sensory} />
                      {l.recommendToPartners === 1 && <p className="mt-2 text-xs">파트너 권장 레시피로 공유한 기록</p>}
                      {l.memo && <p className="mt-1.5 text-xs text-muted-foreground">{l.memo}</p>}
                    </div>
                  );
                })}
              </div>
            )
          ) : cakes.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">기록이 없습니다.</p>
          ) : (
            <div className="divide-y">
              {cakes.map((l) => (
                <div key={l.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground">{l.itemName}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {l.prodDate}
                      {l.producedByName ? ` · 생산 ${l.producedByName}` : ""}
                      {l.discardedByName ? ` · 폐기 ${l.discardedByName}` : ""}
                    </div>
                    {reason(l.id)}
                    {l.memo && <p className="mt-1.5 text-xs text-muted-foreground">{l.memo}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-display tabular text-base font-semibold text-foreground">
                      {l.qty}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{l.unit}</span>
                    </div>
                    {(l.discardQty > 0 || l.discardedAt || l.discardedByName) ? <div className="text-[11px] text-muted-foreground">폐기 {l.discardQty}{l.unit}</div> : <small>폐기 미기록</small>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
}

function TabButton({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: any; label: string }) {
  return (
    <button
      aria-pressed={active} onClick={onClick}
      className={`flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm hover-elevate ${
        active ? "border-foreground text-foreground" : "text-muted-foreground"
      }`}
    >
      <Icon className="h-4 w-4" strokeWidth={1.5} />
      {label}
    </button>
  );
}
