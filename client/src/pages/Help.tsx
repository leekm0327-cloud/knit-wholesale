import { partnerSearch } from "@/components/PartnerFind";
import { PartnerSupport, SupportSearch } from "@/components/PartnerSupport";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { LogIn, ShoppingBag, Pencil, Truck, FileText, Gift, UserCog, HelpCircle } from "lucide-react";

const sections = [
  { id: "start", title: "1. 가입과 로그인", icon: LogIn },
  { id: "sample", title: "2. 무료 샘플", icon: Gift },
  { id: "order", title: "3. 주문하기", icon: ShoppingBag },
  { id: "edit", title: "4. 수정과 취소", icon: Pencil },
  { id: "status", title: "5. 주문 상태와 배송", icon: Truck },
  { id: "papers", title: "6. 명세서와 세금계산서", icon: FileText },
  { id: "account", title: "7. 내 정보", icon: UserCog },
  { id: "faq", title: "8. 자주 묻는 질문", icon: HelpCircle },
];

/** 주문 내역에 나오는 상태 이름 그대로 (CustomerShipping.tsx의 customerOrderState) */
const states = [
  ["접수됨", "주문을 받았습니다. 이때만 직접 수정하거나 취소하실 수 있습니다."],
  ["출고 준비 중", "주문이 확정되어 준비하고 있습니다."],
  ["송장 등록", "송장번호가 등록되었습니다. 주문 상세에서 배송을 조회하실 수 있습니다."],
  ["부분 출고", "일부만 먼저 출고되었습니다. 나머지는 출고되면 추가로 표시됩니다."],
  ["출고 등록 완료 · 발송 확인", "모두 출고되었습니다."],
  ["배송 정보 확인 중", "니트커피에서 배송 정보를 확인하고 있습니다."],
  ["취소됨", "취소된 주문입니다. 되돌릴 수 없으니 필요하시면 새로 주문해 주세요."],
];

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
      {children}
    </h2>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mt-8 font-display text-lg font-semibold text-foreground">{children}</h3>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 leading-relaxed text-foreground/85">{children}</p>;
}

function Tip({ children, variant = "tip" }: { children: React.ReactNode; variant?: "tip" | "warn" | "note" }) {
  const label = { tip: "안내", warn: "주의", note: "참고" }[variant];
  return (
    <div className="support-tip" data-tip={variant}>
      <strong>{label}</strong>
      {children}
    </div>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mt-4 space-y-3">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex h-6 w-5 shrink-0 items-center font-ui text-sm font-semibold">
            {i + 1}
          </span>
          <div className="flex-1 leading-relaxed text-foreground/85">{it}</div>
        </li>
      ))}
    </ol>
  );
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="mt-3 space-y-1.5">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2 leading-relaxed text-foreground/85">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-foreground/60" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Help() {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<Record<string, string>>({});
  useEffect(() => {
    setIndex(Object.fromEntries(sections.map(({ id }) => [
      id, document.getElementById(id)?.textContent?.toLowerCase().replace(/\s/g, "") ?? "",
    ])));
  }, []);
  const match = partnerSearch(query);
  const matches = sections.filter(({ id }) => match([index[id]]));
  function jump(id: string) {
    const section = document.getElementById(id);
    if (query.trim()) {
      section?.querySelectorAll("details").forEach(detail => {
        if (match([detail.textContent])) detail.open = true;
      });
    }
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }

  return (
    <PartnerSupport page="help" title="거래처 도움말">
        <div className="help-actions">
          <Link href="/catalog">상품 발주 →</Link>
          <Link href="/orders">주문 내역 →</Link>
          <Link href="/chat">1:1 문의 →</Link>
        </div>

        <div className="help-grid">
          <aside id="help-index" tabIndex={-1}>
            <SupportSearch label="도움말 검색" query={query} onQuery={setQuery} count={matches.length} />
            <nav aria-label="도움말 목차">
              {matches.map(({ id, title, icon: Icon }) => (
                <button key={id} type="button" onClick={() => jump(id)}>
                  <Icon size={16} aria-hidden="true" />{title}
                </button>
              ))}
            </nav>
            {!matches.length && <p>다른 단어로 검색하거나 <Link href="/chat">1:1 문의</Link>를 이용해 주세요.</p>}
          </aside>
          <article>
            <section id="start" tabIndex={-1}>
              <H2>1. 가입과 로그인</H2>
              <P>니트커피와 정기적으로 거래하는 카페와 매장을 위한 사이트입니다. 가입하실 때 정한 <b>상호명</b>이 로그인 아이디가 됩니다.</P>
              <H3>가입</H3>
              <Bullets items={[
                <><b>꼭 필요한 정보</b> · 상호명, 담당자명, 연락처, 이메일, 비밀번호(6자 이상)</>,
                <><b>나중에 적어도 되는 정보</b> · 사업자등록번호, 기본 배송지</>,
              ]} />
              <Tip>사업자등록번호는 무료 샘플 신청과 세금계산서 발행에, 기본 배송지는 주문에 필요합니다. 가입한 뒤 내 정보에서 추가하실 수 있습니다.</Tip>
              <H3>여러 거래처를 쓰실 때</H3>
              <P>로그인할 때 <b>개인 기기에서 로그인 유지 및 계정 기억</b>을 선택하시면 다음부터 비밀번호 없이 계정을 바꾸실 수 있습니다. 함께 쓰는 기기에서는 선택하지 마세요.</P>
              <H3>비밀번호를 잊으셨을 때</H3>
              <P>로그인 화면의 <b>비밀번호 찾기</b>에 가입한 이메일을 적으시면 재설정 링크를 보내 드립니다. 링크는 <b>1시간 동안</b> 쓸 수 있습니다. 메일이 보이지 않으면 스팸함도 확인해 주세요.</P>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="sample" tabIndex={-1}>
              <H2>2. 무료 샘플</H2>
              <P>승인된 거래처에 <b>한 번</b>, 원두를 최대 2종까지 각 500g씩 무료로 보내 드립니다.</P>
              <Steps items={[
                <><b>샘플 신청</b> 화면을 여세요. 승인 전이라면 사업자등록번호를 입력해 바로 승인받으실 수 있습니다.</>,
                <>받아 보실 원두를 고르고 신청해 주세요.</>,
                <>확인한 뒤 기본 배송지로 보내 드립니다.</>,
              ]} />
              <div className="help-order-links"><Link href="/sample">샘플 신청하기</Link></div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="order" tabIndex={-1}>
              <H2>3. 주문하기</H2>
              <Steps items={[
                <><b>상품 발주</b>에서 수량을 입력하세요. 상품명, 원산지, 향미로 찾으실 수 있습니다.</>,
                <><b>담고 확인</b>을 누르면 장바구니에 담깁니다. 이미 담아 둔 상품은 수량이 더해집니다.</>,
                <>장바구니에서 수량과 요청사항을 확인하고 <b>주문 최종 확인</b>을 누르세요.</>,
                <>배송지와 부가세를 포함한 금액을 확인한 뒤 주문해 주세요. 주문하면 거래명세서와 입금 계좌가 나옵니다.</>,
              ]} />
              <H3>최소 주문</H3>
              <P>원두는 여러 종류를 합쳐 <b>5kg부터</b> 주문하실 수 있습니다. 테니타 잎차 30g은 세 가지 차를 섞어 <b>6개부터</b>, 200g은 한 봉부터 가능합니다. 다른 상품도 최소 수량이 따로 있으면 장바구니에서 알려 드립니다.</P>
              <H3>같은 날 추가 주문</H3>
              <P>먼저 넣은 주문이 아직 <b>접수됨</b>이면 하나로 합쳐집니다. 원두 5kg도 두 주문을 더해 계산하므로 1kg만 추가하실 수 있습니다. 배송지, 요청사항, 퀵 요청은 합쳐진 주문에 함께 적용되니 최종 확인에서 봐 주세요.</P>
              <H3>지난번과 똑같이 주문하기</H3>
              <P>상품 발주 화면의 <b>수량 불러오기</b>나 주문 상세의 <b>이 주문 다시 담기</b>를 누르세요. 가격은 지금 판매가로 계산합니다.</P>
              <H3>배송지를 바꾸려면</H3>
              <P>주문은 <b>기본 배송지</b>로 갑니다. 주문하기 전에 최종 확인의 <b>배송지 수정</b>을 눌러 바꿔 주세요. 한 번만 다른 곳으로 받으실 때도 같으며, 받으신 뒤 원래 주소로 돌려놓아 주세요.</P>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="edit" tabIndex={-1}>
              <H2>4. 수정과 취소</H2>
              <P><b>접수됨</b> 상태에서만 주문 상세의 <b>주문 수정</b>과 <b>주문 취소</b>를 쓰실 수 있습니다.</P>
              <Tip variant="warn">원두 주문은 접수 후 30초 안에 자동으로 확정될 수 있습니다. 이때는 최종 확인 화면에 안내가 나옵니다. 주문하기 전에 수량과 배송지를 한 번 더 확인해 주세요.</Tip>
              <P>확정된 뒤 바꾸실 일이 있으면 <b>1:1 문의</b>로 바로 알려 주세요. 이미 출고된 주문은 바꾸기 어려울 수 있습니다. 취소한 주문에 입금하셨다면 환불받으실 계좌도 함께 적어 주세요.</P>
              <div className="help-order-links"><Link href="/orders">주문 내역 보기</Link><Link href="/chat">1:1 문의하기</Link></div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="status" tabIndex={-1}>
              <H2>5. 주문 상태와 배송</H2>
              <P>주문 내역에서 주문번호, 상품명, 송장번호로 찾거나 상태와 기간으로 골라 보실 수 있습니다.</P>
              <dl className="help-states">
                {states.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
              </dl>
              <P>주문과 입금을 확인한 뒤 보통 <b>1~2영업일 안에</b> 출고합니다. 지역에 따라 배송에 1~2일이 더 걸릴 수 있습니다.</P>
              <H3>퀵으로 받으실 때</H3>
              <P>장바구니에서 <b>퀵 요청</b>을 선택해 주세요. 비용은 착불입니다. 급하시면 카카오톡 채널로도 알려 주세요.</P>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="papers" tabIndex={-1}>
              <H2>6. 명세서와 세금계산서</H2>
              <Bullets items={[
                <><b>거래명세서</b> · 주문 한 건의 품목, 금액, 입금 계좌를 보여 줍니다. 주문 상세에서 여실 수 있습니다.</>,
                <><b>거래내역서</b> · 정한 기간의 주문과 입금, 남은 잔액을 보여 줍니다.</>,
                <><b>세금계산서</b> · 매월 한 번 모아서 발행하며, 내 정보에 적힌 이메일로 보내 드립니다.</>,
              ]} />
              <P>거래명세서와 거래내역서는 인쇄하거나 PDF로 저장하실 수 있습니다.</P>
              <div className="help-order-links"><Link href="/statement">거래내역서 보기</Link></div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="account" tabIndex={-1}>
              <H2>7. 내 정보</H2>
              <P>내 정보에서 거래 잔액을 확인하고 상호, 담당자명, 연락처, 사업자등록번호, 이메일, 기본 배송지, 비밀번호를 바꾸실 수 있습니다.</P>
              <Tip variant="note">상호를 바꾸면 <b>로그인 아이디도 새 상호로</b> 바뀝니다. 이메일은 주문 안내, 세금계산서, 비밀번호 재설정에 함께 쓰니 담당자가 바뀌면 수정해 주세요.</Tip>
              <div className="help-order-links"><Link href="/account">내 정보 열기</Link></div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            <section id="faq" tabIndex={-1}>
              <H2>8. 자주 묻는 질문</H2>
              <div className="mt-5 space-y-5">
                {[
                  { q: "분쇄해서 받을 수 있나요?", a: "주문하기 전에 1:1 문의로 원두와 추출 도구를 알려 주세요. 가능 여부를 확인해 드립니다." },
                  { q: "카드로 결제할 수 있나요?", a: "이 사이트는 계좌 입금으로 거래합니다. 주문한 뒤 거래명세서에 나오는 계좌로 입금해 주세요." },
                  { q: "입금했는데 잔액이 그대로예요.", a: "니트커피에서 입금을 확인한 뒤 반영합니다. 하루가 지나도 그대로면 입금자명과 금액을 1:1 문의로 알려 주세요." },
                  { q: "단가가 전과 달라요.", a: "지난 주문을 다시 담아도 지금 판매가로 계산합니다. 확인이 필요하시면 주문하기 전에 1:1 문의로 알려 주세요." },
                  { q: "매장이 여러 곳인데 한 계정으로 써도 되나요?", a: "매장마다 계정을 나누시는 편이 좋습니다. 배송지와 잔액이 매장별로 정리됩니다." },
                  { q: "필요할 때만 가끔 사고 싶어요.", a: <><a href="https://partner.knitcoffee.co.kr" className="underline underline-offset-4">Partner</a>를 이용해 주세요. 회원 가입은 따로 하셔야 합니다.</> },
                  { q: "어디로 문의하나요?", a: <><Link href="/chat" className="underline underline-offset-4">1:1 문의</Link>를 남겨 주세요. 이메일은 <a href="mailto:knitcoffee00@gmail.com" className="underline underline-offset-4">knitcoffee00@gmail.com</a>입니다.</> },
                ].map(item => (
                  <details key={item.q}>
                    <summary>{item.q}</summary>
                    <div>{item.a}</div>
                  </details>
                ))}
              </div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>
          </article>
        </div>
    </PartnerSupport>
  );
}
