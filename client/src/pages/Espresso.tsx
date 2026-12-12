import { Link } from "wouter";
import { PartnerEntry, markInquiryType } from "@/components/PartnerEntry";
import { EspressoLogCharts } from "@/components/EspressoLogCharts";

export default function Espresso() {
  return (
    <PartnerEntry layout="records" section="FROM THE BAR" title="에스프레소 추출 기록"
      description="니트커피 바리스타가 매장에서 기록한 원두별 추출량과 시간, 맛의 변화를 살펴보세요."
      back={<Link href="/login" data-testid="link-back-login">도매 홈</Link>}>
      <EspressoLogCharts />
      <div className="entry-next">
        <h2>매장에 맞는 원두가 궁금하신가요?</h2>
        <Link href="/inquiry" className="public-btn secondary" onClick={() => markInquiryType("wholesale")}>원두 납품 문의</Link>
      </div>
    </PartnerEntry>
  );
}
