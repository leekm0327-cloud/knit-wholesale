import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { matchesSearch } from "@/lib/record-search";

const terms: Record<string, string> = {
  "/staff/schedule": "시프트 근무시간 근무자 맞교대",
  "/staff/manuals": "매뉴얼 레시피 제조 교육",
  "/staff/leave": "반차 휴가",
  "/staff/supply": "식자재 비품 구매 배송 환불",
  "/staff/supply/stock": "원두량 실측 부족 수량",
  "/staff/supply/bean-orders": "원두 발주 요청 배송 출고",
  "/staff/operations-calendar": "일정 달력",
  "/staff/store-performance": "매출 실적",
  "/statement": "거래 명세서 정산 입금 미수금",
  "/chat": "채팅 상담 일대일 메시지",
  "/sample": "샘플 원두",
  "/visit-setup": "매장 방문 세팅 셋팅",
  "/help": "자주 묻는 질문 이용 안내",
  "/news": "뉴스 소식 공지",
};

export function menuMatches(term: string, item: { href: string; label: string; desc?: string }) {
  return matchesSearch(term, [item.label, item.desc, terms[item.href]]);
}

export function MenuSearch({ term, change, count, hint }: {
  term: string; change: (value: string) => void; count: number; hint: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sheet = input.current?.closest<HTMLElement>(".knit-menu");
    const view = window.visualViewport;
    if (!sheet || !view) return;
    const resize = () => {
      const inset = Math.max(0, window.innerHeight - view.height - view.offsetTop);
      sheet.style.setProperty("--menu-bottom", inset + "px");
      sheet.style.setProperty("--menu-height", view.height + "px");
    };
    resize();
    view.addEventListener("resize", resize);
    view.addEventListener("scroll", resize);
    return () => {
      view.removeEventListener("resize", resize);
      view.removeEventListener("scroll", resize);
      sheet.style.removeProperty("--menu-bottom");
      sheet.style.removeProperty("--menu-height");
    };
  }, []);
  return <>
    <div className="knit-menu-search">
      <Search size={16} aria-hidden />
      <input ref={input} type="search" autoComplete="off" enterKeyHint="search" aria-label="더보기 메뉴 검색"
        placeholder={hint} value={term} onChange={e => change(e.target.value)}
        onKeyDown={e => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing || !term.trim()) return;
          e.preventDefault();
          const links = e.currentTarget.closest("nav")?.querySelectorAll<HTMLElement>(".knit-menu-list > :is(a,button)");
          if (links?.length === 1) links[0].click();
          else links?.[0]?.focus();
        }}/>
      {term && <button type="button" aria-label="메뉴 검색 지우기" onClick={() => {
        change("");
        input.current?.focus();
      }}><X size={17} aria-hidden /></button>}
    </div>
    <p role="status" className="knit-menu-status">
      {term.trim() && (count ? "메뉴 " + count + "개" : "일치하는 메뉴가 없습니다. 다른 단어로 찾아보세요.")}
    </p>
  </>;
}
