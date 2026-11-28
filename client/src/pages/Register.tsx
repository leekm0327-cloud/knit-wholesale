import { useEffect, useState, useRef } from "react";
import { useLocation, Link } from "wouter";
import { StackedLogo } from "@/components/Logo";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2 } from "lucide-react";

import "./landing.css";

const fields = [
 {key:'businessName',label:'상호명',required:true,auto:'username',placeholder:'예: 니트커피',hint:'로그인 ID로 사용합니다.'},
 {key:'managerName',label:'담당자명',required:true,auto:'name',placeholder:'예: 김도원'},
 {key:'phone',label:'연락처',required:true,auto:'tel',type:'tel',placeholder:'010-0000-0000'},
 {key:'bizRegNo',label:'사업자등록번호',required:false,auto:'off',placeholder:'000-00-00000',hint:'샘플 신청에는 사업자 승인이 필요합니다. 가입 후에도 번호를 입력할 수 있습니다.'},
 {key:'email',label:'이메일',required:true,auto:'email',type:'email',placeholder:'business@example.com',hint:'이 이메일로 세금계산서가 발행됩니다.'},
 {key:'password',label:'비밀번호',required:true,auto:'new-password',type:'password',placeholder:'6자 이상'},
 {key:'passwordConfirm',label:'비밀번호 확인',required:true,auto:'new-password',type:'password',placeholder:'비밀번호를 다시 입력해 주세요'},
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

  const field = (f: typeof fields[number]) => {
    const mismatch = f.key === "passwordConfirm" && pwMismatch;
    return (
      <div className={`public-field ${["email", "defaultAddress"].includes(f.key) ? "span-all" : ""}`} key={f.key}>
        <label htmlFor={f.key}>{f.label}{f.key === "password" ? " (6자 이상)" : ""} <small>{f.required ? "필수" : "선택"}</small></label>
        <input id={f.key} name={f.key} type={f.type || "text"} autoComplete={f.auto} required={f.required} minLength={f.type === "password" ? 6 : undefined} inputMode={f.key === "bizRegNo" ? "numeric" : undefined} placeholder={f.placeholder} data-testid={`input-${f.key}`} value={form[f.key as keyof typeof form]} onChange={e => set(f.key as keyof typeof form, e.target.value)} aria-invalid={mismatch || undefined} aria-describedby={mismatch ? "password-error" : f.hint ? f.key + "-hint" : undefined} />
        {f.hint && <p className="field-hint" id={f.key + "-hint"}>{f.hint}</p>}
        {mismatch && <p id="password-error" className="public-error" role="alert">비밀번호가 일치하지 않습니다.</p>}
      </div>
    );
  };
  return (
    <main className="knit-public">
      <div className="public-form-wrap">
        <header className="public-form-heading">
          <StackedLogo size={64} />
          <p className="public-kicker">KNIT COFFEE / NEW PARTNER</p>
          <h1>{sampleIntent ? "샘플 신청을 위한 거래처 가입" : "거래처 가입"}</h1>
          <p>{sampleIntent ? "계정을 만든 뒤 신청 자격을 확인하고 원두를 선택합니다." : "계정을 만들면 원두를 주문하고 배송과 거래명세서를 한곳에서 확인할 수 있습니다."}</p>
        </header>
        <div className="public-form-card">
          <div className="public-stage" aria-label="진행 단계">
            <span aria-current="step">1. 거래처 가입</span>
            <span aria-hidden="true">→</span>
            <span>{sampleIntent ? "2. 사업자 확인" : "2. 원두 주문"}</span>
            {sampleIntent && <><span aria-hidden="true">→</span><span>3. 샘플 선택</span></>}
          </div>
          {sampleIntent && <p className="public-note">승인된 거래처당 1회, 블렌드 최대 2종을 각 500g씩 무료로 신청할 수 있습니다. 아직 사업자번호가 없다면 <Link className="public-link" href="/inquiry">먼저 문의해 주세요.</Link></p>}
          <form onSubmit={submit} aria-busy={loading}>
            <section className="public-form-block" aria-labelledby="basic-info"><h2 id="basic-info">기본 정보</h2><div className="public-form-grid">{fields.slice(0, 4).map(field)}</div></section>
            <section className="public-form-block" aria-labelledby="account-info"><h2 id="account-info">계정 정보</h2><div className="public-form-grid">{fields.slice(4, 7).map(field)}</div></section>
            <details className="public-form-block">
              <summary>기본 배송지 추가 (선택)</summary><div className="public-form-grid">{field(fields[7])}</div>
            </details>
            {error && <p className="public-error" role="alert">{error}</p>}
            <button type="submit" className="public-btn full" disabled={loading || pwMismatch} data-testid="button-register">
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "가입 중…" : sampleIntent ? "가입하고 샘플 자격 확인" : "가입하고 원두 둘러보기"}
            </button>
          </form>
        </div>
        <Link href="/login" className="public-back" data-testid="link-login">← 기존 거래처 로그인</Link>
      </div>
    </main>
  );
}
