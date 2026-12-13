import { menuMatches, MenuSearch } from "./MenuSearch";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, LogOut, MoreHorizontal, Package, ShoppingBag, User } from "lucide-react";
import { isPartnerPage, supportGroups } from "@/lib/partner-navigation";
import { useAuth } from "@/lib/auth";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";

const MORE_GROUPS = [
  { title: "거래와 문의", items: [{ href: "/statement", label: "거래내역서" }, ...supportGroups[0].items] },
  supportGroups[1],
];

export function MobileTabBar({ count = 0, unread = 0 }: { count?: number; unread?: number }) {
  const [loc, navigate] = useLocation();
  const { logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => { if (!moreOpen) setTerm(""); }, [moreOpen]);
  const groups = MORE_GROUPS.map(group => ({
    ...group, items: group.items.filter(item => menuMatches(term, item)),
  })).filter(group => group.items.length);
  const menuTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { setMoreOpen(false); }, [loc]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 640px)");
    const close = () => { if (media.matches) setMoreOpen(false); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const current = (href: string) => isPartnerPage(loc, href);
  const tabs = [
    { href: "/catalog", label: "발주", icon: BookOpen, active: current("/catalog") || current("/products") },
    { href: "/cart", label: "장바구니", icon: ShoppingBag, active: current("/cart") },
    { href: "/orders", label: "주문 내역", icon: Package, active: current("/orders") || current("/invoice") },
    { href: "/account", label: "내 정보", icon: User, active: current("/account") },
  ];
  const moreActive = MORE_GROUPS.some(group => group.items.some(m => current(m.href)));

  return <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
    <nav aria-label="거래처 하단 메뉴" data-partner-tabs="" className="customer-mobile-nav knit-tabs fixed inset-x-0 bottom-0 z-50 border-t sm:hidden" data-testid="mobile-tabbar">
      {tabs.map(t => (
        <Link key={t.href} href={t.href} data-testid={`tab-${t.href.slice(1)}`}
          aria-label={t.href === "/cart" && count > 0 ? `장바구니, ${count}개` : undefined}
          aria-current={t.active ? "page" : undefined}>
          <span className="partner-tab-icon">
            <t.icon size={18} aria-hidden="true" />
            {t.href === "/cart" && count > 0 && <b aria-hidden="true">{count > 99 ? "99+" : count}</b>}
          </span>
          {t.label}
        </Link>
      ))}
      <SheetTrigger data-active={moreActive || moreOpen} data-testid="tab-more"
        aria-label={unread > 0 ? `더보기, 새 메시지 ${unread}건` : "더보기"}>
        <span className="partner-tab-icon">
          <MoreHorizontal size={18} aria-hidden="true" />
          {unread > 0 && <b aria-hidden="true">{unread > 99 ? "99+" : unread}</b>}
        </span>
        더보기
      </SheetTrigger>
    </nav>
    <SheetContent side="bottom" aria-describedby={undefined} data-testid="sheet-more"
      className="customer-mobile-sheet knit-menu sm:hidden"
      onOpenAutoFocus={e => { e.preventDefault(); menuTitle.current?.focus(); }}>
      <SheetTitle ref={menuTitle} tabIndex={-1}>파트너 지원</SheetTitle>
      <nav aria-label="파트너 지원">
        <MenuSearch term={term} change={setTerm} hint="거래내역서, 샘플, 문의"
          count={groups.reduce((sum, group) => sum + group.items.length, 0)} />
        {groups.map(group => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <div className="knit-menu-list">
              {group.items.map(m => (
                <Link key={m.href} href={m.href} data-testid={`more-${m.href.slice(1)}`} onClick={() => setMoreOpen(false)}
                  aria-current={current(m.href) ? "page" : undefined}>
                  <span>{m.label}</span>
                  {m.href === "/chat" && unread > 0 && <small>새 메시지 {unread}건</small>}
                </Link>
              ))}
            </div>
          </section>
        ))}
        <button hidden={!!term.trim()} type="button" className="knit-menu-logout" onClick={async () => {
          await logout();
          setMoreOpen(false);
          navigate("/login");
        }} data-testid="more-logout"><LogOut size={16} aria-hidden="true" />로그아웃</button>
      </nav>
    </SheetContent>
  </Sheet>;
}
