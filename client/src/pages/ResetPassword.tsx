import { useState } from "react";
import { useLocation, Link, useParams } from "wouter";
import { EntryInput, PartnerEntry } from "@/components/PartnerEntry";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { Loader2 } from "lucide-react";

export default function ResetPassword() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  // URL path param에서 token 추출 (예: /#/reset-password/abc123)
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";

  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const pwMismatch = passwordConfirm !== "" && password !== passwordConfirm;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== passwordConfirm) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }
    if (!token) {
      setError("유효하지 않은 링크입니다. 비밀번호 찾기를 다시 시도해 주세요.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await apiRequest("POST", "/api/auth/reset-password", { token, password, passwordConfirm });
      toast({ title: "비밀번호 변경 완료", description: "새 비밀번호로 로그인해 주세요." });
      navigate("/login", { state: { partnerLogin: true } });
    } catch (err: any) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PartnerEntry section="ACCOUNT / RESET" title="새 비밀번호 설정"
      description={token ? "새 비밀번호를 6자 이상으로 입력해 주세요." : "비밀번호 찾기에서 새 링크를 요청해 주세요."}
      back={<Link href="/login" state={{ partnerLogin: true }} data-testid="link-back-to-login-reset">거래처 로그인</Link>}>
      <div className="public-form-card">
        {!token ? (
          <p className="public-error" role="alert">유효하지 않은 링크입니다.</p>
        ) : (
          <form onSubmit={submit} aria-busy={loading}>
            <div className="public-field">
              <label htmlFor="password">새 비밀번호</label>
              <EntryInput id="password" name="password" label="새 비밀번호" type="password" autoComplete="new-password"
                value={password} onChange={e => setPassword(e.target.value)} placeholder="6자 이상"
                required minLength={6} data-testid="input-reset-password" />
            </div>
            <div className="public-field">
              <label htmlFor="passwordConfirm">새 비밀번호 확인</label>
              <EntryInput id="passwordConfirm" name="passwordConfirm" type="password" label="새 비밀번호 확인"
                autoComplete="new-password" value={passwordConfirm} onChange={e => setPasswordConfirm(e.target.value)}
                placeholder="비밀번호 다시 입력" required data-testid="input-reset-password-confirm"
                aria-invalid={pwMismatch || undefined} aria-describedby={pwMismatch ? "reset-mismatch" : undefined} />
              {pwMismatch && <p id="reset-mismatch" className="public-error" role="alert">비밀번호가 일치하지 않습니다.</p>}
              {!pwMismatch && password.length >= 6 && passwordConfirm && (
                <p className="entry-match" role="status">비밀번호가 일치합니다.</p>
              )}
            </div>
            {error && <p className="public-error" role="alert">{error}</p>}
            <button type="submit" className="public-btn full" disabled={loading || pwMismatch} data-testid="button-reset-submit">
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? "변경 중…" : "비밀번호 변경"}
            </button>
          </form>
        )}
        <div className="entry-recovery-actions">
          {token && !error && <span>링크가 만료됐나요?</span>}
          <Link href="/forgot-password" className="public-link">재설정 링크 다시 요청</Link>
        </div>
      </div>
    </PartnerEntry>
  );
}
