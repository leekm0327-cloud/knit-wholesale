import { PartnerFind } from "@/components/PartnerFind";
import "@/components/admin-records.css";
import { ListRetry, matchesSearch, ResetFilters } from "@/components/AdminListTools";
import "./admin-sales.css";
import { AdminFold } from "@/components/AdminFold";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ensureChatNotifyPermission } from "@/hooks/use-chat-alert";
import type { ChatThread, ChatMessage } from "@shared/schema";
import { ArrowLeft, MessageSquare, Send, Trash2 } from "lucide-react";

interface ThreadsResponse {
  threads: ChatThread[];
  unread: number;
}
interface MessagesResponse {
  customer: { id: number; businessName: string; managerName: string };
  messages: ChatMessage[];
}

function fmtTime(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit" }) + " " +
    d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
}

export default function AdminChat() {
  const [, navigate] = useLocation();
  const [, params] = useRoute("/admin/chat/:customerId");
  const selectedId = params ? Number(params.customerId) : 0;

  useEffect(() => { ensureChatNotifyPermission(); }, []);

  const { data: threadsData, isLoading: threadsLoading, isError: threadsError, refetch: reloadThreads } = useQuery<ThreadsResponse>({
    queryKey: ["/api/admin/chat/threads"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/chat/threads")).json(),
    refetchInterval: 15000,
  });
  const [term, setTerm] = useState("");
  const [unread, setUnread] = useState(false);
  const threads = threadsData?.threads ?? [];
  const visible = threads.filter(t => (!unread || t.unread > 0) &&
    matchesSearch(term, [t.businessName, t.lastBody]));
  const { toast } = useToast();

  async function removeThread(customerId: number, name: string) {
    if (!confirm(`'${name}'와의 대화를 삭제할까요?\n주고받은 메시지가 모두 삭제되며 되돌릴 수 없습니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/chat/${customerId}`);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/threads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/unread-count"] });
      if (selectedId === customerId) navigate("/admin/chat");
      toast({ title: "대화를 삭제했습니다." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "삭제 실패", description: e?.message ?? "" });
    }
  }

  return (
    <AdminLayout>
      <div className="erp-page sales-page sales-chat work-list" data-reading={!!selectedId}>
        <div className="eyebrow">Chat</div>
        <h1 className="font-display mb-1 mt-1 text-xl font-semibold text-foreground">거래처 채팅</h1>
        <AdminFold id="AdminChat.tsx-intro-0"><p className="mb-6 text-sm text-muted-foreground">거래처와 1:1로 메시지를 주고받습니다. 거래처가 보낸 메시지는 알림센터에도 표시됩니다.</p></AdminFold>

        <div className="grid gap-4 lg:grid-cols-[310px_minmax(0,1fr)]">
          {/* 스레드 목록 — 모바일에선 대화 선택 시 숨김 */}
          <Card className={`overflow-hidden ${selectedId ? "hidden lg:block" : ""}`}>
            <div className="border-b p-4">
              <h2 className="text-sm font-semibold text-foreground">대화 목록</h2>
              <div className="sales-tools">
                <input type="search" aria-label="상호·마지막 메시지" placeholder="상호·마지막 메시지" value={term} onChange={e => setTerm(e.target.value)} />
                <button type="button" aria-pressed={unread} onClick={() => setUnread(!unread)}>안 읽음 {threadsData && threads.filter(t => t.unread > 0).length}</button>
                <ResetFilters active={!!term || unread} reset={() => { setTerm(""); setUnread(false); }} />
          {threadsData && <small aria-live="polite">{visible.length}개 대화</small>}
              </div>
            </div>
            {threadsLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : threadsError ? <ListRetry subject="대화 목록" retry={reloadThreads} /> : threads.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <MessageSquare className="h-8 w-8 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">아직 대화가 없습니다.</p>
                <p className="text-xs text-muted-foreground">거래처 관리에서 대화를 시작할 수 있습니다.</p>
              </div>
            ) : (
              <div className="max-h-[70vh] divide-y overflow-y-auto">
                {!visible.length && <p className="sales-empty">조건에 맞는 대화가 없습니다.</p>}
                {visible.map((t) => (
                  <div
                    key={t.customerId} data-selected={t.customerId === selectedId}
                    className="flex items-center"
                  >
                    <button
                      onClick={() => navigate(`/admin/chat/${t.customerId}`)}
                      data-testid={`thread-${t.customerId}`}
                      className="flex min-w-0 flex-1 flex-col gap-0.5 p-3.5 text-left hover-elevate"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">{t.businessName}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">{fmtTime(t.lastAt)}</span>
                      </div>
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-xs text-muted-foreground">
                          {t.lastSender === "admin" ? "나: " : ""}{t.lastBody}
                        </span>
                        {t.unread > 0 && (
                          <span className="work-unread">
                            {t.unread}
                          </span>
                        )}
                      </div>
                    </button>
                    <button
                      onClick={() => removeThread(t.customerId, t.businessName)}
                      title="대화 삭제"
                      aria-label={`${t.businessName} 대화 삭제`}
                      data-testid={`delete-thread-${t.customerId}`}
                      className="mr-2 shrink-0 rounded p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* 대화창 */}
          <div className={selectedId ? "" : "hidden lg:block"}>
            {selectedId ? (
              <Conversation customerId={selectedId} threadName={threads.find(t => t.customerId === selectedId)?.businessName} onBack={() => navigate("/admin/chat")} />
            ) : (
              <Card className="flex h-[400px] flex-col items-center justify-center gap-2 text-center">
                <MessageSquare className="h-9 w-9 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">왼쪽에서 대화를 선택하세요.</p>
              </Card>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

function Conversation({ customerId, threadName, onBack }: { customerId: number; threadName?: string; onBack: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false); // 중복 전송(한글 IME Enter 이중 발생 등) 방지

  const { data, isLoading, isError, refetch } = useQuery<MessagesResponse>({
    queryKey: ["/api/admin/chat", customerId],
    queryFn: async () => (await apiRequest("GET", `/api/admin/chat/${customerId}`)).json(),
    refetchInterval: 10000,
  });
  const messages = data?.messages ?? [];
  const customerName = data?.customer.businessName || threadName;

  useEffect(() => {
    // 관리자가 열면 목록의 미읽음 배지도 갱신
    queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/threads"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/unread-count"] });
  }, [customerId, data]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length]);

  const send = useMutation({
    mutationFn: async (body: string) => (await apiRequest("POST", `/api/admin/chat/${customerId}`, { body })).json(),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat", customerId] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/threads"] });
    },
    onError: (e: any) => toast({ title: "전송 실패", description: e?.message ?? "", variant: "destructive" }),
  });

  const onSend = () => {
    const body = text.trim();
    if (!body || sendingRef.current) return;
    sendingRef.current = true;
    send.mutate(body, { onSettled: () => { sendingRef.current = false; } });
  };

  async function removeThread() {
    const name = customerName ?? "이 거래처";
    if (!confirm(`'${name}'와의 대화를 삭제할까요?\n주고받은 메시지가 모두 삭제되며 되돌릴 수 없습니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/chat/${customerId}`);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/threads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/unread-count"] });
      toast({ title: "대화를 삭제했습니다." });
      onBack();
    } catch (e: any) {
      toast({ variant: "destructive", title: "삭제 실패", description: e?.message ?? "" });
    }
  }

  async function removeMessage(id: number) {
    if (!confirm("이 메시지를 삭제할까요?")) return;
    try {
      await apiRequest("DELETE", `/api/admin/chat/${customerId}/message/${id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat", customerId] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/threads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/chat/unread-count"] });
    } catch (e: any) {
      toast({ variant: "destructive", title: "삭제 실패", description: e?.message ?? "" });
    }
  }

  return (
    <Card className="work-conversation flex flex-col overflow-hidden">
      {/* 헤더 */}
      <div className="flex items-center gap-2 border-b p-4">
        <button onClick={onBack} className="text-muted-foreground hover:text-foreground lg:hidden" aria-label="뒤로">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{customerName || (isLoading ? "불러오는 중…" : "거래처 대화")}</div>
          <div className="truncate text-xs text-muted-foreground">{data?.customer.managerName}</div>
        </div>
        {data && <a href={`#/admin/customers/${customerId}/overview`} className="sales-link shrink-0">거래처 정보</a>}
        <button
          onClick={removeThread}
          aria-label="대화 전체 삭제" title="대화 전체 삭제" disabled={!customerName}
          data-testid="button-delete-thread"
          className="ml-auto shrink-0 rounded p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <PartnerFind key={customerId} compact label="현재 대화 검색" placeholder="메시지·보낸 사람·날짜 찾기"
        rows={messages.map(m => ({
          id: "thread-msg-" + m.id,
          fields: [m.body, fmtTime(m.createdAt), m.sender === "admin" ? "니트커피" : customerName],
        }))} />
      {/* 메시지 목록 */}
      <div ref={scrollRef} className="work-messages" role="log" aria-label="주고받은 메시지">
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="ml-auto h-10 w-1/2" />
          </div>
        ) : isError ? <ListRetry subject="메시지" retry={refetch} /> : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
            첫 메시지를 보내보세요.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender === "admin";
            return (
              <div key={m.id} id={"thread-msg-" + m.id} className="work-chat-line" data-outgoing={mine}>
                <div>
                  <div className="work-chat-meta">
                    <strong>{mine ? "니트커피" : customerName || "거래처"}</strong>
                    <time>{fmtTime(m.createdAt)}</time>
                  </div>
                  <p>{m.body}</p>
                </div>
                <button type="button" onClick={() => removeMessage(m.id)}
                  title="메시지 삭제" aria-label={`${fmtTime(m.createdAt)} 메시지 삭제`}>
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* 입력 */}
      <div className="flex items-end gap-2 border-t p-3">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // 한글 IME 조합 중 Enter는 무시 (조합 확정 Enter가 이중 전송되는 문제 방지)
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); }
          }}
          placeholder="메시지 입력" aria-label="메시지 입력, Enter로 전송, Shift와 Enter로 줄바꿈"
          rows={1}
          data-testid="input-chat"
          className="max-h-32 min-h-[42px] flex-1 resize-none"
        />
        <Button onClick={onSend} disabled={send.isPending || !text.trim()} aria-label="전송" data-testid="btn-send" className="h-[42px] shrink-0">
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}
