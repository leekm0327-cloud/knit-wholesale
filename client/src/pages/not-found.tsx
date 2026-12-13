import { recoveryLinks } from "@/components/RecoveryLinks";
import { Link, useLocation } from "wouter";

export default function NotFound() {
  const [location] = useLocation();
  const links = recoveryLinks(location);
  return (
    <main className="knit-not-found">
      <div>
        <span>404</span>
        <h1>페이지를 찾을 수 없습니다</h1>
        <p>주소가 바뀌었거나 더 이상 제공하지 않는 페이지입니다.</p>
        <nav className="knit-recovery" aria-label="다른 화면 열기">
          {links.map(({href,label}, index) => (
            <Link key={href} href={href} data-testid={index === 0 ? "button-notfound-home" : undefined}>
              {label} →
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
