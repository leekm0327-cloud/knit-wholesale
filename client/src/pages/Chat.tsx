import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { PartnerSupport, SupportError } from "@/components/PartnerSupport";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ensureChatNotifyPermission } from "@/hooks/use-chat-alert";
import type { ChatMessage } from "@shared/schema";
import { Send, MessageSquare } from "lucide-react";

interface MessagesResponse {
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
        <Card className="support-conversation">
          {isError && <SupportError label="대화를 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />}
          <div ref={scrollRef} role="log" tabIndex={0} aria-label="니트커피와 나눈 대화" className="support-messages"
            onScroll={e => {
              const box = e.currentTarget;
              atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
              setShowLatest(!atEnd.current);
            }}>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-1/2" />
                <Skeleton className="ml-auto h-10 w-2/3" />
              </div>
            ) : isError && !messages.length ? null : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
                <MessageSquare className="h-8 w-8 text-muted-foreground/40" />
                궁금한 점을 편하게 남겨주세요.
              </div>
            ) : (
              messages.map((m) => {
                const mine = m.sender === "customer";
                return (
                  <article key={m.id} data-mine={mine}>
                    <header>
                      <strong>{mine ? "나" : "니트커피"}</strong>
                      <span>{fmtTime(m.createdAt)}</span>
                    </header>
                    <p>{m.body}</p>
                  </article>
                );
              })
            )}
          </div>

          {showLatest && <button type="button" className="support-latest" onClick={latest}>최신 대화 ↓</button>}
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
              placeholder="메시지를 입력하세요"
              rows={1}
              data-testid="input-chat"
              className="max-h-32 min-h-[42px] flex-1 resize-none"
            />
            <Button onClick={onSend} disabled={send.isPending || !text.trim()} data-testid="btn-send" className="h-[42px] shrink-0">
              <Send aria-hidden="true" className="h-4 w-4" /> {send.isPending ? "전송 중" : "전송"}
            </Button>
          </div>
          <p id="chat-shortcuts">Enter로 전송 · Shift + Enter로 줄바꿈</p>
        </Card>
    </PartnerSupport>
  );
}
