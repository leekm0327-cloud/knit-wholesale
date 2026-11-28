import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { StackedLogo } from "@/components/Logo";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2, MailCheck } from "lucide-react";

import "./landing.css";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submitting = useRef(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent) doneHeading.current?.focus(); }, [sent]);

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
    <main className="knit-public">
      <div className="public-form-wrap narrow">
        <header className="public-form-heading">
          <StackedLogo size={64} />
          <p className="public-kicker">KNIT COFFEE / ACCOUNT</p>
          <h1>비밀번호 찾기</h1>
          <p>거래처 등록에 사용한 이메일을 입력하세요.</p>
        </header>
        <div className="public-form-card">
          {sent ? (
            <div className="public-finish" role="status">
              <MailCheck className="h-7 w-7" aria-hidden="true" />
              <h2 ref={doneHeading} tabIndex={-1}>재설정 요청을 받았습니다</h2>
              <p>등록된 이메일이라면 재설정 링크가 발송됩니다. 받은편지함에 없다면 스팸함을 확인해 주세요.</p>
              <p className="public-note">메일을 받은 경우 링크는 1시간 동안 유효합니다.</p>
            </div>
          ) : (
            <form onSubmit={submit} aria-busy={loading}>
              <div className="public-field">
                <label htmlFor="email">거래처 이메일</label>
                <input id="email" name="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="business@example.com" required data-testid="input-forgot-email" aria-describedby={error ? "forgot-error" : undefined} />
              </div>
              {error && <p id="forgot-error" className="public-error" role="alert">{error}</p>}
              <button type="submit" className="public-btn full" disabled={loading} data-testid="button-forgot-submit">
                {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{loading ? "요청 중…" : "재설정 링크 요청"}
              </button>
            </form>
          )}
        </div>
        <Link href="/login" className="public-back" data-testid="link-back-to-login">← 거래처 로그인으로 돌아가기</Link>
      </div>
    </main>
  );
}
