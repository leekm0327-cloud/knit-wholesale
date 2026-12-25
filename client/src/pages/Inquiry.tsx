import { useEffect, useRef, useState } from "react";
import { useLocation, Link } from "wouter";
import { StackedLogo } from "@/components/Logo";
import { PrivacyLink, PublicFooter } from "@/components/BusinessInfo";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2, CheckCircle2, ArrowLeft } from "lucide-react";
import "./landing.css";
import "./partner-support.css";
import { INQUIRY_TYPES, type InquiryType } from "@shared/schema";

const TYPE_OPTIONS: { value: InquiryType; title: string; desc: string }[] = [
  { value: "wholesale", title: "원두 납품", desc: "니트커피 원두를 매장에 들이고 싶어요" },
  { value: "consulting", title: "카페 컨설팅", desc: "메뉴 · 장비 · 커피바 구성부터 함께하고 싶어요" },
  { value: "both", title: "납품과 컨설팅", desc: "두 가지를 함께 검토하고 있어요" },
];

const MESSAGE_PLACEHOLDER: Record<InquiryType, string> = {
  wholesale: "원하시는 원두, 납품 조건, 궁금한 점 등을 자유롭게 적어 주세요.",
  consulting: "매장 오픈 시기, 평수, 준비 상황, 고민되는 점 등을 자유롭게 적어 주세요.",
  both: "매장 상황과 원하시는 원두, 궁금한 점 등을 자유롭게 적어 주세요.",
};

function initialType(): InquiryType {
  try {
    const v = sessionStorage.getItem("knit.inquiryType");
    sessionStorage.removeItem("knit.inquiryType");
    if (v && (INQUIRY_TYPES as readonly string[]).includes(v)) return v as InquiryType;
  } catch {}
  return "wholesale";
}

const EMPTY = {
  businessName: "",
  contactName: "",
  phone: "",
  email: "",
  region: "",
  volume: "",
  message: "",
  website: "", // 허니팟 — 사람은 채우지 않는다
};

export default function Inquiry() {
  const [, navigate] = useLocation();
  const [inquiryType, setInquiryType] = useState<InquiryType>(initialType);
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [unregisteredName, setUnregisteredName] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (done) doneHeading.current?.focus(); }, [done]);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const requiredFields = [
    { id: "inq-business", name: "상호", ready: unregisteredName || !!form.businessName.trim() },
    { id: "inq-phone", name: "연락처", ready: !!form.phone.trim() },
    { id: "inq-message", name: "문의 내용", ready: !!form.message.trim() },
  ];
  const next = requiredFields.find(f => !f.ready);
  const [review, setReview] = useState(false);
  const showVolume = inquiryType !== "consulting";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    if ((!unregisteredName && !form.businessName.trim()) || !form.phone.trim() || !form.message.trim()) {
      if (next) document.getElementById(next.id)?.focus();
      setError("상호 또는 ‘상호 미정’을 선택하고 연락처와 문의 내용을 입력해 주세요.");
      return;
    }
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      await apiRequest("POST", "/api/inquiry", {
        ...form,
        businessName: unregisteredName ? "상호 미정" : form.businessName.trim(),
        volume: showVolume ? form.volume : "",
        inquiryType,
      });
      setDone(true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="knit-public support-inquiry">
      <div className="public-form-wrap">
        <header className="public-form-heading">
          <StackedLogo size={64} />
          <p className="public-kicker">KNIT COFFEE / CONTACT</p>
          <h1>니트커피 문의하기</h1>
          <p>매장에 맞는 원두와 커피바 구성을 함께 고민해 드립니다. 아직 상호가 없어도 문의하실 수 있어요.</p>
        </header>

        {done ? (
          <div className="public-form-card public-finish" data-testid="card-inquiry-done">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            <h2 tabIndex={-1} ref={doneHeading}>{TYPE_OPTIONS.find(o => o.value === inquiryType)?.title} 문의가 접수되었습니다</h2>
            <p>담당자가 확인한 뒤 남겨주신 연락처로 연락드립니다.</p>
            {form.email.trim() && <p className="public-note">받은편지함에서 접수 안내를 확인해 주세요.</p>}
            {inquiryType !== "consulting" && <p className="public-note">승인된 거래처라면 블렌드 최대 2종을 각 500g씩 무료로 신청할 수 있습니다.</p>}
            <div className="public-actions">
              {inquiryType !== "consulting" ? (
                <button type="button" className="public-btn" onClick={() => { try { sessionStorage.setItem("knit.sampleIntent", "1"); } catch {} navigate("/register"); }} data-testid="button-go-register">가입하고 샘플 자격 확인</button>
              ) : <Link href="/login" className="public-btn" data-testid="button-go-home">처음으로</Link>}
              <button type="button" className="public-btn secondary" onClick={() => { setForm(EMPTY); setReview(false); setUnregisteredName(false); setDone(false); }}>추가 문의하기</button>
            </div>
          </div>
        ) : (
          <div className="public-form-card">
            <form onSubmit={submit} aria-busy={loading}>
              <nav className="inquiry-progress" aria-label="필수 항목 바로가기">
                <span role="status">필수 항목 {requiredFields.filter(f => f.ready).length} / 3</span>
                {requiredFields.map(f => (
                  <button type="button" key={f.id} data-ready={f.ready}
                    onClick={() => document.getElementById(f.id === "inq-business" && unregisteredName ? "inq-undecided" : f.id)?.focus()}>
                    {f.name}{f.ready && <span aria-label="입력됨"> ✓</span>}
                  </button>
                ))}
              </nav>
              <fieldset>
                <legend>어떤 문의인가요?</legend>
                <div className="public-choice-grid">
                  {TYPE_OPTIONS.map((o) => (
                    <label key={o.value}>
                      <input type="radio" name="inquiryType" value={o.value} checked={inquiryType === o.value} onChange={() => setInquiryType(o.value)} data-testid={`button-inq-type-${o.value}`} />
                      <span><strong>{o.title}</strong><small>{o.desc}</small></span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="public-form-grid public-form-block">
                <h2 className="span-all">매장과 연락처</h2>
                <div className="public-field span-all">
                  <label htmlFor="inq-business">상호(업체명) <small>필수</small></label>
                  <input id="inq-business" name="organization" maxLength={120} autoComplete="organization" value={form.businessName} onChange={e => set("businessName", e.target.value)} placeholder={unregisteredName ? "상호 미정" : "예: 니트커피"} disabled={unregisteredName} required={!unregisteredName} data-testid="input-inq-business" />
                  <label className="public-check">
                    <input id="inq-undecided" type="checkbox" checked={unregisteredName} onChange={e => setUnregisteredName(e.target.checked)} />
                    <span>아직 매장 이름이 정해지지 않았어요</span>
                  </label>
                </div>
                <div className="public-field">
                  <label htmlFor="inq-contact">담당자명 <small>선택</small></label>
                  <input id="inq-contact" name="name" maxLength={80} autoComplete="name" value={form.contactName} onChange={e => set("contactName", e.target.value)} placeholder="예: 홍길동" data-testid="input-inq-contact" />
                </div>
                <div className="public-field">
                  <label htmlFor="inq-phone">연락처 <small>필수</small></label>
                  <input id="inq-phone" name="phone" maxLength={60} type="tel" autoComplete="tel" value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="예: 010-1234-5678" required data-testid="input-inq-phone" />
                </div>
                <div className="public-field">
                  <label htmlFor="inq-email">이메일 <small>선택</small></label>
                  <input id="inq-email" name="email" maxLength={120} type="email" autoComplete="email" value={form.email} onChange={e => set("email", e.target.value)} placeholder="예: hello@cafe.com" data-testid="input-inq-email" />
                </div>
                <div className="public-field">
                  <label htmlFor="inq-region">지역 <small>선택</small></label>
                  <input id="inq-region" name="region" maxLength={120} value={form.region} onChange={e => set("region", e.target.value)} placeholder="예: 서울 성수동" data-testid="input-inq-region" />
                </div>
                {showVolume && (
                  <div className="public-field span-all">
                    <label htmlFor="inq-volume">예상 월 물량 <small>선택</small></label>
                    <input id="inq-volume" name="volume" maxLength={120} value={form.volume} onChange={e => set("volume", e.target.value)} placeholder="예: 월 20kg 내외" data-testid="input-inq-volume" />
                  </div>
                )}
                <div className="public-honeypot" aria-hidden="true">
                  <label htmlFor="inq-website">Website</label>
                  <input id="inq-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={e => set("website", e.target.value)} />
                </div>
                <div className="public-field span-all">
                  <div className="inquiry-label">
                    <label htmlFor="inq-message">문의 내용 <small>필수</small></label>
                    <small id="inq-count">{form.message.length.toLocaleString("ko-KR")} / 3,000자</small>
                  </div>
                  <textarea aria-describedby="inq-count" id="inq-message" name="message" maxLength={3000} value={form.message} onChange={e => set("message", e.target.value)} rows={5} placeholder={MESSAGE_PLACEHOLDER[inquiryType]} required data-testid="textarea-inq-message" />
                </div>
              </div>
              {next && requiredFields.some(f => f.ready) && (
                <button className="public-link inquiry-missing" type="button"
                  onClick={() => document.getElementById(next.id)?.focus()}>
                  {next.name} 입력하기
                </button>
              )}
              {!next && <details className="knit-review-form" open={review} onToggle={e => setReview(e.currentTarget.open)}>
                <summary>보내기 전 문의 내용 확인</summary>
                <dl>
                  <div><dt>문의 유형</dt><dd>{TYPE_OPTIONS.find(t => t.value === inquiryType)?.title}</dd></div>
                  <div><dt>상호</dt><dd>{unregisteredName ? "상호 미정" : form.businessName.trim()}</dd></div>
                  <div><dt>연락처</dt><dd>{form.phone}</dd></div>
                  {form.email && <div><dt>이메일</dt><dd>{form.email}</dd></div>}
                  {showVolume && form.volume && <div><dt>사용량</dt><dd>{form.volume}</dd></div>}
                  <div><dt>내용</dt><dd>{form.message}</dd></div>
                </dl>
                <button type="button" onClick={() => document.getElementById("inq-phone")?.focus()}>연락처 수정</button>
                <button type="button" onClick={() => document.getElementById("inq-message")?.focus()}>문의 내용 수정</button>
              </details>}
              {error && <p className="public-error" role="alert">{error}</p>}
              <p className="privacy-note">입력하신 정보는 답변과 상담에만 사용하며 1년 뒤 삭제합니다. <PrivacyLink /></p>
              <button type="submit" className="public-btn full" disabled={loading} data-testid="button-submit-inquiry">
                {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "접수 중…" : "문의 보내기"}
              </button>
            </form>
          </div>
        )}
        <Link href="/login" className="public-back" data-testid="link-back-login"><ArrowLeft size={15} aria-hidden="true" /> 도매 소개로 돌아가기</Link>
      </div>
      <PublicFooter />
    </main>
  );
}
