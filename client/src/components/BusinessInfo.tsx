import { Link } from "wouter";
import "./business-info.css";

/** 사업자 정보. 바뀌면 StatementDoc.tsx 와 index.html 의 구조화 데이터도 함께 고친다. */
export function BusinessInfo() {
  return (
    <address className="business-info">
      <strong>니트 커피</strong>
      <p><span>대표 이강민</span> <span>사업자등록번호 714-21-01743</span></p>
      <p><span>통신판매업 2024-서울중구-0555</span> <span>호스팅 Railway</span></p>
      <p>서울특별시 중구 소월로2길 30 남산트라팰리스 1층 107호</p>
      <p><a href="tel:07077170613">070-7717-0613</a> <a href="mailto:knitcoffee00@gmail.com">knitcoffee00@gmail.com</a></p>
    </address>
  );
}

export function PrivacyLink() {
  return <Link href="/privacy" className="privacy-link" data-testid="link-privacy">개인정보 처리방침</Link>;
}

/** 로그인 전에 보는 화면의 하단 (.knit-public 안에서 쓴다) */
export function PublicFooter({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="landing-footer">
      <div className="landing-wrap footer-row">
        <BusinessInfo />
        <div className="footer-links"><PrivacyLink />{children}</div>
      </div>
    </footer>
  );
}
