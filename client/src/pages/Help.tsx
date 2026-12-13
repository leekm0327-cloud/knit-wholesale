import { partnerSearch } from "@/components/PartnerFind";
import { PartnerSupport, SupportSearch } from "@/components/PartnerSupport";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Download, FileText, LogIn, KeyRound, ShoppingBag, ClipboardList, Pencil, X, UserCog, HelpCircle } from "lucide-react";

const sections = [
  { id: "register", title: "1. 거래처 가입", icon: UserCog },
  { id: "login", title: "2. 로그인", icon: LogIn },
  { id: "forgot", title: "3. 비밀번호 재설정", icon: KeyRound },
  { id: "order", title: "4. 원두 발주", icon: ShoppingBag },
  { id: "orders", title: "5. 주문 내역 확인", icon: ClipboardList },
  { id: "edit", title: "6. 주문 수정", icon: Pencil },
  { id: "cancel", title: "7. 주문 취소", icon: X },
  { id: "account", title: "8. 내 정보 변경", icon: UserCog },
  { id: "faq", title: "9. 자주 묻는 질문", icon: HelpCircle },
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
          <Button asChild size="lg" className="shrink-0" data-testid="button-download-pdf">
            <a href="/knit_wholesale_manual.pdf" download>
              <Download className="mr-2 h-4 w-4" />
              PDF 매뉴얼 다운로드
            </a>
          </Button>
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
            <section id="register" tabIndex={-1}>
              <H2>1. 거래처 가입</H2>
              <P>
                니트커피 도매 사이트는 <b>거래처 등록 후</b> 사용하실 수 있어요. 회원가입 페이지에서 직접 등록하시거나,
                니트커피로 연락 주시면 도와드릴게요.
              </P>

              <H3>가입 페이지에서 입력하는 정보</H3>
              <Bullets
                items={[
                  <><b>상호명</b> · 카페/매장 이름 (로그인 ID로도 사용해요)</>,
                  <><b>대표자/담당자명</b> · 실제 연락 가능한 분</>,
                  <><b>연락처</b> · 휴대폰 번호</>,
                  <><b>이메일</b> · 1개만 등록해요. 비밀번호 재설정 시 사용돼요</>,
                  <><b>사업자등록번호</b> · 세금계산서 발행용 (선택)</>,
                  <><b>기본 배송지</b> · 발주 시 자동으로 입력돼요</>,
                  <><b>비밀번호</b> · 6자 이상</>,
                ]}
              />
              <Tip>
                결제 방식 같은 별도 설정은 없어요. 가입 후 첫 발주 시 사장님이 거래 조건을 확인해 드려요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 2. 로그인 */}
            <section id="login" tabIndex={-1}>
              <H2>2. 로그인</H2>
              <P>로그인 페이지에서 <b>상호명</b>과 <b>비밀번호</b>를 입력하면 돼요.</P>
              <Steps
                items={[
                  <>주소창에 사이트 URL 입력 → 로그인 화면 자동 표시</>,
                  <>가입할 때 입력한 <b>상호명</b> 입력 (예: 테스트카페)</>,
                  <><b>비밀번호</b> 입력 후 <b>로그인</b> 버튼 클릭</>,
                  <>로그인 후 <b>발주</b>에서 상품 목록을 확인할 수 있어요</>,
                ]}
              />
              <Tip variant="note">
                상호명이 기억나지 않으면 니트커피(knitcoffee00@gmail.com)로 연락 주세요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 3. 비번 재설정 */}
            <section id="forgot" tabIndex={-1}>
              <H2>3. 비밀번호 재설정</H2>
              <P>비밀번호를 잊으셨다면 가입할 때 등록한 이메일로 재설정할 수 있어요.</P>
              <Steps
                items={[
                  <>로그인 화면에서 <b>비밀번호 찾기</b> 클릭</>,
                  <>가입할 때 등록한 <b>이메일 주소</b> 입력 → <b>재설정 링크 요청</b></>,
                  <>이메일 받은 편지함 확인 → 메일 안의 <b>재설정 링크</b> 클릭</>,
                  <>새 비밀번호 입력 (6자 이상) → <b>비밀번호 변경</b></>,
                  <>변경된 비밀번호로 다시 로그인</>,
                ]}
              />
              <Tip variant="warn">
                재설정 링크는 <b>발송 후 1시간 동안만</b> 유효해요. 메일이 안 보이면 스팸함도 확인해 보세요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 4. 발주 */}
            <section id="order" tabIndex={-1}>
              <H2>4. 원두 발주</H2>
              <Steps items={[
                <>모바일에서는 <b>발주</b>, PC에서는 <b>상품 발주</b>를 선택하세요. 상품명이나 향미를 검색할 수 있어요.</>,
                <>수량을 입력하고 <b>선택 품목</b>에서 확인하세요. 검색 결과에 보이지 않는 상품도 선택한 수량이 유지돼요. <b>담고 확인</b>을 누르면 기존 장바구니에 더해져요.</>,
                <>장바구니에서 수량과 요청사항을 확인하고 <b>주문 최종 확인</b>을 누르세요.</>,
                <>배송지와 부가세를 포함한 금액을 확인한 뒤 <b>이 내용으로 주문</b>을 누르세요. 합산 주문은 <b>기존 주문에 추가</b>로 표시돼요.</>,
                <>주문을 마치면 거래명세서에서 입금 계좌와 금액을 확인할 수 있어요.</>,
              ]} />
              <Tip>지난 주문의 <b>수량 불러오기</b>를 누르면 현재 판매 중인 상품을 기준으로 수량이 채워져요. 달라진 단가나 빠진 품목이 있는지 확인해 주세요.</Tip>
              <Tip variant="note">
                주문 확정 후 <b>1~2영업일 내</b> 출고돼요. 입금 확인이 늦어지면 출고도 지연될 수 있어요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 5. 주문 내역 */}
            <section id="orders" tabIndex={-1}>
              <H2>5. 주문 내역 확인</H2>
              <P>주문번호, 상품명 또는 송장번호로 주문을 찾을 수 있어요. 송장번호는 공백이나 하이픈을 빼고 입력해도 돼요.</P>
              <Bullets items={[
                <>주문 상태와 기간을 함께 선택하면 원하는 주문만 볼 수 있어요.</>,
                <><b>주문 상세</b>에서 상자별로 배송을 조회하거나 송장번호를 복사할 수 있어요.</>,
                <>주문이 <b>접수됨</b> 상태일 때는 주문 상세에서 수정하거나 취소할 수 있어요.</>,
              ]} />
              <H3>거래명세서와 거래내역서</H3>
              <P>주문 한 건의 품목과 금액은 <b>거래명세서</b>에서, 일정 기간의 주문과 입금 내역은 <b>거래내역서</b>에서 확인하세요. 두 문서 모두 인쇄하거나 PDF로 저장할 수 있어요.</P>
              <div className="help-order-links">
                <Link href="/orders">주문 내역 보기</Link>
                <Link href="/statement">거래내역서 조회</Link>
              </div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 6. 주문 수정 */}
            <section id="edit" tabIndex={-1}>
              <H2>6. 주문 수정</H2>
              <P><b>"접수됨" 상태</b>의 주문만 수정할 수 있어요. 출고 준비가 시작되면 수정이 막혀요.</P>
              <Steps
                items={[
                  <>주문 내역에서 수정할 주문의 상세 화면 열기</>,
                  <><b>주문 수정</b> 버튼 클릭</>,
                  <>수량 조정 / 품목 삭제 / 요청 사항 변경</>,
                  <><b>저장</b> 클릭 → 변경 내용 반영</>,
                ]}
              />
              <Tip variant="warn">
                상태가 <b>"준비중"</b>으로 바뀌면 수정 버튼이 사라져요. 급하게 변경이 필요하면 니트커피로 바로 연락 주세요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 7. 주문 취소 */}
            <section id="cancel" tabIndex={-1}>
              <H2>7. 주문 취소</H2>
              <P><b>접수됨</b> 상태에서만 취소할 수 있어요. 취소한 주문은 복구할 수 없어요.</P>
              <Steps
                items={[
                  <>주문 내역에서 취소할 주문의 상세 화면 열기</>,
                  <><b>주문 취소</b> 버튼 클릭</>,
                  <>취소할 주문이 맞는지 다시 확인한 뒤 <b>주문 취소</b> 선택</>,
                  <>이미 입금하신 경우 환불 받을 계좌 알려주세요</>,
                ]}
              />
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 8. 내 정보 */}
            <section id="account" tabIndex={-1}>
              <H2>8. 내 정보 변경</H2>
              <P>우측 상단 <b>사람 아이콘</b> 클릭 → 내 정보 페이지로 이동해요.</P>

              <H3>거래 잔액</H3>
              <P>
                상단에 <b>누적 청구 / 누적 입금 / 잔액</b>이 표시돼요. 금액이 궁금하시면 월별 거래내역서에서 발주와 입금 내역을 비교해 보세요.
              </P>

              <H3>기본 정보 변경 (변경 가능)</H3>
              <Bullets
                items={[
                  <>상호명, 담당자명, 연락처, 사업자등록번호, 기본 배송지</>,
                  <>비밀번호 변경 (현재 비밀번호 → 새 비밀번호)</>,
                ]}
              />

              <Tip>
                이메일은 세금계산서 발행·주문 알림·비밀번호 재설정 안내에 모두 사용돼요. 담당자가 바뀌면 직접 수정해주세요.
              </Tip>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 9. FAQ */}
            <section id="faq" tabIndex={-1}>
              <H2>9. 자주 묻는 질문</H2>

              <div className="mt-5 space-y-5">
                {[
                  {
                    q: "최소 주문 수량이 있나요?",
                    a: "원두는 1kg 단위로 담되, 한 번에 총 5kg 이상부터 주문할 수 있어요. (샘플 제외)",
                  },
                  {
                    q: "분쇄해서 보내주실 수 있나요?",
                    a: "분쇄가 필요하시면 주문 전에 1:1 문의로 원두와 추출 도구를 알려주세요. 분쇄 가능 여부를 확인해 드릴게요.",
                  },
                  {
                    q: "배송은 얼마나 걸리나요?",
                    a: "주문·입금 확인 후 보통 1~2영업일 내 출고돼요. 지역에 따라 추가 1~2일 소요될 수 있어요.",
                  },
                  {
                    q: "퀵 배송은 어떻게 요청하나요?",
                    a: "장바구니에서 퀵 요청을 선택해 주세요. 퀵 배송 비용은 착불이며, 주문 최종 확인에서 수령 방법을 확인할 수 있어요.",
                  },
                  {
                    q: "세금계산서는 자동 발행되나요?",
                    a: "네, 매월 정해진 날짜에 일괄 발행돼요. 내 정보에 등록된 이메일로 받아보실 수 있어요.",
                  },
                  {
                    q: "주문을 잘못했어요, 어떻게 하죠?",
                    a: "'접수됨' 상태면 주문 상세에서 직접 수정/취소 가능해요. '준비중' 이후라면 니트커피로 바로 연락 주세요.",
                  },
                  {
                    q: "비밀번호를 자주 잊어버려요.",
                    a: "로그인 화면의 '비밀번호 찾기' 링크로 언제든 재설정할 수 있어요. 가입 이메일이 살아있어야 해요.",
                  },
                  {
                    q: "여러 매장이 있는데 한 계정으로 써도 되나요?",
                    a: "가능은 하지만, 매장별 계정 분리를 권장해요. 배송지/잔액 관리가 깔끔해져요.",
                  },
                  {
                    q: "원두 외 다른 제품도 살 수 있나요?",
                    a: "현재는 원두 위주이지만, 부자재/장비 문의는 니트커피로 직접 연락 주세요.",
                  },
                  {
                    q: "문의는 어디로 하나요?",
                    a: (
                      <>
                        이메일{" "}
                        <a
                          href="mailto:knitcoffee00@gmail.com"
                          className="underline decoration-foreground/40 underline-offset-2 hover:decoration-foreground"
                        >
                          knitcoffee00@gmail.com
                        </a>
                        {" "}로 보내주시면 가장 빨라요.
                      </>
                    ),
                  },
                ].map((item, i) => (
                  <details key={i}>
                    <summary>{item.q}</summary>
                    <div>{item.a}</div>
                  </details>
                ))}
              </div>
              <button type="button" className="help-back" onClick={() => jump("help-index")}>목차로 ↑</button>
            </section>

            {/* 푸터 안내 */}
            <footer className="help-download mt-8 border-t border-border pt-6">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <div className="font-display text-base font-semibold text-foreground">
                      인쇄해두고 보고 싶으세요?
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    PDF의 화면과 버튼 이름은 현재 사이트와 다를 수 있어요.
                  </p>
                </div>
                <Button asChild variant="outline" data-testid="button-download-pdf-footer">
                  <a href="/knit_wholesale_manual.pdf" download>
                    <Download className="mr-2 h-4 w-4" />
                    PDF 다운로드
                  </a>
                </Button>
              </div>
            </footer>
          </article>
        </div>
    </PartnerSupport>
  );
}
