import { SectionLinks } from "@/components/StaffTools";
import "@/components/staff-personal.css";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import { Loader2, LogOut } from "lucide-react";
import { staffPhoneSchema } from "@shared/staff-phone";

export default function StaffProfile() {
  const { toast } = useToast();
  const { data: me } = useStaff();
  const [, navigate] = useLocation();

  const [phone, setPhone] = useState("");
  const [phoneEdited, setPhoneEdited] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (me && !phoneEdited) setPhone(me.phone ?? "");
  }, [me, phoneEdited]);

  async function savePhone() {
    const parsed = staffPhoneSchema.safeParse(phone);
    if (!parsed.success) { toast({ variant: 'destructive', title: '휴대전화번호 확인', description: parsed.error.errors[0].message }); return; }
    setSavingPhone(true);
    try {
      await apiRequest("PATCH", "/api/staff/me", { phone: parsed.data });
      setPhone(parsed.data);
      queryClient.setQueryData(["/api/staff/me"], (prev: typeof me) => prev ? { ...prev, phone: parsed.data } : prev);
      setPhoneEdited(false);
      toast({ title: "휴대전화번호가 저장되었습니다." });
      queryClient.invalidateQueries({ queryKey: ["/api/staff/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff/alerts"] });
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: err instanceof Error && /^(400|401|403|409|422|429):/.test(err.message)
        ? staffFeedback(err) : "연결 상태와 등록된 휴대전화번호를 확인해 주세요." });
    } finally {
      setSavingPhone(false);
    }
  }

  async function savePassword() {
    if (newPw.length < 6) {
      toast({ variant: "destructive", title: "새 비밀번호는 6자 이상이어야 합니다." });
      return;
    }
    if (newPw !== newPw2) {
      toast({ variant: "destructive", title: "새 비밀번호가 서로 다릅니다." });
      return;
    }
    setSavingPw(true);
    try {
      await apiRequest("PATCH", "/api/staff/me/password", {
        currentPassword: curPw,
        newPassword: newPw,
      });
      toast({ title: "비밀번호가 변경되었습니다." });
      setCurPw("");
      setNewPw("");
      setNewPw2("");
    } catch (err) {
      toast({ variant: "destructive", title: "비밀번호 변경을 확인해 주세요.", description:
        err instanceof Error && /^401:/.test(err.message)
          ? "현재 비밀번호와 로그인 상태를 확인해 주세요."
          : err instanceof Error && /^(400|409|422|429|403):/.test(err.message)
            ? staffFeedback(err) : "처리 결과를 확인할 수 없습니다. 연결 상태를 확인해 주세요." });
    } finally {
      setSavingPw(false);
    }
  }

  async function logout() {
    if (!confirm("로그아웃 할까요?")) return;
    setLoggingOut(true);
    try {
      await apiRequest("POST", "/api/staff/logout");
    } catch {
      /* 세션이 이미 끊겼어도 화면은 로그인으로 보낸다 */
    }
    queryClient.setQueryData(["/api/staff/me"], null);
    queryClient.clear();
    navigate("/staff/login", { replace: true });
  }

  return (
    <StaffLayout title="내 정보" subtitle="설정">
      <div className="personal-lines mt-3">
        <Row label="이름" value={me?.name ?? ""} />
        <Row label="아이디" value={me?.loginId ?? ""} />
        <Row label="직책" value={me?.position ?? ""} />
      </div>
      <p className="mt-2 personal-note">
        이름·아이디·직책은 대표님만 바꿀 수 있습니다.
      </p>

      <SectionLinks links={[["profile-phone", "수신 번호"], ["profile-password", "비밀번호"], ["profile-account", "계정"]]}/>
      <h2 className="personal-section shift-target" id="profile-phone" tabIndex={-1}>알림톡 수신 번호</h2>
      <form className="profile-phone" onSubmit={(e) => { e.preventDefault(); if (!savingPhone) void savePhone(); }}>
        <p className="personal-note">근무와 업무 안내를 받을 본인 휴대전화번호입니다.</p>
        <div className="personal-actions">
          <input
            className="s-input"
            type="tel"
            aria-label="내 휴대전화번호"
            autoComplete="tel-national"
            maxLength={30}
            value={phone}
            disabled={savingPhone}
            onChange={(e) => { setPhoneEdited(true); setPhone(e.target.value); }}
            placeholder="010-0000-0000"
            inputMode="tel"
            data-testid="input-my-phone"
          />
          <button
            className="s-pill" type="submit" aria-label="휴대전화번호 저장"
            disabled={savingPhone}
            data-testid="button-save-phone"
          >
            {savingPhone ? <Loader2 className="h-4 w-4 animate-spin" /> : "저장"}
          </button>
        </div>
      </form>

      <h2 className="personal-section shift-target" id="profile-password" tabIndex={-1}>비밀번호 변경</h2>
      <form className="profile-password" onSubmit={(e) => { e.preventDefault(); if (!savingPw) void savePassword(); }}>
        <label htmlFor="pw-current" className="s-label">현재 비밀번호</label>
        <input
          className="s-input"
          type="password" required id="pw-current" autoComplete="current-password" disabled={savingPw}
          value={curPw}
          onChange={(e) => setCurPw(e.target.value)}
          data-testid="input-current-password"
        />
        <div className="mt-3">
          <label htmlFor="pw-new" className="s-label">새 비밀번호 · 6자 이상</label>
          <input
            className="s-input"
            type="password" required id="pw-new" autoComplete="new-password" disabled={savingPw}
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            data-testid="input-new-password"
          />
        </div>
        <div className="mt-3">
          <label htmlFor="pw-confirm" className="s-label">새 비밀번호 확인</label>
          <input
            className="s-input"
            type="password" required id="pw-confirm" autoComplete="new-password" disabled={savingPw}
            value={newPw2}
            onChange={(e) => setNewPw2(e.target.value)}
            data-testid="input-new-password2"
          />
        </div>
        <button
          className="s-pill wide mt-3.5"
          type="submit"
          disabled={savingPw}
          data-testid="button-save-password"
        >
          {savingPw ? <Loader2 className="h-4 w-4 animate-spin" /> : "비밀번호 변경"}
        </button>
        <p className="mt-2.5 personal-note">
          비밀번호를 잊으셨다면 대표님께 재발급을 요청해 주세요.
        </p>
      </form>

      <h2 className="personal-section shift-target" id="profile-account" tabIndex={-1}>계정</h2>
      <button className="s-pill line wide" onClick={logout} disabled={loggingOut} data-testid="button-staff-logout">
        {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" strokeWidth={1.8} />}
        로그아웃
      </button>
      <p className="mt-2.5 text-center personal-note">
        공용 기기에서는 사용 후 꼭 로그아웃해 주세요.
      </p>
    </StaffLayout>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="s-li">
      <span className="s-a" style={{ color: "var(--s-muted)" }}>
        {label}
      </span>
      <span className="min-w-0 text-right text-[13.5px] font-medium">{value || "-"}</span>
    </div>
  );
}
