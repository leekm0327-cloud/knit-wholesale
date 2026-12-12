import "@/components/staff-personal.css";
import "@/components/staff-editorial.css";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Loader2 } from "lucide-react";

function staffDestination() {
  const path = sessionStorage.getItem('knit.staffReturnTo');
  sessionStorage.removeItem('knit.staffReturnTo');
  return path && /^\/staff(?:\/|$)/.test(path) && path !== '/staff/login' ? path : '/staff';
}
export default function StaffLogin() {
  const [, navigate] = useLocation();
  const [problem, setProblem] = useState("");

  // 이미 로그인되어 있으면 로그인 화면 대신 바로 들여보낸다.
  // (홈 화면 아이콘이 로그인 주소를 가리켜도 매번 다시 로그인하지 않도록)
  const { data: me } = useQuery<any>({
    queryKey: ["/api/staff/me"],
    queryFn: async () => {
      const res = await fetch("/api/staff/me", { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    retry: false,
    staleTime: 60 * 1000,
  });
  useEffect(() => {
    if (me && (me as any).id) navigate(staffDestination());
  }, [me, navigate]);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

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
