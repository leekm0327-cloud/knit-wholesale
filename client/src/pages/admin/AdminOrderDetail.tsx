import "./admin-sales.css";
import { OrderPurchaseCheck } from "@/components/OrderPurchaseCheck";
import {OrderProgressSummary} from '@/components/OrderProgressSummary';
import {BeanHandoffPanel, useBeanHandoff} from '@/components/BeanFlow';
import { adminOrderReviewKey, adminOrderState, orderConfirmDescription, orderItems, orderShop, orderViewHref, readOrderView } from "@/lib/admin-order-view";
import "./admin-order-ux.css";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import RoasteryDispatch from "@/components/RoasteryDispatch";
import "../roastery-shipping.css";
import { CustomerShipping } from "@/components/CustomerShipping";
import { normalizeOrderTracking, type CustomerShipping as Shipping } from "@shared/shipping";
import type { DispatchSummary } from "@shared/roastery-dispatch";
import { Invoice } from "@/components/Invoice";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { OrderItemsEditor } from "@/components/OrderItemsEditor";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { orderToKakaoText } from "@/lib/kakaoFormat";
import { isDirectShip } from "@shared/direct-ship";
import type { Order } from "@shared/schema";
import { ArrowLeft, Printer, Loader2, CheckCircle2, RotateCcw, Link2, ScrollText, Pencil, XCircle, Copy } from "lucide-react";

// epoch(ms) → "YYYY-MM-DD" (date input 기본값용)
function toDateInputValue(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function AdminOrderDetail() {
  const [, params] = useRoute("/admin/orders/:id");
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const id = params?.id;
  const handoff = useBeanHandoff(id);
  const job = handoff.data?.job;

  const { data: order, isLoading, isError, refetch } = useQuery<Order & { packageName?: string; dispatch?: DispatchSummary | null; shipping?: Shipping | null }>({
    queryKey: ["/api/orders", id],
    enabled: !!id,
    staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always',
  });

  const [trackingNo, setTrackingNo] = useState("");
  const [adminMemo, setAdminMemo] = useState("");
  const [ecountDate, setEcountDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<Order|null>(null);
  const [checkingStatus,setCheckingStatus]=useState(false);
  const checkStatusLock=useRef(false);
  const savingLock = useRef(false);
  const [returnList] = useState(() => {
    if (new URLSearchParams(window.location.search).get("fromOrderList") !== "1") return null;
    const back = new URL(orderViewHref(readOrderView(window.location.search)), window.location.href);
    if (id && /^\d+$/.test(id)) back.searchParams.set("returnOrder", id);
    return back.href;
  });
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // A-3: 처리완료 처리 시 공장(클라리멘토) 자동발주 여부 (기본 ON)
  const [autoPurchase, setAutoPurchase] = useState(true);
  // #4 카톡 복사 실패(클립보드 권한 없음) 시 수동 복사용 다이얼로그
  const [kakaoFallback, setKakaoFallback] = useState<string | null>(null);

  // #4 주문 내용을 카카오톡 발주 형식으로 클립보드에 복사
  async function copyKakao(text: string) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        // 비보안 컨텍스트 폴백: 임시 textarea로 execCommand 복사 시도
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("execCommand 실패");
      }
      toast({ title: "카톡 발주 형식 복사 완료", description: "공장 카카오톡에 붙여넣기 하세요." });
    } catch {
      // 복사 실패 시 수동 복사용 다이얼로그 노출
      setKakaoFallback(text);
      toast({ title: "자동 복사 실패", description: "표시된 내용을 수동으로 복사해 주세요.", variant: "destructive" });
    }
  }

  async function doCancel() {
    if (!id) return;
    setCancelling(true);
    try {
      await apiRequest("POST", `/api/admin/orders/${id}/cancel`, {});
      void queryClient.invalidateQueries({queryKey:["/api/admin/bean-flow"]});
      queryClient.invalidateQueries({ queryKey: ["/api/orders", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      toast({ title: "주문이 취소되었습니다." });
      setConfirmCancel(false);
    } catch (err: any) {
      toast({ title: "취소 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setCancelling(false);
    }
  }



  useEffect(() => {
    if (order) setTrackingNo(order.trackingNo);
  }, [order?.id, order?.trackingNo]);
  useEffect(() => {
    if (order) setAdminMemo(order.adminMemo);
  }, [order?.id, order?.adminMemo]);
  useEffect(() => {
    if (order) setEcountDate(order.ecountDate || toDateInputValue(order.createdAt));
  }, [order?.id, order?.ecountDate, order?.createdAt]);
  useEffect(() => {
    if (job?.confirmedAt && order?.status === 'pending') {
      void refetch();
      void queryClient.invalidateQueries({queryKey:["/api/admin/orders"]});
    }
  }, [job?.confirmedAt, order?.status, refetch]);

  async function patch(body: any, msg: string): Promise<void> {
    if (savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    try {
      const response = await apiRequest("PATCH", `/api/admin/orders/${id}`, body);
      const updated: Order = await response.json();
      void queryClient.invalidateQueries({queryKey:["/api/admin/bean-flow"]});
      queryClient.invalidateQueries({ queryKey: ["/api/orders", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      if (body.status) void queryClient.invalidateQueries({ queryKey: ["/api/admin/operations/tasks"] });
      toast({ title: msg, description: body.status === "pending" ? "이미 등록되거나 발송된 내역은 그대로입니다." : body.status === "done" && !body.skipAutoPurchase ? updated.autoPurchaseId ? "공장 발주 기록이 연결되어 있습니다." : "연결된 공장 발주가 없습니다. 아래에서 발주 대상을 확인하세요." : undefined });
    } catch (err: any) {
      toast({ title: "저장 결과를 확인하지 못했습니다.", description: errMsg(err), variant: "destructive" });
      if (body.status) void refetch();
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }

  let lines: { name: string; qty: number; category?: string }[] = [];
  try { lines = JSON.parse(order?.items ?? "[]"); } catch { /* 품목은 아래 명세서에서 확인한다 */ }
  const directItems = lines.filter(i => isDirectShip(i) && i.qty > 0);
  const hasRoasteryItems = lines.some(i => !isDirectShip(i));

  return (
    <AdminLayout>
      <div className="flow-page admin-order-detail mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="no-print order-utilities">
          <button
            onClick={() => returnList ? window.location.assign(returnList) : navigate("/admin")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            data-testid="link-back-dashboard"
          >
            <ArrowLeft className="h-4 w-4" /> {returnList ? "이전 주문 목록" : "운영 홈"}
          </button>
          <Button variant="outline" onClick={() => window.print()} data-testid="button-print">
            <Printer className="mr-1.5 h-4 w-4" /> 거래명세서 인쇄/PDF
          </Button>
        </div>

        {isError ? <div className="p-5" role="alert">주문을 불러오지 못했습니다. <Button variant="outline" onClick={() => refetch()}>다시 시도</Button></div> : isLoading || !order ? (
          <Skeleton className="h-[600px] w-full rounded-none" />
        ) : (
          <>
            <OrderProgressSummary key={order.id} order={order}/>
            {handoff.isError ? <button className="no-print underline text-sm" onClick={()=>handoff.refetch()}>발주문 다시 불러오기</button>
              : job && <BeanHandoffPanel key={job.id} job={job} copy={copyKakao}/>}
            <nav className="flow-links no-print" aria-label="주문 상세 바로가기">
              <button type="button" onClick={()=>document.getElementById("flow-shipping")?.focus()}>출고·송장 ↓</button>
              <a href="#/admin/roastery-shipping/review">송장 검토 목록</a>
            </nav>
            {order.customerId > 0 && (
              <nav className="sales-tabs no-print" aria-label="주문 거래처 바로가기">
                <a href={`#/admin/customers/${order.customerId}/overview`}>거래처 정보·주문 이력</a>
                <a href={`#/admin/chat/${order.customerId}`}>거래처 채팅</a>
              </nav>
            )}
            <AlertDialog open={!!confirmStatus} onOpenChange={open => { if (!open && !savingLock.current && !checkStatusLock.current) setConfirmStatus(null); }}>
              {confirmStatus&&<AlertDialogContent className="admin-panel admin-order-confirm" onCloseAutoFocus={e=>{e.preventDefault();document.querySelector<HTMLButtonElement>('[data-testid="button-toggle-status"]')?.focus();}}>
                <AlertDialogHeader className="panel-head"><AlertDialogTitle>{confirmStatus.status === "pending" ? "이 주문의 접수를 확정할까요?" : "접수 확정을 되돌릴까요?"}</AlertDialogTitle><AlertDialogDescription>{orderConfirmDescription(confirmStatus,autoPurchase)}</AlertDialogDescription></AlertDialogHeader>
                <div className="admin-order-receipt"><strong>{orderShop(confirmStatus) || "거래처 정보 없음"}</strong><span>{confirmStatus.orderNo}</span><ul>{orderItems(confirmStatus).map((item,index)=><li key={index}>{item.name} <b>× {item.qty}</b></li>)}</ul>{confirmStatus.note && <p>거래처 요청: {confirmStatus.note}</p>}{confirmStatus.quickRequest===1&&<p>퀵 배송 요청</p>}{confirmStatus.desiredDate&&<p>희망 납품일 {confirmStatus.desiredDate}</p>}</div>
                <AlertDialogFooter className="panel-actions"><AlertDialogCancel disabled={saving||checkingStatus}>닫기</AlertDialogCancel><Button disabled={saving||checkingStatus} onClick={async () => {
                  if(checkStatusLock.current||savingLock.current)return;
                  checkStatusLock.current=true;setCheckingStatus(true);
                  try {
                    const refreshed=await refetch();
                    if(refreshed.isError||!refreshed.data||adminOrderReviewKey(refreshed.data)!==adminOrderReviewKey(confirmStatus)){
                      toast({variant:"destructive",title:refreshed.isError?"최신 주문을 확인하지 못했습니다.":"주문 검토 내용이 바뀌었습니다.",description:"품목과 상태를 다시 검토해 주세요."});
                      return;
                    }
                    const confirming=confirmStatus.status==="pending";
                    await patch(confirming ? { status: "done", skipAutoPurchase: !autoPurchase } : { status: "pending" }, confirming ? "주문 접수를 확정했습니다." : "주문을 확정 대기로 돌렸습니다.");
                  } finally {checkStatusLock.current=false;setCheckingStatus(false);setConfirmStatus(null);}
                }}>{saving||checkingStatus ? "확인 중…" : confirmStatus.status === "pending" ? "주문 접수 확정" : "확정 되돌리기"}</Button></AlertDialogFooter>
              </AlertDialogContent>}
            </AlertDialog>
            <OrderPurchaseCheck orderId={order.id} version={JSON.stringify([order.items,(order as any).ecountDate,order.status])}/>
            {/* 관리 패널 */}
            <Card id="order-management" tabIndex={-1} className="no-print mb-6 scroll-mt-4 p-5">
              <div className="order-management-head">
                <h2 className="text-sm font-semibold text-foreground">주문 관리</h2>
                <div className="order-flags">
                  {(order as any).desiredDate && (
                    <Badge variant="outline" className="border-foreground text-foreground" data-testid="badge-desired-date">
                      희망 {String((order as any).desiredDate).slice(5).replace("-", "/")}
                    </Badge>
                  )}
                  {(order as any).quickRequest === 1 && (
                    <Badge className="order-flag-alert" data-testid="badge-quick-request">
                      퀵 요청
                    </Badge>
                  )}
                  {order.packageName && (
                    <Badge className="order-flag-alert" data-testid="badge-package">전용 패키지 · {order.packageName}</Badge>
                  )}
                  {(order as any).isSample === 1 && (
                    <Badge variant="outline" data-testid="badge-sample">
                      샘플
                    </Badge>
                  )}
                  {order.status === "cancelled" ? (
                    <Badge className="bg-gray-200 text-gray-500 hover:bg-gray-200">취소됨</Badge>
                  ) : order.status === "done" ? (
                    <Badge variant="secondary">{adminOrderState(order)}</Badge>
                  ) : (
                    <Badge className="order-flag-alert">{adminOrderState(order)}</Badge>
                  )}
                </div>
              </div>

              <div className="order-management-actions">
                <Button
                  variant={order.status === "pending" ? "default" : "outline"}
                  onClick={() => setConfirmStatus(order)}
                  disabled={saving || order.status === "cancelled"}
                  data-testid="button-toggle-status"
                >
                  {order.status === "pending" ? (
                    <><CheckCircle2 className="mr-1.5 h-4 w-4" /> 주문 접수 확정</>
                  ) : (
                    <><RotateCcw className="mr-1.5 h-4 w-4" /> 접수 확정 되돌리기</>
                  )}
                </Button>
                {/* #4 카톡 발주 형식 수동 복사 */}
                {handoff.data?.job===null && !handoff.isError && <Button
                  variant="outline"
                  onClick={() => copyKakao(orderToKakaoText(order))}
                  disabled={order.status === "cancelled" || (directItems.length > 0 && !hasRoasteryItems)}
                  data-testid="button-copy-kakao"
                >
                  <Copy className="mr-1.5 h-4 w-4" /> 카톡 형식 복사
                </Button>}
                <Button
                  variant="outline"
                  onClick={() => setEditing((v) => !v)}
                  disabled={order.status === "cancelled"}
                  data-testid="button-edit-order"
                >
                  <Pencil className="mr-1.5 h-4 w-4" /> 주문 수정
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setConfirmCancel(true)}
                  disabled={order.status === "cancelled"}
                  data-testid="button-cancel-order"
                >
                  <XCircle className="mr-1.5 h-4 w-4" /> 주문 취소
                </Button>
              </div>

              {/* A-3: 접수 확정 시 공장 자동발주 시도 옵션 (미처리 주문에만 노출) */}
              {order.status === "pending" && (
                <div className="mb-4 space-y-1">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={autoPurchase}
                      onChange={(e) => setAutoPurchase(e.target.checked)}
                      className="h-4 w-4 accent-foreground"
                      data-testid="checkbox-auto-purchase"
                    />
                    접수 확정 시 공장 자동발주 시도
                  </label>
                  <p className="pl-6 text-[11px] leading-relaxed text-muted-foreground">
                    조건이 맞는 원두 품목만 대표 공급처(클라리멘토) 발주 기록에 자동 등록됩니다. 실제 인계나 알림 수신 여부와는 별개입니다.
                  </p>
                </div>
              )}

              {editing && (
                <div className="mb-4">
                  <OrderItemsEditor
                    order={order}
                    mode="admin"
                    onDone={() => setEditing(false)}
                    onCancel={() => setEditing(false)}
                  />
                </div>
              )}

              <div className="order-edit-line mb-4">
                <div className="space-y-1.5">
                  <Label htmlFor="order-date" className="text-xs">
                    주문 일자 <span className="font-normal text-muted-foreground">(거래명세서에 표시되는 날짜)</span>
                  </Label>
                  <Input id="order-date" type="date" value={ecountDate} onChange={(e) => setEcountDate(e.target.value)} data-testid="input-ecount-date" />
                </div>
                <div className="flex items-end">
                  <Button variant="outline" onClick={() => patch({ ecountDate }, "주문 일자 저장됨")} disabled={saving} data-testid="button-save-ecount-date">
                    날짜 저장
                  </Button>
                </div>
              </div>

              <div id="flow-shipping" tabIndex={-1}>
              {directItems.length > 0 && <p className="mb-3 text-sm break-keep" data-testid="text-direct-ship">
                <b>니트커피에서 직접 발송</b> · {directItems.map(i => `${i.name} ${i.qty}개`).join(", ")}
                <span className="block text-muted-foreground">{hasRoasteryItems ? "나머지 품목은 클라리멘토 출고 목록에 있습니다. 잎차 송장은 클라리멘토가 출고 완료로 넣기 전에 아래에서 부분출고로 등록해 주세요." : "클라리멘토 출고 목록에는 나오지 않습니다."}</span>
              </p>}
              {order.dispatch && (order.dispatch.status === 'partial' || order.dispatch.status === 'open') && !order.trackingNo ? (
                <section className="order-dispatch-editor space-y-2" aria-label="주문 출고">
                  <Label className="text-xs">출고 · 송장번호</Label>
                  <CustomerShipping shipping={order.shipping}/>
                  <RoasteryDispatch key={order.dispatch.revision} dispatch={order.dispatch} disabled={saving} orderNo={order.orderNo}
                    initialTracking="" initialCarrier="CJ" singlePending={false} singleHasCarrier={false}
                    onSaveSingle={(_carrier, number) => patch({ trackingNo: number }, "송장번호 저장됨")}
                    onSave={async input => {
                      try {
                        await apiRequest("POST", `/api/admin/roastery-shipping/${order.id}/consignments`, input);
                      } catch (err) {
                        const status = Number(err instanceof Error && err.message.match(/^\d{3}/)?.[0]);
                        if (status === 409) await queryClient.invalidateQueries({queryKey:["/api/orders", id]});
                        throw Object.assign(new Error(errMsg(err)), {status});
                      }
                      await queryClient.invalidateQueries({queryKey:["/api/orders", id]});
                      queryClient.invalidateQueries({queryKey:["/api/admin/orders"]});
                      queryClient.invalidateQueries({queryKey:["/api/admin/stats"]});
                    }}/>
                </section>
              ) : order.dispatch && !order.trackingNo && order.shipping ? (
                <CustomerShipping shipping={order.shipping}/>
              ) : (
                <div className="order-edit-line">
                  <div className="space-y-1.5">
                    <Label htmlFor="order-tracking" className="text-xs">송장번호</Label>
                    <Input id="order-tracking" value={trackingNo} onChange={(e) => setTrackingNo(normalizeOrderTracking(e.target.value))} placeholder="예: 1234-5678-9012" data-testid="input-tracking" />
                  </div>
                  <div className="flex items-end">
                    <Button variant="outline" onClick={() => patch({ trackingNo }, "송장번호 저장됨")} disabled={saving} data-testid="button-save-tracking">
                      송장 저장
                    </Button>
                  </div>
                </div>
              )}
              </div>



              <div className="mt-4 space-y-1.5">
                <Label htmlFor="order-admin-memo" className="text-xs">관리자 메모</Label>
                <Textarea id="order-admin-memo" value={adminMemo} onChange={(e) => setAdminMemo(e.target.value)} rows={2} placeholder="내부 메모" data-testid="input-memo" />
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" onClick={() => patch({ adminMemo }, "메모 저장됨")} disabled={saving} data-testid="button-save-memo">
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    메모 저장
                  </Button>
                </div>
              </div>
            </Card>

            {/* 인보이스 동일 뷰 */}
            <div className={`print-area ${order.status === "cancelled" ? "opacity-60 grayscale" : ""}`}>
              <Invoice order={order} />
            </div>
          </>
        )}
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent className="admin-panel">
          <AlertDialogHeader className="panel-head">
            <AlertDialogTitle>주문을 취소하시겠습니까?</AlertDialogTitle>
            <AlertDialogDescription>
              이 주문을 취소하면 되돌릴 수 없습니다. 확정된 공장 발주, 등록된 송장, 발송된 안내는 별도로 확인해 주세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="panel-actions">
            <AlertDialogCancel data-testid="button-cancel-dialog-close">닫기</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                doCancel();
              }}
              disabled={cancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-cancel"
            >
              {cancelling && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              주문 취소
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* #4 클립보드 자동 복사 실패 시 수동 복사용 다이얼로그 */}
      <AlertDialog open={kakaoFallback !== null} onOpenChange={(o) => !o && setKakaoFallback(null)}>
        <AlertDialogContent className="admin-panel">
          <AlertDialogHeader className="panel-head">
            <AlertDialogTitle>카톡 발주 형식</AlertDialogTitle>
            <AlertDialogDescription>
              자동 복사가 차단되었습니다. 아래 내용을 선택해 직접 복사해 주세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            readOnly
            value={kakaoFallback ?? ""}
            rows={8}
            className="font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="textarea-kakao-fallback"
          />
          <AlertDialogFooter className="panel-actions">
            <AlertDialogCancel data-testid="button-kakao-fallback-close">닫기</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
