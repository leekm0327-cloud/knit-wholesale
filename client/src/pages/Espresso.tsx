import { Link } from "wouter";
import { StackedLogo } from "@/components/Logo";
import { EspressoLogCharts } from "@/components/EspressoLogCharts";
import "./landing.css";

export default function Espresso() {
  return (
    <main className="knit-public">
      <div className="public-form-wrap wide">
        <header className="public-form-heading">
          <StackedLogo size={64} />
          <p className="public-kicker">KNIT COFFEE / FROM THE BAR</p>
          <h1>매장에서 쌓은 에스프레소 추출 기록</h1>
          <p>니트커피 바리스타가 세팅마다 측정한 추출 기록을 모아 보여드립니다. 매장 환경에 맞는 레시피를 고민할 때 참고하세요.</p>
        </header>
        <EspressoLogCharts />
        <Link href="/login" className="public-back" data-testid="link-back-login">← 도매 소개 및 거래처 로그인</Link>
      </div>
    </main>
  );
}
