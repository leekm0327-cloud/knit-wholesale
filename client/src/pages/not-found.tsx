import { Link, useLocation } from "wouter";

export default function NotFound() {
  const [location] = useLocation();
  const staff = location.startsWith("/staff");
  const admin = location.startsWith("/admin");
  const home = staff ? "/staff" : admin ? "/admin" : "/";

  return (
    <main className="knit-not-found">
      <div>
        <span>404</span>
        <h1>페이지를 찾을 수 없습니다</h1>
        <p>주소가 바뀌었거나 더 이상 제공하지 않는 페이지입니다.</p>
        <Link href={home} data-testid="button-notfound-home">
          {staff ? "직원 홈으로" : admin ? "관리자 홈으로" : "처음 화면으로"} →
        </Link>
      </div>
    </main>
  );
}
