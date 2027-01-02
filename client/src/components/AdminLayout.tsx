import {useReviewAlert} from '@/hooks/use-review-alert';
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { Wordmark } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { useChatAlert } from "@/hooks/use-chat-alert";
import { adminNavigation, activeAdminItem, moduleHref, navigationFor } from "@/lib/admin-navigation";
import { forgetOpened, movedTo, site } from "@/lib/site";
import { HQ_ORIGIN, WHOLESALE_ORIGIN } from "@shared/sites";
import type { Order } from "@shared/schema";
import { LayoutDashboard, Compass, ShoppingBag, ShoppingCart, Package, Store, Users, Building2, Tag, Wallet, Settings, Search, Menu, LogOut, Loader2, ExternalLink } from "lucide-react";
import "./admin-erp.css";
import "./admin-coverage.css";
import "./admin-lists.css";
import "./admin-workflow.css";
import "./admin-desk.css";
import "./admin-panels.css";
import "@/pages/admin/admin-operations.css";

export const menuTerms: Record<string, string> = {
  "/admin/overview": "토탈 대시보드 한눈에 대표 경영 현황 매출 이익 판매처 사이트",
  "/admin/online-inbox": "할 일 쿠팡 네이버 스마트스토어 자사몰 주문 문의 취소 반품 교환 재고 품절",
  "/admin/online-sales": "온라인몰 스마트스토어 매출 자동 입력 취소 환불",
  "/admin/auto-ledger": "토스포스 매장 매출 통장 카드 비용 지출 자동 입력 분류",
  "/admin/personal": "대표 개인 가계부 생활비 개인 지출 가져온 돈 대신 낸 돈",
  "/admin/cost-sides": "공통 비용 매장 도매 부문 급여 임대료 손실 재고 이동",
  "/admin/company-sites": "전체 사이트 목록 공식몰 단체주문 테니타 파트너 위계 바로가기 접속",
  "/admin/sites": "본사 도매 사이트 분리 주소 hq",
  "/admin/sources": "자료 위치 원본 드라이브 메일 캘린더 문서 링크",
  "/admin/purchases": "매입 공장 원두 OEM",
  "/admin/suppliers": "공장 거래처",
  "/admin/supplier-balances": "미지급 원장",
  "/admin/supplier-payments": "송금 지급내역",
  "/admin/orders": "송장 택배 배송 출고",
  "/admin/roastery-shipping/manage": "송장 택배 배송 출고 알림톡 검토 부분출고 배정",
  "/admin/web-analytics": "방문자 트래픽 유입 페이지뷰 조회수 사이트 통계",
  "/admin/products": "매장 원두 재고 실측 단가 가격 상품등록 판매중 품절",
  "/admin/inquiries": "납품 문의 원두 상담 컨설팅 신규",
  "/admin/visit-setups": "방문 세팅 신청 일정 셋팅",
  "/admin/chat": "채팅 상담 대화 메시지 일대일 1:1 문의",
  "/admin/customers": "거래처 연락처 사업자 정보 샘플 승인 등록",
  "/admin/customer-activity": "미주문 거래처 주문주기 휴면 이탈",
  "/admin/quotes": "견적 제안 단가표",
  "/admin/offer-list": "오퍼 리스트 가격표 도매가 PDF",
  "/admin/product-categories": "상품 분류 카테고리 대분류 소분류",
  "/admin/board": "게시판 공지 글쓰기",
  "/admin/news": "소식 발행 초안 뉴스",
  "/admin/popup-notices": "팝업 공지 휴무 배송 마감",
  "/admin/review-alerts": "카페24 후기 리뷰",
  "/admin/staff/supply": "입고 식자재 비품 재고 발주 원두",
  "/admin/staff/leave": "휴가 반차 승인",
  "/admin/staff/notices": "직원 공지 전달",
  "/admin/bank-review": "입금 매칭 통장 거래내역",
  "/admin/tax-invoices": "전자세금계산서 발행 취소",
  "/admin/money": "지출 가계부 비용 입력",
  "/admin/staff/logs": "생산 폐기 추출",
  "/admin/staff/attendance": "출근 퇴근",
  "/admin/staff/schedule": "근무표 시프트",
  "/admin/staff/handover": "준비 작업 인계",
  "/admin/balances": "미수금 원장",
  "/admin/manuals": "제조 업무 지침",
  "/admin/pos-sales": "포스 메뉴 판매량",
  "/admin/smartstore-orders": "네이버 스마트 스토어 발송 배송",
  "/admin/cafe24-orders": "카페24 cafe24 자사몰 발송 배송",
  "/admin/tea-catalog": "테니타 잎차 솜 모시 비단 차 등록",
  "/admin/shop-care": "카페24 cafe24 자사몰 디자인 FAQ 진열"
};
const { modules: adminModules, items: siteItems } = navigationFor(site);
const normalize = (s: string) => s.toLowerCase().replace(/[·\s]/g, "");

const icons: Record<string, typeof LayoutDashboard> = {
 overview: Compass, today: LayoutDashboard, online: ShoppingBag, sales: ShoppingCart, purchase: Package,
 store: Store, people: Users, finance: Wallet, settings: Settings, clients: Building2, settle: Wallet, catalog: Tag,
};
export const SITE_NAME = site === 'hq' ? '본사' : site === 'wholesale' ? '도매' : 'ADMIN';
const leading = ['overview', 'today'];
const sections = [...adminModules.filter(g => leading.includes(g.id)), ...adminModules.filter(g => !leading.includes(g.id))];
export function AdminLayout({ children }: { children: React.ReactNode }) {
 const { user, isLoading, authUnknown, logout } = useAuth();
 const [location, navigate] = useLocation();
 const [mobileOpen, setMobileOpen] = useState(false);
 const [searchOpen,setSearchOpen] = useState(false);
 const [search,setSearch] = useState('');
 const [searchGroup, setSearchGroup] = useState("");
 const subnav = useRef<HTMLElement>(null);
 const menuButton = useRef<HTMLButtonElement>(null);
 const menuTitle = useRef<HTMLHeadingElement>(null);
 const searchDialog = useRef<HTMLDivElement>(null);
 const searchOrigin = useRef<HTMLElement | null>(null);
 function focusMatch(index: number) {
   const dialog = searchDialog.current;
   if (!dialog) return;
   const links = dialog.querySelectorAll<HTMLAnchorElement>(".erp-search-results a");
   if (index < 0) dialog.querySelector("input")?.focus();
   else links[Math.min(index, links.length - 1)]?.focus();
 }
 const reviewAlert=useReviewAlert();
 const newReviews=!reviewAlert.isError&&reviewAlert.data?.state==='ready'?reviewAlert.data.unread:0;
 const isOwner = (user as any)?.adminRole === 'owner';
 const items = siteItems.filter(i=>!i.owner || isOwner);
 // 다른 사이트로 옮긴 메뉴도 이름으로 찾으면 나온다.
 const movedItems = adminNavigation.filter(i=>(!i.owner || isOwner) && !siteItems.some(s=>s.path === i.path));
 const active = items.find(i=>i.path === activeAdminItem(location)?.path);
 const groupId = location === '/admin' ? 'today' : location.startsWith('/admin/workspace/') ? location.split('/').pop() : active?.group;
 const group = adminModules.find(g=>g.id===groupId);
 const browseGroups = sections.filter(section => items.some(item => item.group === section.id));
 const matches = [...items, ...(search.trim() && !searchGroup ? movedItems : [])].filter(item => {
   if (searchGroup && item.group !== searchGroup) return false;
   const groupLabel = sections.find(section => section.id === item.group)?.label ?? "";
   const target = normalize([groupLabel, item.label, menuTerms[item.path] ?? ""].join(" "));
   return search.trim().split(/\s+/).every(word => target.includes(normalize(word)));
 });
 function openMenu(scope = "", trigger?: HTMLElement) {
   searchOrigin.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
   setMobileOpen(false);
   setSearch(""); setSearchGroup(scope); setSearchOpen(true);
 }
 useEffect(() => { setMobileOpen(false); setSearchOpen(false); }, [location]);
 useEffect(() => {
   if (!mobileOpen) return;
   const desktop = window.matchMedia("(min-width: 768px)");
   const close = () => { if (desktop.matches) setMobileOpen(false); };
   desktop.addEventListener("change", close);
   return () => desktop.removeEventListener("change", close);
 }, [mobileOpen]);
 // The mobile keyboard may shrink the visual viewport without resizing the page.
 useEffect(() => {
   const view = window.visualViewport;
   if (!searchOpen || !view) return;
   const fit = () => {
     const style = searchDialog.current?.style;
     style?.setProperty("--search-height", view.height + "px");
     style?.setProperty("--search-top", view.offsetTop + "px");
   };
   const frame = window.requestAnimationFrame(fit);
   view.addEventListener("resize", fit);
   view.addEventListener("scroll", fit);
   return () => {
     window.cancelAnimationFrame(frame);
     view.removeEventListener("resize", fit);
     view.removeEventListener("scroll", fit);
   };
 }, [searchOpen]);
 useEffect(() => {
   const nav = subnav.current;
   if (!nav) return;
   const reveal = () => {
     const link = nav.querySelector<HTMLElement>('[aria-current="page"]');
     if (!link) { nav.scrollLeft = 0; return; }
     if (nav.scrollWidth > nav.clientWidth) {
       // Start with a complete label and keep the active page in the visible group.
       const left = nav.getBoundingClientRect().left;
       const x = (item: Element) => item.getBoundingClientRect().left - left + nav.scrollLeft;
       const start = x(nav.firstElementChild ?? link);
       const end = x(link) + link.offsetWidth;
       let first = link;
       while (first.previousElementSibling instanceof HTMLElement) {
         const previous = first.previousElementSibling;
         if (end - x(previous) > nav.clientWidth - 2 * start) break;
         first = previous;
       }
       nav.scrollLeft = x(first) - start;
     }
   };
   const edges = () => {
     nav.toggleAttribute("data-more-before", nav.scrollLeft > 1);
     nav.toggleAttribute("data-more-after", nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1);
   };
   const sync = () => { reveal(); edges(); };
   sync();
   nav.addEventListener("scroll", edges, { passive: true });
   window.addEventListener("resize", sync);
   const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
   observer?.observe(nav);
   return () => {
     nav.removeEventListener("scroll", edges);
     window.removeEventListener("resize", sync);
     observer?.disconnect();
   };
 }, [location, isLoading, user?.role, isOwner, authUnknown]);
 useEffect(() => {
   const key = (e: KeyboardEvent) => {
     if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
       e.preventDefault();
       if (searchOpen) setSearchOpen(false);
       else if (!document.querySelector('[role="dialog"],[role="alertdialog"]')) openMenu();
     }
   };
   window.addEventListener("keydown", key);
   return () => window.removeEventListener("keydown", key);
 }, [searchOpen]);
  // 관리자 가드
  // 서버에 물어보지 못한 상태(authUnknown)에서는 튕겨내지 않는다.
  // 일시적인 통신 오류를 "로그아웃"으로 처리하면, 세션이 멀쩡한데도 매번 다시 로그인하게 된다.
  useEffect(() => {
    if (!isLoading && !authUnknown && (!user || user.role !== "admin")) {
      navigate("/admin/login");
    } else if (user?.role === "admin") forgetOpened();
  }, [isLoading, authUnknown, user, navigate]);

  // 미처리 주문 수 (배지)
  const { data: orders } = useQuery<Order[]>({
    queryKey: ["/api/admin/orders"],
    enabled: !!user && user.role === "admin",
    refetchInterval: 30000,
  });
  const pendingCount = (orders ?? []).filter((o) => o.status === "pending").length;

  // 거래처 채팅 미읽음 수 (배지)
  const { data: chatUnread } = useQuery<{ unread: number }>({
    queryKey: ["/api/admin/chat/unread-count"],
    enabled: !!user && user.role === "admin",
    refetchInterval: 30000,
  });
  const chatUnreadCount = chatUnread?.unread ?? 0;

  // 연차 승인 대기 건수 (배지)
  const { data: leavePending } = useQuery<{ count: number }>({
    queryKey: ["/api/admin/staff/leave/pending-count"],
    enabled: !!user && user.role === "admin" && site !== "wholesale",
    refetchInterval: 60000,
  });
  const leavePendingCount = leavePending?.count ?? 0;

  // 거래처가 보낸 새 메시지 도착 시 관리자에게 알림
  useChatAlert(chatUnread?.unread, {
    title: "거래처 새 메시지",
    body: "거래처가 채팅 메시지를 보냈어요. 눌러서 확인하세요.",
    onClick: () => navigate("/admin/chat"),
  });

  if (authUnknown) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm text-foreground">서버에 연결하지 못했습니다.</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          로그인이 풀린 것이 아니라 잠시 통신이 되지 않는 상태입니다. 잠시 뒤 다시 시도해 주세요.
        </p>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()} data-testid="button-auth-retry">
          다시 시도
        </Button>
      </div>
    );
  }

  if (isLoading || !user || user.role !== "admin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }


 const navigation = (
  <nav aria-label="업무 메뉴" className="erp-nav">
    {sections.filter(g => g.id !== 'overview' || isOwner).map(g => {
      const Icon = icons[g.id] ?? LayoutDashboard;
      const badge = g.id === 'online' ? newReviews : g.id === 'sales' ? pendingCount + (site === 'wholesale' ? 0 : chatUnreadCount) : g.id === 'clients' ? chatUnreadCount : g.id === 'people' ? leavePendingCount : 0;
      return <Link key={g.id} href={moduleHref(g.id)} onClick={() => setMobileOpen(false)}
        aria-current={g.id === groupId ? 'page' : undefined} className={g.id === groupId ? 'active' : ''}>
        <Icon size={17} aria-hidden="true" /><span>{g.label}</span>{badge > 0 && <b>{badge}</b>}
      </Link>;
    })}
    {site === 'hq' && <a href={WHOLESALE_ORIGIN + "/#/admin"}><ShoppingCart size={17} aria-hidden="true" /><span>도매 관리자 <ExternalLink size={12} aria-hidden="true" className="inline" /></span>
      {pendingCount + chatUnreadCount > 0 && <b>{pendingCount + chatUnreadCount}</b>}</a>}
  </nav>
 );
 const footer = <div className="erp-rail-footer">{site === "wholesale" && <a href={HQ_ORIGIN + "/"}>본사 <ExternalLink size={13}/></a>}{site === "wholesale" && isOwner && <Link href="/admin/sites" onClick={() => setMobileOpen(false)}>사이트 나누기</Link>}<a href={(site === "hq" ? WHOLESALE_ORIGIN : "") + "/#/catalog"} target="_blank" rel="noopener noreferrer">주문 사이트 <ExternalLink size={13}/></a><small>{user.managerName && user.managerName+' · '}{isOwner?'대표':'관리자'}</small><button onClick={async()=>{await logout();navigate('/admin/login');}}><LogOut size={14}/>로그아웃</button></div>;
 const brand = <Link className="erp-brand" href="/admin" onClick={() => setMobileOpen(false)} aria-label="니트커피 관리자 홈"><Wordmark size={30}/><span>{SITE_NAME}</span></Link>;
 return <div className="erp-admin erp-shell">
  <aside className="erp-rail print:hidden">{brand}{navigation}{footer}</aside>
  <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
    <SheetContent side="left" className="erp-admin erp-mobile-menu" aria-describedby={undefined}
      onOpenAutoFocus={e => { e.preventDefault(); menuTitle.current?.focus(); }}
      onCloseAutoFocus={e => { e.preventDefault(); menuButton.current?.focus({ preventScroll: true }); }}>
      <SheetTitle ref={menuTitle} tabIndex={-1}>관리자 메뉴</SheetTitle>
      <div className="erp-mobile-items">{navigation}{footer}</div>
    </SheetContent>
  </Sheet>
  <div className="erp-body">
    <header className="erp-topbar print:hidden">
      <button type="button" className="erp-mobile-toggle" aria-label="메뉴 열기" aria-haspopup="dialog"
        ref={menuButton} aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
        <Menu size={20} aria-hidden="true" />
      </button>
      <div className="erp-breadcrumb">
        <Link href="/admin">관리자</Link><span>/</span>
        <Link href={moduleHref(groupId || 'today')}>{group?.label || '오늘'}</Link>
        {active && <><span>/</span><strong>{active.label}</strong></>}
      </div>
      <button className="erp-search-trigger" onClick={e => openMenu("", e.currentTarget)}
        aria-label="메뉴 검색" aria-haspopup="dialog" aria-expanded={searchOpen}>
        <Search size={18} aria-hidden="true" /><span>메뉴 검색</span><kbd>⌘ K</kbd>
      </button>
      {site !== "wholesale" && <Link href="/admin/review-alerts" className="erp-reviews" data-attention={!!newReviews || reviewAlert.isError}
        aria-label={newReviews ? `새 리뷰 ${newReviews}건` : reviewAlert.isError ? '리뷰 확인 오류' : '새 리뷰 확인'}>
        {newReviews ? `새 리뷰 ${newReviews}건` : reviewAlert.isError ? '리뷰 확인 필요' : '리뷰'}
      </Link>}
      <NotificationBell />
    </header>
  {groupId && groupId !== "today" && (
    <div className="erp-group-bar print:hidden">
      <nav ref={subnav} className="erp-subnav" aria-label="세부 메뉴">
        {items.filter(i => i.group === groupId).map(i => (
          <Link key={i.path} href={i.path} aria-current={active?.path === i.path ? "page" : undefined}>
            {i.label}{i.path === "/admin/review-alerts" && newReviews > 0 && <b className="ml-2">{newReviews}</b>}
          </Link>
        ))}
      </nav>
      {items.filter(i => i.group === groupId).length > 3 &&
        <button className="erp-group-open" aria-label={group?.label + " 메뉴 전체 보기"} aria-haspopup="dialog" onClick={e => openMenu(groupId, e.currentTarget)}>
          <Menu size={16} />전체
        </button>}
    </div>
  )}
  <main className="min-w-0">{children}</main></div>
  <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
    <DialogContent ref={searchDialog} className="erp-admin erp-search-dialog" aria-describedby={undefined}
      onOpenAutoFocus={e => { e.preventDefault(); searchDialog.current?.querySelector("input")?.focus({ preventScroll: true }); }}
      onCloseAutoFocus={e => {
        if (!searchOrigin.current?.isConnected) return;
        e.preventDefault();
        searchOrigin.current.focus({ preventScroll: true });
      }}>
      <div className="erp-search-heading">
        <DialogTitle>메뉴 검색</DialogTitle>
        <select aria-label="업무 범위" value={searchGroup} onChange={e => setSearchGroup(e.target.value)}>
          <option value="">전체 업무</option>
          {browseGroups.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}
        </select>
      </div>
      <div className="ops-sections" role="group" aria-label="업무 범위">
        <button type="button" aria-pressed={!searchGroup} onClick={() => setSearchGroup("")}>전체</button>
        {browseGroups.map(section => <button key={section.id} type="button"
          aria-pressed={searchGroup === section.id} onClick={() => setSearchGroup(section.id)}>
          {section.label}
        </button>)}
      </div>
      <input type="search" aria-label="메뉴 이름" placeholder="메뉴 이름 또는 업무 검색" value={search}
        onChange={e => setSearch(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" && matches.length) {
            e.preventDefault();
            focusMatch(0);
          }
          if (e.key === "Enter" && matches.length === 1) {
            e.preventDefault();
            setSearchOpen(false);
            navigate(matches[0].path);
          }
        }} />
      <div className="erp-match-count">
        <span role="status">{matches.length}개 메뉴</span>
        {searchGroup && <button onClick={() => setSearchGroup("")}>전체 업무에서 찾기</button>}
        {search && <button onClick={() => {
          setSearch("");
          searchDialog.current?.querySelector("input")?.focus({ preventScroll: true });
        }}>검색 지우기</button>}
      </div>
      <div className="erp-search-results" key={searchGroup + ":" + search}>
        {matches.map((item, index) => (
          <Link key={item.path} href={item.path} aria-current={active?.path === item.path ? "page" : undefined}
            onKeyDown={e => {
              if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.nativeEvent.isComposing) return;
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              focusMatch(index + (e.key === "ArrowDown" ? 1 : -1));
            }}
            onClick={() => setSearchOpen(false)}>
            <span>{item.label}{item.owner && <small className="ops-owner-label">대표 전용</small>}</span><small>{movedTo(item.path, "") ? (site === "hq" ? "도매 ↗" : "본사 ↗") : sections.find(g => g.id === item.group)?.label ?? "설정"}</small>
          </Link>
        ))}
        {!matches.length && <p>일치하는 메뉴가 없습니다.</p>}
      </div>
    </DialogContent>
  </Dialog>
 </div>;
}
