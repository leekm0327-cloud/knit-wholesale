import "@/components/staff-personal.css";
import "@/components/staff-editorial.css";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useStaff } from "@/components/StaffLayout";
import StaffQueryError from "@/components/StaffQueryError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Loader2 } from "lucide-react";

export default function StaffLogin() {
  const [, navigate] = useLocation();
  const [problem, setProblem] = useState("");

  const { data: me, isLoading, isError, refetch, isFetching } = useStaff();
  useEffect(() => {
    if (me?.id) navigate("/staff", { replace: true });
  }, [me, navigate]);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  if (isLoading || me?.id || isError) {
    return (
      <div className="staff-ui staff-editorial staff-entry flex min-h-screen flex-col justify-center px-5">
        {isError ? <StaffQueryError subject="직원 정보" retry={refetch} loading={isFetching} /> :
          <p className="text-center personal-note" role="status">직원 홈을 불러오는 중…</p>}
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setProblem("");
    setBusy(true);
    try {
      const res = await apiRequest("POST", "/api/staff/login", { loginId, password });
      const me = await res.json();
      queryClient.setQueryData(["/api/staff/me"], me);
    } catch (err) {
      const status = err instanceof Error ? err.message.split(":")[0] : "";
      setProblem(status === "401" || status === "400"
        ? "아이디와 비밀번호를 다시 확인해 주세요."
        : status === "403" ? "로그인할 수 없는 계정입니다. 관리자에게 문의해 주세요."
        : status === "429" ? "요청이 많습니다. 잠시 후 다시 시도해 주세요."
        : "로그인하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="staff-ui staff-editorial staff-entry flex min-h-screen flex-col justify-center px-5">
      <div className="staff-signin mx-auto w-full max-w-sm">
        <div className="mb-5">
          <div className="staff-wordmark">
            KNIT COFFEE
          </div>
          <h1 className="staff-page-title mt-1">직원 로그인</h1>
        </div>

        <form onSubmit={submit} aria-busy={busy}>
          <div className="staff-credentials">
            <label className="s-label" htmlFor="loginId">
              아이디
            </label>
            <input
              id="loginId"
              className="s-input"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              required disabled={busy} autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="직원 아이디"
              data-testid="input-staff-login-id"
            />
            <div className="mt-3">
              <label className="s-label" htmlFor="password">
                비밀번호
              </label>
              <input
                id="password"
                className="s-input"
                type="password" required disabled={busy} autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력"
                data-testid="input-staff-password"
              />
            </div>
          </div>

          {problem && <p role="alert" className="personal-warning mt-3">{problem}</p>}
          <button type="submit" className="s-pill wide mt-5" disabled={busy} data-testid="button-staff-login">
            {busy ? <Loader2 aria-label="로그인 중" className="h-4 w-4 animate-spin" /> : "로그인"}
          </button>
        </form>

        <p className="mt-4 text-center personal-note">
          아이디 발급과 비밀번호 재설정은 대표님께 요청해 주세요.
        </p>
      </div>
    </div>
  );
}
