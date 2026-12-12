import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  BookOpen, ChevronRight, ClipboardList, Coffee, FileText, HelpCircle, LogOut,
  MessagesSquare, MoreHorizontal, Newspaper, Package, ShoppingBag, User, Wrench,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";

const MORE_GROUPS = [
  { title: "거래와 문의", items: [
    { href: "/chat", label: "1:1 채팅", icon: MessagesSquare },
    { href: "/statement", label: "거래내역서", icon: FileText },
    { href: "/sample", label: "샘플 신청", icon: Coffee },
    { href: "/visit-setup", label: "커피 세팅", icon: Wrench },
  ] },
  { title: "소식과 안내", items: [
    { href: "/board", label: "게시판", icon: ClipboardList },
    { href: "/news", label: "니트커피 소식", icon: Newspaper },
    { href: "/help", label: "도움말", icon: HelpCircle },
  ] },
];

export function MobileTabBar({ count = 0, unread = 0 }: { count?: number; unread?: number }) {
  const [loc, navigate] = useLocation();
  const { logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const menuTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { setMoreOpen(false); }, [loc]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 640px)");
    const close = () => { if (media.matches) setMoreOpen(false); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const current = (href: string) => loc === href || loc.startsWith(href + "/");
  const tabs = [
    { href: "/catalog", label: "발주", icon: BookOpen, active: current("/catalog") || loc.startsWith("/products/") },
    { href: "/cart", label: "장바구니", icon: ShoppingBag, active: current("/cart") },
    { href: "/orders", label: "주문 내역", icon: Package, active: current("/orders") || loc.startsWith("/invoice/") },
    { href: "/account", label: "내 정보", icon: User, active: current("/account") },
  ];
  const moreActive = MORE_GROUPS.some(group => group.items.some(m => current(m.href)));

  return <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
    <nav aria-label="거래처 하단 메뉴" data-partner-tabs="" className="customer-mobile-nav knit-tabs fixed inset-x-0 bottom-0 z-50 border-t sm:hidden" data-testid="mobile-tabbar">
      {tabs.map(t => (
        <Link key={t.href} href={t.href} data-testid={`tab-${t.href.slice(1)}`}
          aria-label={t.href === "/cart" && count > 0 ? `장바구니, ${count}개` : undefined}
          aria-current={t.active ? "page" : undefined}>
          <t.icon size={18} aria-hidden="true" />
          {t.href === "/cart" && count > 0 && <b aria-hidden="true">{count > 99 ? "99+" : count}</b>}
          {t.label}
        </Link>
      ))}
      <SheetTrigger data-active={moreActive || moreOpen} data-testid="tab-more">
        <MoreHorizontal size={18} aria-hidden="true" />더보기
      </SheetTrigger>
    </nav>
    <SheetContent side="bottom" aria-describedby={undefined} data-testid="sheet-more"
      className="customer-mobile-sheet knit-menu sm:hidden"
      onOpenAutoFocus={e => { e.preventDefault(); menuTitle.current?.focus(); }}>
      <SheetTitle ref={menuTitle} tabIndex={-1}>파트너 지원</SheetTitle>
      <nav aria-label="파트너 지원">
        {MORE_GROUPS.map(group => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <div className="knit-menu-list">
              {group.items.map(m => (
                <Link key={m.href} href={m.href} data-testid={`more-${m.href.slice(1)}`} onClick={() => setMoreOpen(false)}
                  aria-current={current(m.href) ? "page" : undefined}>
                  <m.icon size={17} aria-hidden="true" />
                  <span>{m.label}{m.href === "/chat" && unread > 0 && <small className="knit-attention">새 메시지 {unread}건</small>}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        ))}
        <button type="button" className="knit-menu-logout" onClick={async () => {
          await logout();
          setMoreOpen(false);
          navigate("/login");
        }} data-testid="more-logout"><LogOut size={16} aria-hidden="true" />로그아웃</button>
      </nav>
    </SheetContent>
  </Sheet>;
}
