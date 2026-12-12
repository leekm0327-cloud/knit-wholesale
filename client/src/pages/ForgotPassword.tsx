import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { PartnerEntry } from "@/components/PartnerEntry";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2 } from "lucide-react";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submitting = useRef(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  useEffect(() => {
    if (sent) doneHeading.current?.focus();
    else if (editing.current) emailField.current?.select();
  }, [sent]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      await apiRequest("POST", "/api/auth/forgot-password", { email });
      setSent(true);
    } catch (err: any) {
      setError(errMsg(err));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <PartnerEntry section="ACCOUNT / RECOVERY" title="비밀번호 찾기"
      description={sent ? "재설정 링크는 1시간 동안 유효합니다." : "거래처 가입에 사용한 이메일로 비밀번호 재설정 링크를 보내드립니다."}
      back={<Link href="/login" state={{ partnerLogin: true }} data-testid="link-back-to-login">거래처 로그인</Link>}>
      <div className="public-form-card">
        {sent ? (
          <div className="public-finish" role="status">
            <h2 ref={doneHeading} tabIndex={-1}>재설정 요청을 받았습니다</h2>
            <p>등록된 이메일이라면 재설정 링크가 발송됩니다. 받은편지함에 없다면 스팸함을 확인해 주세요.</p>
            <div className="entry-recovery-actions">
              <button className="public-link" type="button" onClick={() => { editing.current = true; setSent(false); }}>이메일 다시 입력</button>
              <Link className="public-link" href="/login" state={{ partnerLogin: true }}>로그인으로 돌아가기</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} aria-busy={loading}>
            <div className="public-field">
              <label htmlFor="email">거래처 이메일</label>
              <input id="email" name="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} ref={emailField} placeholder="가입 이메일 주소" required data-testid="input-forgot-email" aria-describedby={error ? "forgot-error" : undefined} />
            </div>
            {error && <p id="forgot-error" className="public-error" role="alert">{error}</p>}
            <button type="submit" className="public-btn full" disabled={loading} data-testid="button-forgot-submit">
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "요청 중…" : "재설정 링크 요청"}
            </button>
          </form>
        )}
      </div>
    </PartnerEntry>
  );
}
