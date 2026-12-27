import "@/components/admin-lists.css";
import { useEffect, useState } from "react";
import { useLocation, Link } from "wouter";
import { Wordmark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { adminHome, site } from "@/lib/site";
import { Loader2, ArrowRight } from "lucide-react";

export default function AdminLogin() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { user, isLoading: authLoading } = useAuth();

  // 이미 로그인되어 있으면 로그인 화면을 보여주지 않고 바로 들여보낸다.
  // 홈 화면 아이콘처럼 로그인 주소로 바로 들어오는 경우, 이게 없으면 세션이 멀쩡한데도
  // 매번 로그인 화면이 떠서 "로그인이 풀렸다"고 느끼게 된다.
  useEffect(() => {
    if (!authLoading && user && user.role === "admin") navigate(adminHome((user as any).adminRole === "owner"));
  }, [authLoading, user, navigate]);
  const [email, setEmail] = useState("");
  const [reveal, setReveal] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setReveal(false);
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/admin/login", { email, password });
      const user = await res.json();
      if (user.role !== "admin") {
        await apiRequest("POST", "/api/auth/logout");
        toast({ title: "접근 거부", description: "관리자 계정이 아닙니다.", variant: "destructive" });
        return;
      }
      queryClient.setQueryData(["/api/auth/me"], user);
      // 이동은 위의 useEffect 한 곳에서만 한다. 여기서도 옮기면 보려던 화면을 첫 화면이 덮는다.
      await queryClient.refetchQueries({ queryKey: ["/api/auth/me"] });
    } catch (err: any) {
      toast({ title: "로그인 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-entry">
      <div className="admin-entry-inner">
        <header><Wordmark size={32} /><span>{site === "hq" ? "본사" : site === "wholesale" ? "도매" : "ADMIN"}</span></header>
        <h1>{site === "hq" ? "본사 로그인" : "관리자 로그인"}</h1>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">이메일</Label>
            <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="input-email" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">비밀번호</Label>
            <div className="work-password">
              <Input id="password" type={reveal ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="input-password" />
              <button type="button" aria-controls="password" aria-label="비밀번호 표시" aria-pressed={reveal}
                onClick={() => setReveal(!reveal)}>{reveal ? "숨기기" : "보기"}</button>
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={loading} data-testid="button-admin-login">
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {loading ? "로그인 중" : "로그인"} <ArrowRight aria-hidden="true" />
          </Button>
        </form>
        {site !== "hq" && <Link href="/login" data-testid="link-customer-login">
          거래처 로그인 <ArrowRight size={15} aria-hidden="true" />
        </Link>}
      </div>
    </main>
  );
}
