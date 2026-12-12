import "../pages/partner-ordering.css";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Wordmark } from "./Logo";
import { AccountSwitcher } from "./AccountSwitcher";
import { MobileTabBar } from "./MobileTabBar";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { apiRequest } from "@/lib/queryClient";
import { useChatAlert } from "@/hooks/use-chat-alert";
import { ChevronDown, ShoppingBag, LogOut, User, MessagesSquare } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

export function AppHeader() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const [location, navigate] = useLocation();

  // 관리자 채팅 미읽음 수
  const { data: chatUnread } = useQuery<{ unread: number }>({
    queryKey: ["/api/account/chat/unread-count"],
    queryFn: async () => (await apiRequest("GET", "/api/account/chat/unread-count")).json(),
    enabled: !!user,
    refetchInterval: 30000,
  });
  const chatUnreadCount = chatUnread?.unread ?? 0;

  // 관리자가 보낸 새 메시지 도착 시 거래처에게 알림
  useChatAlert(chatUnread?.unread, {
    title: "니트커피 새 메시지",
    body: "관리자가 메시지를 보냈어요. 눌러서 확인하세요.",
    onClick: () => navigate("/chat"),
  });

  const mainNav = [
    { href: "/catalog", label: "상품 발주", active: location === "/catalog" || location.startsWith("/products/") },
    { href: "/orders", label: "주문 내역", active: location.startsWith("/orders") || location.startsWith("/invoice/") },
    { href: "/statement", label: "거래내역서", active: location.startsWith("/statement") },
  ];
  const supportNav = [
    { href: "/sample", label: "샘플 신청" },
    { href: "/visit-setup", label: "커피 세팅" },
    { href: "/board", label: "게시판" },
    { href: "/news", label: "니트커피 소식" },
    { href: "/help", label: "도움말" },
  ];
  const iconClass = "relative inline-flex min-h-11 min-w-11 items-center justify-center text-muted-foreground hover:text-foreground";
  return (
    <>
    <header className="partner-top sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex min-h-16 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <Link href="/catalog" data-testid="link-home" aria-label="니트커피 상품 발주" className="inline-flex min-h-11 shrink-0 items-center">
          <Wordmark size={28} />
        </Link>
        <nav aria-label="거래처 메뉴" className="hidden items-center gap-1 sm:flex lg:gap-4">
          {mainNav.map(n => <Link key={n.href} href={n.href} aria-current={n.active ? "page" : undefined}
            data-testid={`link-${n.href.slice(1)}`} className={`inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-2 text-sm font-semibold ${n.active ? "border-current text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{n.label}</Link>)}
          <DropdownMenu>
            <DropdownMenuTrigger data-active={supportNav.some(n => location.startsWith(n.href))} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap px-2 text-sm font-semibold text-muted-foreground hover:text-foreground">파트너 지원 <ChevronDown size={14} aria-hidden="true" /></DropdownMenuTrigger>
            <DropdownMenuContent className="partner-support-menu" align="end">
              {supportNav.map(n => <DropdownMenuItem key={n.href} asChild><Link href={n.href} data-testid={`link-${n.href.slice(1)}`} aria-current={location === n.href || location.startsWith(n.href + "/") ? "page" : undefined} className="min-h-11">{n.label}</Link></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
        <div className="flex items-center justify-end">
          <button
            aria-current={location === "/chat" ? "page" : undefined}
            onClick={() => navigate("/chat")}
            aria-label={chatUnreadCount > 0 ? `니트커피 문의, 새 메시지 ${chatUnreadCount}건` : "니트커피 문의"}
            data-testid="link-chat"
            className={iconClass}
          >
            <MessagesSquare className="h-[18px] w-[18px]" />
            {chatUnreadCount > 0 && (
              <span
                className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-ui text-[10px] font-bold text-background"
                data-testid="badge-chat-unread"
              >
                {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
              </span>
            )}
          </button>

          <button
            aria-current={location === "/account" ? "page" : undefined}
            onClick={() => navigate("/account")}
            aria-label="내 정보"
            data-testid="link-account"
            className={iconClass}
          >
            <User className="h-[18px] w-[18px]" />
          </button>

          <button
            aria-current={location === "/cart" ? "page" : undefined}
            onClick={() => navigate("/cart")}
            data-testid="button-cart"
            aria-label={count > 0 ? `장바구니, ${count}개` : "장바구니"}
            className={iconClass}
          >
            <ShoppingBag className="h-[18px] w-[18px]" />
            {count > 0 && (
              <span
                className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-ui text-[10px] font-bold text-background"
                data-testid="badge-cart-count"
              >
                {count > 99 ? "99+" : count}
              </span>
            )}
          </button>

          <button
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
            aria-label="로그아웃"
            data-testid="button-logout"
            className="relative hidden min-h-11 min-w-11 items-center justify-center text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {user && (
        <div className="partner-identity flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-border px-5 py-1.5 text-center font-ui text-xs text-muted-foreground sm:px-10">
          <span>
            <span className="font-semibold text-foreground">{user.businessName}</span> · {user.managerName}님
          </span>
          {/* #3 멀티 계정 전환 (로그인 상태면 항상 표시, 계정 추가/전환 진입점) */}
          <AccountSwitcher />
        </div>
      )}
    </header>
    <MobileTabBar count={count} unread={chatUnreadCount} />
    </>
  );
}
