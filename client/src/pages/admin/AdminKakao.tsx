import { FindRows } from "@/components/AdminDeskTools";
import { matchesSearch } from "@/components/AdminListTools";
import "./admin-finance.css";
import { AdminFold } from "@/components/AdminFold";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, errMsg } from "@/lib/format";
import { MessageCircle, Loader2, LogIn, Send } from "lucide-react";

type KakaoStatus = {
  configured: boolean;
  linked: boolean;
  healthy: boolean;
  note: string;
  accessTokenExpiresAt: number;
  refreshTokenExpiresAt: number;
  updatedAt: number;
};

type KakaoLog = { action: string; summary: string; createdAt: number };

export default function AdminKakao() {
  const [search,setSearch] = useState("");
  const [failOnly,setFailOnly] = useState(false);
  const { user } = useAuth();
  const { toast } = useToast();
  const isOwner = (user as any)?.adminRole === "owner";
  const [testing, setTesting] = useState(false);

  // 콜백 복귀 시 화면이 마운트되며 아래 쿼리로 최신 연동 상태를 다시 조회한다.
  // (서버 콜백은 쿼리 없이 `/#/admin/kakao` 로만 리다이렉트하므로 별도 파라미터 파싱 불필요)
  const { data: status, isLoading, isError, refetch } = useQuery<KakaoStatus>({
    queryKey: ["/api/admin/kakao/status"],
    enabled: isOwner,
  });

  // 발송 시도 기록 — 왜 안 왔는지는 여기에 남는다
  const { data: logData, isError: logsError, isLoading: logsLoading, refetch: refetchLogs } = useQuery<{ logs: KakaoLog[] }>({
    queryKey: ["/api/admin/kakao/logs"],
    enabled: isOwner,
  });

  if (!isOwner) {
    return (
      <AdminLayout>
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <p className="text-sm text-muted-foreground">사장님(Owner) 전용 메뉴입니다.</p>
        </div>
      </AdminLayout>
    );
  }

  async function sendTest() {
    setTesting(true);
    try {
      const res = await apiRequest("POST", "/api/admin/kakao/test", {});
      const data = await res.json();
      if (data.ok) {
        toast({ title: "테스트 발송 완료", description: "카카오톡을 확인해 주세요." });
      } else {
        toast({
          variant: "destructive",
          title: "테스트 발송 실패",
          description: (data as any).error || "원인을 확인할 수 없습니다.",
        });
      }
      refetchLogs();
    } catch (e) {
      toast({ variant: "destructive", title: "테스트 발송 실패", description: errMsg(e) });
    } finally {
      setTesting(false);
    }
  }

  const logRows = (logData?.logs ?? []).filter(log=>(!failOnly || log.action !== "kakao.ok") &&
    matchesSearch(search,[fmtDateTime(log.createdAt),log.summary,log.action==="kakao.ok"?"성공":"실패"]));
  return (
    <AdminLayout>
      <div className="admin-desk erp-page fin-page fin-kakao">
        <div className="eyebrow">Kakao</div>
        <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">카카오톡 알림 연동</h1>
        <AdminFold id="AdminKakao.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">
          샘플/승인, 새 도매 주문 등 주요 이벤트를 사장님 본인 카카오톡("나에게 보내기")으로 받습니다.
        </p></AdminFold>

        {isError ? <p role="alert">연동 정보를 불러오지 못했습니다. <button onClick={()=>void refetch()}>다시 조회</button></p> : isLoading || !status ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <Card className="p-5">
            {/* 상태 표시 */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <MessageCircle className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-semibold text-foreground">연동 상태</span>
              {!status.configured ? (
                <Badge variant="secondary">환경변수 미설정</Badge>
              ) : status.linked && status.healthy ? (
                <Badge className="bg-emerald-600 text-white hover:bg-emerald-600" data-testid="badge-kakao-linked">연동됨</Badge>
              ) : status.linked ? (
                <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive" data-testid="badge-kakao-expired">재연결 필요</Badge>
              ) : (
                <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive" data-testid="badge-kakao-unlinked">미연동</Badge>
              )}
            </div>

            {!status.configured ? (
              <p className="mb-4 text-sm text-muted-foreground">
                서버에 카카오 환경변수(KAKAO_REST_API_KEY, KAKAO_CLIENT_SECRET, KAKAO_REDIRECT_URI)가 설정되어야 연동할 수 있습니다.
              </p>
            ) : (
              <div className="mb-4 space-y-1.5 text-sm text-muted-foreground">
                {status.linked && (
                  <>
                    <p>접속 권한 만료일  <span className="text-foreground">{status.accessTokenExpiresAt ? fmtDateTime(status.accessTokenExpiresAt) : "-"}</span></p>
                    <p>갱신 권한 만료일  <span className="text-foreground">{status.refreshTokenExpiresAt ? fmtDateTime(status.refreshTokenExpiresAt) : "-"}</span></p>
                    <p>마지막 갱신일  <span className="text-foreground">{status.updatedAt ? fmtDateTime(status.updatedAt) : "-"}</span></p>
                    {status.note && (
                      <p className={status.healthy ? "text-foreground" : "font-semibold text-destructive"} data-testid="text-kakao-note">
                        {status.note}
                      </p>
                    )}
                  </>
                )}
                {!status.linked && (
                  <p>아직 연동되지 않았습니다. 아래 버튼으로 카카오 로그인 후 알림을 활성화하세요.</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => { window.location.href = "/oauth/kakao/login"; }}
                disabled={!status.configured}
                data-testid="button-kakao-login"
              >
                <LogIn className="mr-1.5 h-4 w-4" />
                {status.linked ? "카카오 재연동" : "카카오 로그인하여 연동"}
              </Button>
              <Button
                variant="outline"
                onClick={sendTest}
                disabled={!status.linked || testing}
                data-testid="button-kakao-test"
              >
                {testing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                테스트 발송
              </Button>
            </div>
          </Card>
        )}

        {/* 발송 시도 기록 — 실패는 여기에 이유와 함께 남는다 */}
        {isOwner && (
          <Card className="mt-5 overflow-hidden">
            <div className="border-b p-5">
              <div className="fin-bar"><h2>최근 발송 시도</h2>
                <label><input type="checkbox" checked={failOnly} onChange={e=>setFailOnly(e.target.checked)}/> 실패만 보기</label>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                성공은 카카오까지 전달된 상태입니다. 알림이 보이지 않으면 카카오톡의
                <span className="font-semibold text-foreground"> '나와의 채팅' </span>
                방을 확인해 주세요. 연동한 계정이 평소 쓰시는 계정이 맞는지도 함께 보시면 좋습니다.
              </p>
            </div>
            {!logsError && !logsLoading && !!logData?.logs.length && <FindRows label="카카오 발송 검색"
              placeholder="일시·성공·실패·내용" value={search} change={setSearch} count={logRows.length}
              active={failOnly} reset={()=>{setSearch("");setFailOnly(false)}}/>}
            {logsError ? <p role="alert">발송 기록을 불러오지 못했습니다. <button onClick={()=>void refetchLogs()}>다시 조회</button></p>
            : logsLoading ? <p role="status">발송 기록 조회 중…</p> : logRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {search.trim() ? "검색 결과가 없습니다." : failOnly ? "최근 기록에 실패한 건이 없습니다." : "아직 발송 시도 기록이 없습니다."}
              </p>
            ) : (
              <div className="divide-y">
                {logRows.map((l, i) => (
                  <div key={i} className="px-5 py-2.5 text-xs" data-testid={`kakao-log-${i}`}>
                    <span className="font-display mr-2 text-muted-foreground">{fmtDateTime(l.createdAt)}</span>
                    <span className={l.action === "kakao.ok" ? "text-emerald-700" : "text-destructive"}>{l.action==="kakao.ok"?"성공":"실패"} · {l.summary}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
