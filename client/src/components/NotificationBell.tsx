import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useShiftTypes } from "./ShiftTypesEditor";
import { Bell, UserPlus, ShoppingBag, PlusCircle, MessageSquare, MessagesSquare, CalendarClock, Check, AlertTriangle, Gift, XCircle, CalendarDays } from "lucide-react";

interface NotiItem {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string;
  readAt: number | null;
  createdAt: number;
}
interface NotiResult {
  items: NotiItem[];
  unread: number;
}

const ICON_BY_TYPE: Record<string, any> = {
  customer_register: UserPlus,
  order_new: ShoppingBag,
  order_merged: PlusCircle,
  inquiry: MessageSquare,
  visit_request: CalendarClock,
  chat: MessagesSquare,
  ecount_fail: AlertTriangle,
  sample_request: Gift,
  order_cancelled: XCircle,
  staff_leave: CalendarDays,
  inactive_customers: UserPlus,
};

function isShiftChange(item: NotiItem) {
  return item.type === "staff_leave" && item.link === "/admin/staff/schedule"
    && item.title.startsWith("스케줄 변경 신청");
}

function relTime(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}일 전`;
  const dt = new Date(ts);
  return `${dt.getMonth() + 1}.${dt.getDate()}`;
}

export function NotificationBell() {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const nowMs = Date.now();

  const { data, isLoading, isError, isFetching, refetch } = useQuery<NotiResult>({
    queryKey: ["/api/admin/notifications"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/notifications")).json(),
    refetchInterval: 60 * 1000, // 1분마다 갱신
    refetchOnWindowFocus: true,
  });

  const items = data?.items ?? [];
  const { formatShiftText } = useShiftTypes(true, [], open && items.some(isShiftChange));
  const unread = data?.unread ?? 0;
  const unreadItems = items.filter(n => !n.readAt);
  const visible = unreadOnly ? unreadItems : items;

  const readAllMut = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/admin/notifications/read-all", {});
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] }),
  });

  async function openItem(n: NotiItem) {
    setOpen(false);
    if (!n.readAt) {
      try {
        await apiRequest("POST", `/api/admin/notifications/${n.id}/read`, {});
        queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
      } catch { /* noop */ }
    }
    if (n.link) navigate(n.link);
  }

  return (
    <Popover open={open} onOpenChange={next => {
      setOpen(next);
      if (next) {
        setUnreadOnly(false);
        readAllMut.reset();
      }
    }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `알림, 안 읽은 알림 ${unread}건` : "알림"}
          data-testid="button-notifications"
          className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <Bell size={19} aria-hidden="true" />
          {unread > 0 && (
            <span aria-hidden="true" className="partner-count" data-testid="badge-notification-count">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={{ top: 12, bottom: 12 }} className="knit-alert-list" data-testid="popover-notifications"
        aria-label="관리자 알림">
        <div className="knit-alert-tools">
          <div role="group" aria-label="알림 보기">
            <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>전체</button>
            <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>
              안 읽음{data && <span> {unread}</span>}
            </button>
          </div>
          {unread > 0 && (
            <button type="button" onClick={() => readAllMut.mutate()} disabled={readAllMut.isPending}
              data-testid="button-read-all">
              <Check size={14} aria-hidden="true" /> {readAllMut.isPending ? "처리 중" : "모두 읽음"}
            </button>
          )}
        </div>
        <div className="knit-alert-items">
          {isError && (
            <div role="alert">
              {data ? "알림을 갱신하지 못했습니다." : "알림을 불러오지 못했습니다."}
              <button type="button" disabled={isFetching} onClick={() => refetch()}>다시 시도</button>
            </div>
          )}
          {readAllMut.isError && <p role="alert">읽음으로 표시하지 못했습니다. 다시 시도해 주세요.</p>}
          {unreadOnly && unread > unreadItems.length && (
            <p role="status">안 읽은 알림 {unread}건 중 최근 목록에 포함된 {unreadItems.length}건을 표시합니다.</p>
          )}
          {isLoading ? (
            <p role="status">알림을 불러오고 있습니다.</p>
          ) : !visible.length ? (
            data && (!unreadOnly || !unread) && <p role="status">{unreadOnly ? "안 읽은 알림이 없습니다." : "알림이 없습니다."}</p>
          ) : (
            visible.map(n => {
              const Icon = ICON_BY_TYPE[n.type] ?? Bell;
              return (
                <button key={n.id} type="button" onClick={() => openItem(n)}
                  data-unread={!n.readAt} data-testid={`notification-${n.id}`}>
                  <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                  <span>
                    <span className="knit-alert-meta">
                      {!n.readAt && <strong>안 읽음</strong>}
                      <time>{relTime(n.createdAt, nowMs)}</time>
                    </span>
                    <span className="knit-alert-title">{n.title}</span>
                    {n.body && <span className="knit-alert-text">{isShiftChange(n) ? formatShiftText(n.body) : n.body}</span>}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
