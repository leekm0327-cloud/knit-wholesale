import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";

const MORE_ITEMS = [
  { href: "/chat", label: "니트커피 문의 (1:1 채팅)" },
  { href: "/statement", label: "거래내역서" },
  { href: "/sample", label: "샘플 신청" },
  { href: "/visit-setup", label: "커피 세팅" },
  { href: "/board", label: "게시판" },
  { href: "/news", label: "니트커피 소식" },
  { href: "/help", label: "도움말" },
];
export function MobileTabBar() {
  const [loc, navigate] = useLocation();
  const { logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(()=>{setMoreOpen(false);},[loc]);
  useEffect(()=>{
    const media = window.matchMedia("(min-width: 640px)");
    const close = () => { if(media.matches) setMoreOpen(false); };
    media.addEventListener("change",close);
    return () => media.removeEventListener("change",close);
  },[]);
  const tabs = [
    { href:"/catalog", label:"발주", active:loc === "/catalog" || loc.startsWith("/products/") },
    { href:"/cart", label:"장바구니", active:loc === "/cart" },
    { href:"/orders", label:"주문 내역", active:loc.startsWith("/orders") || loc.startsWith("/invoice/") },
    { href:"/account", label:"내 정보", active:loc.startsWith("/account") },
  ];
  const moreActive = MORE_ITEMS.some(m=>loc.startsWith(m.href));
  const item = "relative flex min-h-[46px] flex-1 items-center justify-center text-center text-xs font-semibold";
  const activeStyle = "text-foreground before:absolute before:top-0 before:h-0.5 before:w-7 before:bg-current";

  return <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
    <nav aria-label="거래처 하단 메뉴" data-partner-tabs="" className="customer-mobile-nav fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-background sm:hidden" data-testid="mobile-tabbar">
      {tabs.map(t => <Link key={t.href} href={t.href} data-testid={`tab-${t.href.slice(1)}`}
        aria-current={t.active ? "page" : undefined} className={`${item} ${t.active ? activeStyle : "text-muted-foreground"}`}>{t.label}</Link>)}
      <SheetTrigger data-active={moreActive || moreOpen} className={`${item} ${moreActive || moreOpen ? activeStyle : "text-muted-foreground"}`} data-testid="tab-more">더보기</SheetTrigger>
    </nav>
    <SheetContent side="bottom" aria-describedby={undefined} data-testid="sheet-more" className="customer-mobile-sheet z-[65] max-h-[85dvh] overflow-y-auto rounded-t-2xl px-4 pt-4 sm:hidden">
      <SheetTitle className="mb-2">파트너 지원</SheetTitle>
      <nav aria-label="파트너 지원" className="grid">
        {MORE_ITEMS.map(m => <Link key={m.href} href={m.href} data-testid={`more-${m.href.slice(1)}`} onClick={()=>setMoreOpen(false)}
          aria-current={loc===m.href?"page":undefined} className="flex min-h-11 items-center border-b px-2 text-sm">{m.label}</Link>)}
        <button type="button" onClick={async()=>{await logout();setMoreOpen(false);navigate("/login");}} data-testid="more-logout" className="min-h-11 px-2 text-left text-sm text-muted-foreground">로그아웃</button>
      </nav>
    </SheetContent>
  </Sheet>;
}
