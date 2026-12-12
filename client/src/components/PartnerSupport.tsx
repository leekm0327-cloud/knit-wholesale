import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Search } from "lucide-react";
import { AppHeader } from "./AppHeader";
import "../pages/partner-support.css";

const links = [
  ["/sample", "샘플 신청", "샘플"], ["/visit-setup", "방문 세팅", "세팅"], ["/chat", "1:1 문의"],
  ["/board", "게시판"], ["/news", "소식"], ["/help", "도움말"],
];

export function PartnerSupport({ title, description, page, children }: {
  title?: string;
  description?: ReactNode;
  page: "sample" | "visit" | "chat" | "board" | "news" | "story" | "help";
  children: ReactNode;
}) {
  const [path] = useLocation();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const active = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
  }, [path]);

  return (
    <div className="partner-editorial partner-support" data-support={page}>
      <AppHeader />
      <main>
        <nav ref={nav} className="support-nav" aria-label="파트너 지원 메뉴">
          {links.map(([href, label, compact]) => (
            <Link key={href} href={href} aria-label={label} aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>
              {compact ? <><span>{label}</span><span className="support-short">{compact}</span></> : label}
            </Link>
          ))}
        </nav>
        {title && <header className="support-heading">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </header>}
        {children}
      </main>
    </div>
  );
}

export function SupportError({ label, retry, busy }: {
  label: string;
  retry: () => void;
  busy: boolean;
}) {
  return <div className="support-error" role="alert">
    <p>{label}</p>
    <button type="button" disabled={busy} onClick={retry}>{busy ? "불러오는 중…" : "다시 시도"}</button>
  </div>;
}

export function SupportSearch({ query, onQuery, label, count }: {
  query: string;
  onQuery: (q: string) => void;
  label: string;
  count?: number;
}) {
  const field = useRef<HTMLInputElement>(null);
  return <div className="support-search" role="search">
    <Search size={17} aria-hidden="true" />
    <input ref={field} aria-label={label} type="search" placeholder={label}
      value={query} onChange={e => onQuery(e.target.value)} />
    {query && <button type="button" onClick={() => { onQuery(""); field.current?.focus(); }}>초기화</button>}
    {count !== undefined && <span role="status">{query.trim() ? "결과" : "전체"} {count}건</span>}
  </div>;
}
