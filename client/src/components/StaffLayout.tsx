import { menuMatches, MenuSearch } from "./MenuSearch";
import "./staff-editorial.css";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { PublicStaff } from "@shared/schema";
import { canRegisterStaffProduct } from "@shared/staff-product";
import StaffQueryError from "@/components/StaffQueryError";
import { API_BASE } from "@/lib/queryClient";
import {
  Loader2,
  Home,
  Coffee,
  CalendarDays,
  Megaphone,
  CakeSlice,
  CalendarOff,
  User,
  ArrowLeftRight,
  ShoppingCart,
  Package,
  ShoppingBag,
  PackagePlus,
  MoreHorizontal,
  ListChecks,
  LogOut,
  ClipboardList,
  ChartNoAxesCombined,
} from "lucide-react";

export function useStaff() {
  return useQuery<PublicStaff | null>({
    queryKey: ["/api/staff/me"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/staff/me`, { credentials: "include" });
      if (res.status === 401) return null;
      if (!res.ok) throw new Error("직원 정보를 불러오지 못했습니다.");
      return await res.json();
    },
  });
}

// 매일 쓰는 네 개만 탭에 두고, 가끔 쓰는 것은 '더보기'로 뺀다.
// 8칸일 때는 한 칸이 44px 남짓이라 엄지로 누르면 옆 탭이 눌렸다.
const TABS = [
  { href: "/staff", label: "홈", icon: Home },
  { href: "/staff/handover", label: "인계", icon: ArrowLeftRight },
  { href: "/staff/espresso", label: "추출", icon: Coffee },
  { href: "/staff/dessert", label: "생산", icon: CakeSlice },
];

type MenuItem = { href: string; label: string; desc: string; icon: typeof CalendarDays; flag?: string; canView?: typeof canRegisterStaffProduct };
const WORK: MenuItem[] = [
  { href: "/staff/operations-calendar", label: "운영 캘린더", desc: "행사 · 단체주문", icon: CalendarDays },
  { href: "/staff/manuals", label: "레시피 · 매뉴얼", desc: "업무 방법 검색", icon: ListChecks },
  { href: "/staff/store-performance", label: "매장 성과", desc: "공유된 판매 현황", icon: ChartNoAxesCombined },
  { href: "/staff/dessert", label: "준비 작업", desc: "오늘 할 일", icon: ClipboardList, flag: "knit.staffPrep" },
  { href: "/staff/supply", label: "발주 · 입고", desc: "구매 기록 · 입고 확인", icon: ShoppingCart },
  { href: "/staff/supply/stock", label: "원두 재고", desc: "남은 원두 기록", icon: Package },
  { href: "/staff/supply/bean-orders", label: "원두 주문", desc: "요청 · 진행 확인", icon: ShoppingBag },
  { href: "/staff/products/new", label: "상품 등록", desc: "도매 상품 · 상세 이미지", icon: PackagePlus, canView: canRegisterStaffProduct },
];
const PERSONAL: MenuItem[] = [
  { href: "/staff/schedule", label: "스케줄", desc: "근무표 · 내 근무", icon: CalendarDays },
  { href: "/staff/notices", label: "공지사항", desc: "대표님 공지", icon: Megaphone },
  { href: "/staff/leave", label: "연차", desc: "잔여 · 신청", icon: CalendarOff },
  { href: "/staff/me", label: "내 정보", desc: "연락처 · 비밀번호", icon: User },
];

const GROUPS = [
  { title: "매장 운영", items: WORK },
  { title: "근무와 내 정보", items: PERSONAL },
];

export function StaffLayout({
  children,
  title,
  subtitle,
  greeting,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  /** 홈처럼 헤더에 인사말을 쓸 때 */
  greeting?: boolean;
}) {
  const { data: staff, isLoading, isError, refetch } = useStaff();
  const [location, navigate] = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => { if (!moreOpen) setTerm(""); }, [moreOpen]);
  const groups = GROUPS.map(group => ({
    ...group, items: group.items.filter(item => (!item.canView || item.canView(staff)) && menuMatches(term, item)),
  })).filter(group => group.items.length);
  const menuTitle = useRef<HTMLHeadingElement>(null);
  const prepRequested = useRef(false);
  const current = (href: string) => location === href;
  const moreActive = GROUPS.some(group => group.items.some(m => !m.flag && current(m.href)));
  useEffect(() => { setMoreOpen(false); }, [location]);

  useEffect(() => {
    if (!isLoading && !isError && !staff) {
      navigate("/staff/login", { replace: true });
    }
  }, [isLoading, isError, staff, navigate]);

  if (isError) {
    return <div className="staff-ui staff-editorial min-h-screen p-4"><div className="mx-auto max-w-xl"><StaffQueryError retry={refetch} /></div></div>;
  }

  if (isLoading || !staff) {
    return (
      <div className="staff-ui staff-editorial flex min-h-screen items-center justify-center gap-2 text-sm"
        role="status" style={{ color: "var(--s-muted)" }}>
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        직원 화면을 불러오는 중…
      </div>
    );
  }

  return (
    <div className="staff-ui staff-editorial min-h-screen staff-safe-bottom">
      <div className="mx-auto max-w-xl">
        {/* 헤더 — 선 없이 여백으로만 구분 */}
        <header className="flex items-start justify-between px-4 pb-1 pt-5">
          <div className="min-w-0">
            <div className="s-k">{greeting ? "안녕하세요" : subtitle || title}</div>
            <h1 className="staff-page-title mt-0.5">
              {greeting ? `${staff.name} 님` : title}
            </h1>
          </div>
          <button
            onClick={() => navigate("/staff/me")}
            className="flex h-11 w-11 shrink-0 items-center justify-center border border-[var(--s-hair)]"
            data-testid="button-open-profile"
            aria-label="내 정보"
          >
            <User className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </header>

        <main className="px-3.5 pb-4">{children}</main>
      </div>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="knit-menu staff-menu" aria-describedby={undefined}
          data-testid="sheet-staff-more"
          onOpenAutoFocus={e => { e.preventDefault(); menuTitle.current?.focus(); }}
          onCloseAutoFocus={e => {
            if (!prepRequested.current) return;
            prepRequested.current = false;
            const section = document.getElementById("staff-prep-section");
            if (!section) return;
            e.preventDefault();
            section.tabIndex = -1;
            section.focus({ preventScroll: true });
            section.scrollIntoView({ block: "start" });
          }}>
          <SheetTitle tabIndex={-1} ref={menuTitle}>직원 메뉴</SheetTitle>
          <nav aria-label="직원 더보기">
            <MenuSearch term={term} change={setTerm} hint="원두 재고, 근무표, 연차"
              count={groups.reduce((sum, group) => sum + group.items.length, 0)} />
            {groups.map(group => (
              <section key={group.title}>
                <h3>{group.title}</h3>
                <div className="knit-menu-list">
                  {group.items.map(m => {
                    const Icon = m.icon;
                    const prep = m.flag;
                    return (
                      <button type="button" key={m.label} data-testid={`more-staff-${m.label}`}
                        aria-current={!prep && current(m.href) ? "page" : undefined}
                        onClick={() => {
                          setMoreOpen(false);
                          if (prep && current(m.href)) {
                            prepRequested.current = true;
                            return;
                          }
                          if (prep) { try { sessionStorage.setItem(prep, "1"); } catch {} }
                          navigate(m.href);
                        }}>
                        <Icon size={17} aria-hidden="true" />
                        <span>{m.label}<small>{m.desc}</small></span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            <button hidden={!!term.trim()} type="button" className="knit-menu-logout" data-testid="more-staff-logout"
              onClick={async () => {
                if (!confirm("로그아웃 할까요?")) return;
                try { await apiRequest("POST", "/api/staff/logout"); } catch { /* 세션이 이미 끊겨도 로그인으로 보낸다 */ }
                queryClient.setQueryData(["/api/staff/me"], null);
                queryClient.clear();
                setMoreOpen(false);
                navigate("/staff/login", { replace: true });
              }}
            ><LogOut size={16} aria-hidden="true" />로그아웃</button>
          </nav>
        </SheetContent>
        <nav className="s-navwrap" aria-label="직원 메뉴">
          <div className="s-nav knit-tabs">
            {TABS.map((t) => {
              const active = location === t.href || (t.href === "/staff" && location === "/staff/attendance");
              const Icon = t.icon;
              return (
                <button
                  key={t.href}
                  onClick={() => { setMoreOpen(false); navigate(t.href); }}
                  aria-current={active ? "page" : undefined}
                  className={active ? "on" : ""}
                  data-testid={`tab-staff-${t.label}`}
                >
                  <Icon size={18} aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
            <SheetTrigger data-active={moreOpen || moreActive} className={moreOpen || moreActive ? "on" : ""}
              data-testid="tab-staff-more">
              <MoreHorizontal size={18} aria-hidden="true" />더보기
            </SheetTrigger>
          </div>
        </nav>
      </Sheet>
    </div>
  );
}
