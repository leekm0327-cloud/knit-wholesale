import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { PublicFooter } from "@/components/BusinessInfo";
import { SAVED_ACCOUNTS_KEY } from "@/lib/savedAccounts";
import { ArrowDown, ArrowUpRight, Loader2 } from "lucide-react";
import { EntryInput, markInquiryType } from "@/components/PartnerEntry";

// 공개 소개 페이지가 읽는 원두 정보 — /api/public/blends
// 단가는 내려오지 않고, 상품 관리에서 고치면 이 화면도 함께 바뀐다.
type PublicBlend = {
  id: number;
  name: string;
  tagline: string;
  flavorNotes: string;
  roastLevel: string;
  components: { name: string; ratio: string }[];
};

// 하우스 블렌드 영문 표기 — 상품 데이터에는 한글 이름만 있어 여기서 맞춘다.
// 목록에 없는 블렌드는 한글 이름을 그대로 쓴다.
const BLEND_EN: Record<string, string> = {
  "울 블렌드": "Wool Blend",
  "코튼 블렌드": "Cotton Blend",
  "실크 블렌드": "Silk Blend",
};
const baseName = (n: string) => n.replace(/\s*\d+(kg|g).*$/, "").trim();

// 기존 원두 소개를 바탕으로 정리한 추천 메뉴
const RECOMMENDED: Record<string, string> = {
  "울 블렌드": "아메리카노 · 라떼 · 베리에이션",
  "코튼 블렌드": "밸런스 있는 하우스 에스프레소",
  "실크 블렌드": "과일 향이 돋보이는 블랙커피",
};

const PARTNERS = [
  { name: "DEPI", region: "경기도 김포시" },
  { name: "Bamboogil", region: "경상남도 산청군" },
  { name: "NOZ Coffee", region: "서울 양재동" },
  { name: "The Bread Residence", region: "서울 문정동" },
  { name: "Hinter Haus", region: "경기도 안양시" },
];

export default function Login() {
  const [, navigate] = useLocation();
  const { user: loggedIn, isLoading: authLoading } = useAuth();

  // 이미 로그인된 상태로 이 주소에 들어오면 카탈로그로 보낸다.
  // 단, '다른 계정 추가 로그인'으로 왔거나 관리자로 로그인된 경우는 그대로 둔다.
  const [addAccount] = useState(() => {
    try {
      const v = sessionStorage.getItem("knit.addAccount") === "1";
      if (v) sessionStorage.removeItem("knit.addAccount");
      return v;
    } catch {
      return false;
    }
  });
  const isAdminSession = (loggedIn as any)?.role === "admin";
  useEffect(() => {
    if (!addAccount && !authLoading && loggedIn && !isAdminSession) navigate(loggedIn.role === "roastery" ? "/roastery/shipping" : "/catalog");
  }, [addAccount, authLoading, loggedIn, isAdminSession, navigate]);

  const [businessName, setBusinessName] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const submitting = useRef(false);

  const { data: blends, isLoading: blendsLoading, isError: blendsError, refetch: retryBlends } = useQuery<PublicBlend[]>({ queryKey: ["/api/public/blends"] });

  const [openBlends, setOpenBlends] = useState<number[]>([]);
  const detailIds = (blends ?? []).filter(b => b.tagline || b.components?.length).map(b => b.id);
  const allOpen = detailIds.length > 0 && detailIds.every(id => openBlends.includes(id));

  useLayoutEffect(() => {
    if (addAccount || window.history.state?.partnerLogin) {
      const panel = document.getElementById("partner-login");
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: "nearest" });
    } else {
      window.scrollTo(0, 0);
    }
  }, [addAccount]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setLoginError("");
    try {
      const res = await apiRequest("POST", "/api/auth/login", { businessName, password, rememberMe, saveAccount: rememberMe || addAccount });
      const user = await res.json();
      queryClient.setQueryData(["/api/auth/me"], user);
      await queryClient.refetchQueries({ queryKey: ["/api/auth/me"] });
      queryClient.removeQueries({ queryKey: SAVED_ACCOUNTS_KEY });
      navigate(user?.role === "roastery" ? "/roastery/shipping" : "/catalog");
    } catch (err) {
      setLoginError(errMsg(err));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  function markSampleIntent() {
    try { sessionStorage.setItem("knit.sampleIntent", "1"); } catch {}
  }
  function markNormalRegistration() {
    try { sessionStorage.removeItem("knit.sampleIntent"); } catch {}
  }

  function goTo(id: string) {
    const section = document.getElementById(id);
    (id === "partner-login" ? document.getElementById("businessName") : section)?.focus({ preventScroll: true });
    section?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  return (
    <div className="knit-landing knit-public knit-editorial">
      <header className="landing-header"><div className="landing-wrap landing-bar">
        <img className="landing-logo" src="/knit-logo-horizontal.svg" alt="니트커피" width="112" height="28" />
        <nav aria-label="도매 사이트 소개">
          <button type="button" onClick={() => goTo("our-coffee")}>원두 비교</button>
          <button type="button" onClick={() => goTo("knit-consulting")}>컨설팅</button>
          <button className="entry-jump" type="button" onClick={() => goTo("partner-login")}>로그인</button>
        </nav>
      </div></header>

      <main>
        <div className="landing-wrap entry-grid">
          <div className="entry-intro">
            <p className="public-kicker" lang="en">KNIT COFFEE / WHOLESALE</p>
            <h1>매장에 맞는 원두를<br />먼저 맛보세요</h1>
            <p className="entry-copy">니트커피와 정기 거래하는 매장의 주문 사이트입니다.<br />원두 선택부터 매장에서의 첫 추출까지 함께합니다.</p>
            <dl className="entry-terms">
              <div><dt>최소 발주량</dt><dd>5kg</dd></div>
              <div><dt>무료 샘플</dt><dd>최대 2종 <span>· 각 500g</span></dd></div>
            </dl>
            <div className="public-actions">
              <Link className="public-btn" href="/register" onClick={markSampleIntent}>무료 샘플 신청 <ArrowUpRight size={16} aria-hidden="true" /></Link>
              <Link className="public-link entry-contact" href="/inquiry" onClick={() => markInquiryType("wholesale")}>원두 납품 문의 <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </div>
            <div className="entry-note">
              <span>샘플은 사업자 승인을 받은 거래처당 1회 제공됩니다.</span>
              <button type="button" className="editorial-action" onClick={() => goTo("sample-terms")}>신청 조건 <ArrowDown size={14} aria-hidden="true" /></button>
            </div>
            <p className="entry-partner">
              <span>필요할 때만 구매하시나요?</span>
              <a href="https://partner.knitcoffee.co.kr/" data-testid="link-partner-site">Partner에서 구매하기 <ArrowUpRight size={16} aria-hidden="true" /></a>
            </p>
          </div>
          <section className="login-panel" id="partner-login" tabIndex={-1} aria-labelledby="partner-login-title">
            <h2 id="partner-login-title">{addAccount ? "거래처 계정 추가" : "거래처 로그인"}</h2>
            <p className="panel-intro">{addAccount ? "개인 기기에서만 사용하세요. 로그인하면 이 기기에 계정이 저장되며, 비밀번호는 저장하지 않습니다." : "발주와 배송 조회, 거래명세서 확인이 가능합니다."}</p>
            {loggedIn && (
              <p className="public-note">현재 <strong>{loggedIn.businessName || loggedIn.email}</strong> 계정으로 로그인되어 있습니다.</p>
            )}
            <form onSubmit={submit}>
              <div className="public-field">
                <label htmlFor="businessName">상호명 (로그인 ID)</label>
                <input id="businessName" name="username" autoComplete="username" autoCapitalize="none" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="예: 니트커피" required data-testid="input-business-name" />
              </div>
              <div className="public-field">
                <div className="entry-label">
                  <label htmlFor="password">비밀번호</label>
                  <Link href="/forgot-password" data-testid="link-forgot-password">비밀번호 찾기</Link>
                </div>
                <EntryInput label="비밀번호" id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="input-password" aria-describedby={loginError ? "login-error" : undefined} />
              </div>
              {!addAccount && <label className="public-check">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} data-testid="checkbox-remember-me" />
                <span>개인 기기에서 로그인 유지 및 계정 기억</span>
              </label>}
              {loginError && <p className="public-error" id="login-error" role="alert">{loginError}</p>}
              <button className="public-btn full" type="submit" disabled={loading} aria-busy={loading} data-testid="button-login">
                {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "로그인 중…" : "로그인"}
              </button>
            </form>
            <div className="login-links">
              <span>처음 방문하셨나요?</span>
              <Link href="/register" onClick={markNormalRegistration} data-testid="link-register">거래처 가입</Link>
            </div>
          </section>
        </div>

        <section id="our-coffee" className="landing-section blend-section" tabIndex={-1} aria-labelledby="coffee-title">
          <div className="landing-wrap editorial-section">
            <div className="landing-section-title">
              <p className="public-kicker">01 / COFFEE</p>
              <h2 id="coffee-title">원두 비교</h2>
              <p>자주 내리는 메뉴에 어울리는 맛을 찾아보세요.</p>
              {!blendsError && detailIds.length > 1 && (
                <button className="editorial-action" type="button" aria-controls="blend-list"
                  onClick={() => setOpenBlends(allOpen ? [] : detailIds)}>
                  {allOpen ? "배합 모두 접기" : "배합 모두 보기"}
                </button>
              )}
            </div>
            <div className="editorial-body">
            {blendsLoading ? <p className="public-note" role="status">원두 정보를 불러오는 중입니다.</p> : blendsError ? (
              <div className="public-note" role="alert">원두 정보를 불러오지 못했습니다. <button className="public-link" type="button" onClick={() => retryBlends()}>다시 시도</button></div>
            ) : blends?.length ? (
              <div id="blend-list" className="blend-grid">
                <div className="blend-guide" aria-hidden="true"><span>블렌드</span><span>맛</span><span>추천 메뉴</span><span>로스팅</span></div>
                {blends.map((b) => {
                  const kr = baseName(b.name);
                  const english = BLEND_EN[kr];
                  const expanded = openBlends.includes(b.id);
                  return (
                    <article className="blend-card" key={b.id}>
                      <div className="blend-line">
                        <div><h3>{kr}</h3>{english && <p className="blend-en" lang="en">{english}</p>}</div>
                        <dl>
                          <div><dt>맛</dt><dd>{b.flavorNotes || "—"}</dd></div>
                          <div><dt>추천 메뉴</dt><dd>{RECOMMENDED[kr] || "—"}</dd></div>
                          <div><dt>로스팅</dt><dd>{b.roastLevel || "—"}</dd></div>
                        </dl>
                      </div>
                      {detailIds.includes(b.id) && <>
                        <button type="button" className="entry-disclosure" aria-label={kr + " 소개와 배합"}
                          aria-expanded={expanded} aria-controls={`blend-info-${b.id}`}
                          onClick={() => setOpenBlends(ids => ids.includes(b.id) ? ids.filter(id => id !== b.id) : [...ids, b.id])}>
                          소개와 배합 <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                        </button>
                        <div className="entry-blend-info" id={`blend-info-${b.id}`} hidden={!expanded}>
                          {b.tagline && <p>{b.tagline}</p>}
                          {!!b.components?.length && <ul>{b.components.map((c, j) =>
                            <li key={j}>{c.name} <b>{String(c.ratio).replace(/%$/, "")}%</b></li>
                          )}</ul>}
                        </div>
                      </>}
                    </article>
                  );
                })}
              </div>
            ) : <p className="public-note">표시할 원두가 없습니다. 원두 납품 문의로 현재 제공하는 구성을 확인할 수 있습니다.</p>}

            <div id="sample-terms" className="sample-band" tabIndex={-1} role="region" aria-labelledby="sample-heading">
              <div>
                <h3 id="sample-heading">납품 조건과 샘플</h3>
                <p className="sample-minimum">원두는 5kg부터 발주할 수 있습니다.</p>
                <p>거래처 가입 후 사업자 승인을 받으면 신청 가능한 원두를 최대 2종까지 선택할 수 있습니다. 무료 샘플은 각 500g씩, 거래처당 한 번 제공됩니다.</p>
              </div>
              <div className="sample-actions">
                <Link href="/register" className="public-btn" onClick={markSampleIntent}>가입하고 샘플 신청</Link>
                <Link href="/inquiry" className="public-link" onClick={() => markInquiryType("both")}>사업자번호 없이 문의하기 <ArrowUpRight size={14} aria-hidden="true" /></Link>
              </div>
            </div>
            </div>
          </div>
        </section>

        <section id="knit-consulting" className="landing-section" tabIndex={-1} aria-labelledby="consulting-title">
          <div className="landing-wrap editorial-section">
            <div className="landing-section-title">
              <p className="public-kicker">02 / CAFE CONSULTING</p>
              <h2 id="consulting-title">컨설팅</h2>
              <p>매장과 손님에 맞는 메뉴를 고민하고, 팀이 같은 기준으로 일할 수 있도록 돕습니다.</p>
            </div>
            <div className="editorial-body">
            <ol className="consult-steps">
              <li><span>01</span><h3>메뉴와 장비</h3><p>매장과 손님을 먼저 듣고, 메뉴와 장비를 고릅니다. 바 동선과 레이아웃을 함께 그립니다.</p></li>
              <li><span>02</span><h3>시음과 교육</h3><p>두 차례 시음으로 메뉴를 다듬고, 장비 설치와 추출·관리·음료 교육을 진행합니다.</p></li>
              <li><span>03</span><h3>오픈과 운영</h3><p>첫 손님을 맞는 날 함께하고, 오픈 이후에도 커피 추출과 운영을 지원합니다.</p></li>
            </ol>
            <div className="proof-row">
              <p>원두 납품 없이 컨설팅만 문의할 수도 있습니다.</p>
              <Link href="/inquiry" className="public-btn secondary" onClick={() => markInquiryType("consulting")}>컨설팅 문의 <ArrowUpRight size={15} aria-hidden="true" /></Link>
            </div>

            <div className="partner-feature">
              <div className="landing-section-title">
                <p className="public-kicker">PARTNER PROJECTS</p>
                <h3>함께한 매장</h3>
              </div>
              <ul className="editorial-partners">
                {PARTNERS.map(p => <li key={p.name}><strong>{p.name}</strong><span>{p.region}</span></li>)}
              </ul>
            </div>
            </div>
          </div>
        </section>

        <section className="landing-section log-section" aria-labelledby="log-title">
          <div className="landing-wrap log-layout">
            <div className="landing-section-title">
              <p className="public-kicker">03 / FROM THE BAR</p>
              <h2 id="log-title">매장에서 쌓은 추출 기록</h2>
              <p>니트커피 바리스타가 실제로 기록한 에스프레소 데이터를 공개합니다.</p>
            </div>
            <Link href="/espresso" className="public-btn secondary">니트커피 매장 추출 기록 보기 <ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div>
        </section>
      </main>
      <PublicFooter>
        <a href="/beans">원두 납품 안내와 도매가</a>
        <Link href="/inquiry" onClick={() => markInquiryType("wholesale")}>원두 납품 문의</Link>
        <a href="https://pf.kakao.com/_xiLQFG" target="_blank" rel="noopener noreferrer">카카오톡 문의</a>
        <Link href="/admin/login" data-testid="link-admin-login">관리자 로그인</Link>
      </PublicFooter>
    </div>
  );
}
