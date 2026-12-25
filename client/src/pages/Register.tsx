import { useEffect, useState, useRef } from "react";
import { useLocation, Link } from "wouter";
import { PartnerEntry, EntryInput, markInquiryType } from "@/components/PartnerEntry";
import { PrivacyLink } from "@/components/BusinessInfo";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2 } from "lucide-react";

const fields = [
 {key:'businessName',label:'상호명',required:true,auto:'username',placeholder:'예: 니트커피',hint:'로그인 ID로 사용합니다.'},
 {key:'managerName',label:'담당자명',required:true,auto:'name',placeholder:'담당자 이름'},
 {key:'phone',label:'연락처',required:true,auto:'tel',type:'tel',placeholder:'010-0000-0000'},
 {key:'bizRegNo',label:'사업자등록번호',required:false,auto:'off',placeholder:'000-00-00000',hint:'샘플 신청은 사업자 승인 후 가능합니다. 번호는 가입 후에도 입력할 수 있습니다.'},
 {key:'email',label:'이메일',required:true,auto:'email',type:'email',placeholder:'business@example.com',hint:'이 이메일로 세금계산서가 발행됩니다.'},
 {key:'password',label:'비밀번호',required:true,auto:'new-password',type:'password',placeholder:'6자 이상'},
 {key:'passwordConfirm',label:'비밀번호 확인',required:true,auto:'new-password',type:'password',placeholder:'비밀번호 다시 입력'},
 {key:'defaultAddress',label:'기본 배송지',required:false,auto:'street-address',placeholder:'도로명 주소 또는 지번 주소',hint:'지금 입력하지 않아도 주문 전 내 정보에서 등록할 수 있습니다.'},
];

function readSampleIntent(): boolean {
  try {
    return sessionStorage.getItem("knit.sampleIntent") === "1";
  } catch {
    return false;
  }
}

export default function Register() {
  const [, navigate] = useLocation();
  // 랜딩의 "무료 샘플 신청하기"로 들어온 경우 — 가입 후 바로 샘플 신청으로 보냅니다.
  const [sampleIntent] = useState(readSampleIntent);
  useEffect(() => { try { sessionStorage.removeItem("knit.sampleIntent"); } catch {} }, []);
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    businessName: "",
    managerName: "",
    phone: "",
    email: "",
    password: "",
    passwordConfirm: "",
    bizRegNo: "",
    defaultAddress: "",
  });
  const pwMismatch = form.passwordConfirm !== "" && form.password !== form.passwordConfirm;
  const set = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    if (next || passwordShort || pwMismatch) {
      document.getElementById(next?.key ?? (passwordShort ? "password" : "passwordConfirm"))?.focus();
      if (next || passwordShort) return;
    }
    if (form.password !== form.passwordConfirm) {
      toast({ title: "비밀번호 불일치", description: "비밀번호와 비밀번호 확인이 일치하지 않습니다.", variant: "destructive" });
      return;
    }
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/auth/register", {
        ...form,
        paymentMethod: "transfer",
        // taxEmail은 서버에서 email과 동일하게 세팅됨 (#24)
      });
      const user = await res.json();
      queryClient.setQueryData(["/api/auth/me"], user);
      await queryClient.refetchQueries({ queryKey: ["/api/auth/me"] });
      if (sampleIntent) {
        try { sessionStorage.removeItem("knit.sampleIntent"); } catch {}
        toast({ title: "거래처 등록 완료", description: "샘플 신청 화면에서 자격을 확인해 주세요." });
        navigate("/sample");
      } else {
        toast({ title: "거래처 등록 완료", description: "환영합니다! 이제 주문하실 수 있습니다." });
        navigate("/catalog");
      }
    } catch (err: any) {
      setError(errMsg(err));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  const required = fields.filter(f => f.required);
  const missing = required.filter(f => !form[f.key as keyof typeof form].trim());
  const filled = required.length - missing.length;
  const next = missing[0];
  const passwordShort = form.password.length > 0 && form.password.length < 6;
  const emailInvalid = form.email.length > 0 && !/^[^@\s]+@[^@\s]+$/.test(form.email.trim());
  const field = (f: typeof fields[number]) => {
    const mismatch = f.key === "passwordConfirm" && pwMismatch;
    const problem = f.key === "password" && passwordShort ? "비밀번호는 6자 이상 입력해 주세요."
      : f.key === "email" && emailInvalid ? "이메일 주소를 확인해 주세요." : "";
    const key = f.key as keyof typeof form;
    const input = {
      id: key, name: key, autoComplete: f.auto, required: f.required, placeholder: f.placeholder,
      value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
      "aria-invalid": mismatch || !!problem || undefined,
      "aria-describedby": mismatch ? "password-error" : problem ? key + "-feedback" : f.hint ? key + "-hint" : undefined,
    };
    return (
      <div className={`public-field ${["email", "defaultAddress"].includes(f.key) ? "span-all" : ""}`} key={f.key}>
        <label htmlFor={f.key}>{f.label}{f.key === "password" ? " (6자 이상)" : ""} <small>{f.required ? "필수" : "선택"}</small></label>
        <EntryInput {...input} label={f.label} type={f.type || "text"} minLength={f.type === "password" ? 6 : undefined}
          inputMode={f.key === "bizRegNo" ? "numeric" : undefined} data-testid={`input-${f.key}`} />
        {f.hint && <p className="field-hint" id={f.key + "-hint"}>{f.hint}</p>}
        {problem && <p id={key + "-feedback"} className="public-error">{problem}</p>}
        {mismatch && <p id="password-error" className="public-error" role="alert">비밀번호가 일치하지 않습니다.</p>}
      </div>
    );
  };
  return (
    <PartnerEntry layout="signup" section={sampleIntent ? "FREE SAMPLE" : "NEW PARTNER"}
      title="거래처 가입"
      description={sampleIntent ? "가입 후 사업자 승인을 받으면 무료 샘플을 신청할 수 있습니다." : "가입하면 바로 원두를 주문하고 배송과 거래명세서를 확인할 수 있습니다."}
      back={<Link href="/login" state={{ partnerLogin: true }} data-testid="link-login">거래처 로그인</Link>}
      guide={<>
        <ol className="entry-steps" aria-label="진행 단계">
          <li aria-current="step">거래처 가입</li>
          <li>{sampleIntent ? "사업자 확인" : "원두 주문"}</li>
          {sampleIntent && <li>샘플 선택</li>}
        </ol>
        {sampleIntent && <p className="public-note">거래처당 1회 · 최대 2종 · 각 500g</p>}
        <Link className="public-link" href="/inquiry" onClick={() => markInquiryType("wholesale")}>가입 전 납품 문의</Link>
      </>}>
      <div className="public-form-card">
        <form onSubmit={submit} aria-busy={loading}>
          <div className="entry-progress">
            <span>필수 항목</span>
            <span role="status" aria-atomic="true">{filled} / {required.length}개</span>
            <progress value={filled} max={required.length} aria-label="필수 항목 입력 수" />
          </div>
          <section className="public-form-block" aria-labelledby="basic-info"><h2 id="basic-info">기본 정보</h2><div className="public-form-grid">{fields.slice(0, 4).map(field)}</div></section>
          <section className="public-form-block" aria-labelledby="account-info"><h2 id="account-info">계정 정보</h2><div className="public-form-grid">{fields.slice(4, 7).map(field)}</div></section>
          <details className="public-form-block">
            <summary>기본 배송지 {form.defaultAddress.trim() ? "수정" : "추가"} (선택)</summary><div className="public-form-grid">{field(fields[7])}</div>
          </details>
          {filled > 0 && (next || passwordShort || emailInvalid || pwMismatch) && (
            <div className="knit-review-form">
              <p>{next ? "남은 필수 항목 " + missing.length + "개" : "입력 내용을 확인해 주세요."}</p>
              {missing.map(f => <button key={f.key} type="button"
                onClick={() => document.getElementById(f.key)?.focus()}>{f.label} 입력</button>)}
              {emailInvalid && <button type="button" onClick={() => document.getElementById("email")?.focus()}>이메일 확인</button>}
              {passwordShort && <button type="button" onClick={() => document.getElementById("password")?.focus()}>비밀번호 수정</button>}
              {pwMismatch && form.passwordConfirm.trim() && <button type="button" onClick={() => document.getElementById("passwordConfirm")?.focus()}>비밀번호 확인</button>}
            </div>
          )}
          {error && <p className="public-error" role="alert">{error}</p>}
          <p className="privacy-note">입력하신 정보는 거래처 가입, 주문과 세금계산서 발행에 사용합니다. 자세한 내용은 <PrivacyLink />에서 확인하세요.</p>
          <button type="submit" className="public-btn full" disabled={loading || pwMismatch} data-testid="button-register">
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "가입 중…" : sampleIntent ? "가입하고 샘플 자격 확인" : "가입하고 원두 둘러보기"}
          </button>
        </form>
      </div>
    </PartnerEntry>
  );
}
