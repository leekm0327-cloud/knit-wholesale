import { ReviewSelect, ReviewTools } from "./FinanceReview";
import { matchesSearch } from "@/components/AdminListTools";
import "./admin-finance.css";
import { AdminFold } from "@/components/AdminFold";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { errMsg, fmtDate, won } from "@/lib/format";
import type { FixedCostItem, Sector } from "@shared/schema";
import { SECTORS, SECTOR_LABEL, COST_TYPES, COST_TYPE_LABEL, type CostType } from "@shared/schema";
import type { CostItemsPlan } from "@shared/cost-items";
import { ListChecks, Trash2, Plus, Loader2 } from "lucide-react";

/** 많은 항목을 큰 묶음으로 합친다. 무엇이 어디로 가는지 먼저 보여 주고, 확인을 눌러야 바뀐다. */
function SlimItems() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const { data: d, isError, refetch } = useQuery<CostItemsPlan>({ queryKey: ["/api/admin/cost-items"], staleTime: 0 });
  if (isError) return <p role="alert">줄일 항목을 불러오지 못했습니다. <button onClick={() => void refetch()}>다시 조회</button></p>;
  if (!d) return <Skeleton className="mb-6 h-24 w-full" />;
  async function send(path: string, body: object, ask: string) {
    if (!confirm(ask)) return;
    setBusy(true);
    try {
      const res = await apiRequest("POST", "/api/admin/cost-items" + path, body);
      toast({ title: (await res.json()).message });
    } catch (e) {
      toast({ variant: "destructive", title: "바꾸지 못했습니다", description: errMsg(e) });
    } finally {
      await queryClient.invalidateQueries();
      setBusy(false);
    }
  }
  if (d.applied) return (
    <p className="mb-6 text-sm text-muted-foreground" data-testid="cost-items-applied">
      {fmtDate(d.applied.at)}에 비용 항목을 줄이고 지출 {d.applied.count}건을 새 항목으로 바꿨습니다.{" "}
      <button type="button" className="underline" disabled={busy} data-testid="button-cost-items-undo"
        onClick={() => void send("/undo/" + d.applied!.id, {}, "옛 항목으로 되돌릴까요?\n금액은 바뀌지 않습니다.")}>되돌리기</button>
    </p>
  );
  return (
    <Card className="mb-6 overflow-hidden" data-testid="cost-items-plan">
      <div className="border-b p-5">
        <h2 className="text-sm font-semibold text-foreground">비용 항목 줄이기 · {d.before}개 → {d.after}개</h2>
        <p className="mt-1 text-sm text-muted-foreground">{Number(d.from.slice(0, 4))}년 지출 {d.count}건 {won(d.amount)}과 자동 분류 규칙 {d.rules}곳을 새 항목으로 바꿉니다. 지난해 지출과 손익은 그대로입니다.</p>
      </div>
      <ul className="divide-y">
        {d.groups.map((g) => (
          <li key={g.name} className="px-5 py-3 text-sm">
            <span className="font-medium text-foreground">{g.name}</span>{!g.from.length && g.isNew && <span className="ml-2 text-xs text-muted-foreground">새 항목</span>}
            {g.costType === "none" && <span className="ml-2 text-xs text-muted-foreground">비용 아님</span>}
            {g.from.length > 0 && <span className="block text-xs text-muted-foreground">← {g.from.join(", ")}{g.count > 0 && ` · ${g.count}건 ${won(g.amount)}`}</span>}
          </li>
        ))}
        {d.kept.length > 0 && <li className="px-5 py-3 text-xs text-muted-foreground">그대로 두는 항목: {d.kept.join(", ")}</li>}
      </ul>
      <div className="border-t p-5">
        {d.blocked ? <p role="alert" className="text-sm">{d.blocked}</p> :
          <Button disabled={busy} data-testid="button-cost-items-apply"
            onClick={() => void send("/apply", { count: d.count, amount: d.amount }, `비용 항목을 ${d.after}개로 줄일까요?\n이 화면에서 되돌릴 수 있습니다.`)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{d.after}개로 줄이기
          </Button>}
      </div>
    </Card>
  );
}

export default function AdminFixedCostItems() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isOwner = (user as any)?.adminRole === "owner";
  const [term,setTerm] = useState("");
  const [scope,setScope] = useState("on");
  const [kind,setKind] = useState("");
  const { data: items, isLoading, isError, refetch } = useQuery<FixedCostItem[]>({
    queryKey: ["/api/admin/fixed-cost-items", { all: 1 }], enabled: isOwner,
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/admin/fixed-cost-items?includeInactive=true");
      return res.json();
    },
  });

  const [name, setName] = useState("");
  const [sector, setSector] = useState<Sector>("common");
  const [costType, setCostType] = useState<CostType>("sga");
  const [busy, setBusy] = useState(false);



  const shown = (items ?? []).filter(item=>
    (!kind || (item.costType ?? "sga")===kind) &&
    (!scope || (scope==="on" ? !!item.active : !item.active)) &&
    matchesSearch(term,[item.name, SECTOR_LABEL[(item.sector ?? "common") as Sector], COST_TYPE_LABEL[(item.costType ?? "sga") as CostType]]));
  if (!isOwner) {
    return (
      <AdminLayout>
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <p className="text-sm text-muted-foreground">사장님(Owner) 전용 메뉴입니다.</p>
        </div>
      </AdminLayout>
    );
  }

  async function add() {
    if (!name.trim()) {
      toast({ variant: "destructive", title: "항목명을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/fixed-cost-items", { name: name.trim(), sector, costType });
      toast({ title: "항목이 추가되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fixed-cost-items"] });
      setName("");
    } catch (e) {
      toast({ variant: "destructive", title: "추가 실패", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(item: FixedCostItem) {
    try {
      await apiRequest("PATCH", `/api/admin/fixed-cost-items/${item.id}`, {
        active: item.active ? 0 : 1,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fixed-cost-items"] });
    } catch (e) {
      toast({ variant: "destructive", title: "변경 실패", description: errMsg(e) });
    }
  }

  async function remove(item: FixedCostItem) {
    if (!confirm(`'${item.name}' 항목을 삭제할까요?`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/fixed-cost-items/${item.id}`);
      toast({ title: "항목이 삭제되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fixed-cost-items"] });
    } catch (e) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(e) });
    }
  }

  async function patchItem(item: any, patch: { sector?: string; costType?: string; vatIncluded?: number }) {
    try {
      await apiRequest("PATCH", `/api/admin/fixed-cost-items/${item.id}`, patch);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fixed-cost-items"] });
    } catch (e: any) {
      toast({ variant: "destructive", title: "변경 실패", description: e?.message ?? "" });
    }
  }

  return (
    <AdminLayout>
      <div className="admin-desk erp-page fin-page fin-fixed">
        <div className="eyebrow">Fixed cost items</div>
        <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">고정비 항목 관리</h1>
        <AdminFold id="AdminFixedCostItems.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">
          지출 입력 시 선택할 항목을 관리합니다. <strong className="text-foreground">비용 구분</strong>은 손익계산서에서 어디로 집계할지 정합니다 —
          매출원가·판매관리비는 영업이익에 반영되고, 영업외비용(이자 등)은 영업이익 아래에서 차감되며, ‘비용 아님’(부가세 납부·자산 취득 등)은 손익에서 제외됩니다. 손익은 <strong className="text-foreground">공급가액 기준</strong>이라, ‘부가세 포함’으로 표시된 항목은 집계 시 부가세를 뺀 금액으로 계산합니다.
        </p></AdminFold>

        <SlimItems />

        {/* 추가 폼 */}
        <details className="fin-fold"><summary>고정비 항목 추가</summary>
          <Card className="mb-6 p-5">
          <div className="fin-new-fixed">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="entry-fixed-name" className="text-xs">새 항목명</Label>
              <Input id="entry-fixed-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) add(); }}
                placeholder="예: 임대료"
                data-testid="input-item-name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-fixed-sector" className="text-xs">부문</Label>
              <select id="entry-fixed-sector"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={sector}
                onChange={(e) => setSector(e.target.value as Sector)}
                data-testid="select-item-sector"
              >
                {SECTORS.map((s) => (
                  <option key={s} value={s}>{SECTOR_LABEL[s]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-fixed-type" className="text-xs">비용 구분</Label>
              <select id="entry-fixed-type"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={costType}
                onChange={(e) => setCostType(e.target.value as CostType)}
                data-testid="select-item-costtype"
              >
                {COST_TYPES.map((c) => (
                  <option key={c} value={c}>{COST_TYPE_LABEL[c]}</option>
                ))}
              </select>
            </div>
            <Button onClick={add} disabled={busy} data-testid="button-add-item">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              추가
            </Button>
          </div>
        </Card>
        </details>

        {/* 목록 */}
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b p-5">
            <h2 className="text-sm font-semibold text-foreground">항목 목록 · {shown.length}개</h2>
          </div>
          <ReviewTools active={!!term || !!kind || scope!=="on"} reset={()=>{setTerm(""); setKind(""); setScope("on")}}>
            <input type="search" aria-label="고정비 항목 검색" placeholder="항목·부문·비용 구분 검색" value={term} onChange={e=>setTerm(e.target.value)}/>
            <ReviewSelect label="비용 구분 필터" value={kind} change={setKind}
              options={[["","비용 구분 전체"],...COST_TYPES.map(k=>[k,COST_TYPE_LABEL[k]] as const)]}/>
            <ReviewSelect label="고정비 사용 상태" value={scope} change={setScope}
              options={[["","사용 상태 전체"],["on","사용 중"],["off","비활성"]]}/>
          </ReviewTools>
          {isError ? <p role="alert">항목을 불러오지 못했습니다. <button onClick={()=>void refetch()}>다시 조회</button></p> : isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : !shown.length ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <ListChecks className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">{term||kind||scope!=="on"?"조건에 맞는 항목이 없습니다.":"등록된 항목이 없습니다."}</p>
            </div>
          ) : (
            <ul className="divide-y">
              {shown.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" data-testid={`row-item-${item.id}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{item.name}</span>
                    {!item.active && (
                      <Badge variant="secondary" className="text-[10px]">{item.mergedInto ? `${item.mergedInto}(으)로 합침` : "비활성"}</Badge>
                    )}
                    <select
                      className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
                      value={(item as any).sector ?? "common"}
                      onChange={(e) => patchItem(item, { sector: e.target.value })}
                      aria-label={item.name+" 기본 부문"} data-testid={`select-sector-${item.id}`}
                      title="기본 부문"
                    >
                      {SECTORS.map((s) => <option key={s} value={s}>{SECTOR_LABEL[s]}</option>)}
                    </select>
                    <select
                      className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
                      value={(item as any).costType ?? "sga"}
                      onChange={(e) => patchItem(item, { costType: e.target.value })}
                      aria-label={item.name+" 비용 구분"} data-testid={`select-costtype-${item.id}`}
                      title="비용 구분"
                    >
                      {COST_TYPES.map((c) => <option key={c} value={c}>{COST_TYPE_LABEL[c]}</option>)}
                    </select>
                    <select
                      className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
                      value={String((item as any).vatIncluded ?? 1)}
                      onChange={(e) => patchItem(item, { vatIncluded: Number(e.target.value) })}
                      aria-label={item.name+" 부가세"} data-testid={`select-vat-${item.id}`}
                      title="입력 금액의 부가세 포함 여부 (손익은 공급가액 기준으로 집계)"
                    >
                      <option value="1">부가세 포함</option>
                      <option value="0">부가세 없음</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => toggleActive(item)} data-testid={`button-toggle-item-${item.id}`}>
                      {item.active ? "비활성화" : "활성화"}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => remove(item)} aria-label="삭제" data-testid={`button-delete-item-${item.id}`}>
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
}
