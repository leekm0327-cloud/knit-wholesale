import { PartnerFind } from "@/components/PartnerFind";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { PartnerSupport, SupportError } from "@/components/PartnerSupport";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ensureChatNotifyPermission } from "@/hooks/use-chat-alert";
import type { ChatMessage } from "@shared/schema";
import { Send, MessageSquare } from "lucide-react";

interface MessagesResponse {
  messages: ChatMessage[];
}

function conversationDate(date: Date) {
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "오늘";
  now.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "어제";
  return date.toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });
}

export default function Chat() {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  function latest() {
    const box = scrollRef.current;
    if (box) box.scrollTop = box.scrollHeight;
    atEnd.current = true;
    setShowLatest(false);
  }
  const sendingRef = useRef(false); // 중복 전송(한글 IME Enter 이중 발생 등) 방지

  const { data, isLoading, isError, isFetching, refetch } = useQuery<MessagesResponse>({
    queryKey: ["/api/account/chat"],
    queryFn: async () => (await apiRequest("GET", "/api/account/chat")).json(),
    refetchInterval: 10000,
  });
  const messages = data?.messages ?? [];

  useEffect(() => { ensureChatNotifyPermission(); }, []);

  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ["/api/account/chat/unread-count"] });
  }, [data]);

  useEffect(() => {
    if (atEnd.current) latest();
  }, [messages[messages.length - 1]?.id]);

  const send = useMutation({
    mutationFn: async (body: string) => (await apiRequest("POST", "/api/account/chat", { body })).json(),
    onSuccess: () => {
      atEnd.current = true;
      setText("");
      queryClient.invalidateQueries({ queryKey: ["/api/account/chat"] });
    },
    onError: (e: any) => toast({ title: "전송 실패", description: e?.message ?? "", variant: "destructive" }),
  });

  const onSend = () => {
    const body = text.trim();
    if (!body || sendingRef.current) return;
    sendingRef.current = true;
    send.mutate(body, { onSettled: () => { sendingRef.current = false; } });
  };

  return (
    <PartnerSupport page="chat" title="니트커피 문의" description="메시지를 남겨 주세요. 담당자의 답변은 여기서 확인할 수 있습니다.">
        <section className="support-conversation" aria-label="문의 내역과 메시지 작성">
          {isError && <SupportError label="대화를 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />}
          <PartnerFind compact label="대화 검색" placeholder="메시지·보낸 사람·날짜 찾기"
            rows={messages.map(m => ({
              id: "chat-line-"+m.id,
              fields: [m.body, m.sender === "customer" ? "나" : "니트커피", conversationDate(new Date(m.createdAt))],
            }))} />
          <div ref={scrollRef} role="log" tabIndex={0} aria-label="니트커피와 나눈 대화" className="support-messages"
            onScroll={e => {
              const box = e.currentTarget;
              atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
              setShowLatest(!atEnd.current);
            }}>
            {isLoading ? (
              <p className="support-status" role="status">대화를 불러오고 있습니다.</p>
            ) : isError && !messages.length ? null : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
                <MessageSquare className="h-8 w-8 text-muted-foreground/40" />
                궁금한 점을 편하게 남겨주세요.
              </div>
            ) : (
              messages.map((m, i) => {
                const mine = m.sender === "customer";
                const date = new Date(m.createdAt);
                const newDay = !i || date.toDateString() !== new Date(messages[i - 1].createdAt).toDateString();
                return (
                  <div className="conversation-line" key={m.id}>
                    {newDay && <p className="conversation-day">{conversationDate(date)}</p>}
                    <article id={"chat-line-"+m.id} tabIndex={-1} data-mine={mine}>
                      <header>
                        <strong>{mine ? "나" : "니트커피"}</strong>
                        <time>{date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</time>
                      </header>
                      <p>{m.body}</p>
                    </article>
                  </div>
                );
              })
            )}
          </div>

          {showLatest && <button type="button" className="support-latest" onClick={latest}>최신 대화 ↓</button>}
          {send.isError && send.variables === text.trim() && (
            <p className="compose-error" role="alert">전송되지 않았습니다. 내용을 확인한 뒤 다시 시도해 주세요.</p>
          )}
          <div className="support-compose">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // 한글 IME 조합 중 Enter는 무시 (조합 확정 Enter가 이중 전송되는 문제 방지)
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); }
              }}
              aria-label="1:1 문의 내용"
              aria-describedby="chat-shortcuts"
              placeholder="문의 내용을 입력해 주세요"
              rows={2}
              data-testid="input-chat"
              className="max-h-32 min-h-[42px] flex-1 resize-none"
            />
            <Button onClick={onSend} disabled={send.isPending || !text.trim()} data-testid="btn-send" className="h-[42px] shrink-0">
              <Send aria-hidden="true" className="h-4 w-4" /> {send.isPending ? "전송 중" : "전송"}
            </Button>
          </div>
          <p id="chat-shortcuts">Enter로 전송 · Shift + Enter로 줄바꿈</p>
        </section>
    </PartnerSupport>
  );
}
