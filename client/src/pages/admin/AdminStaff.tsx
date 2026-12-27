import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { AdminFold } from "@/components/AdminFold";
import "./admin-people.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmtDate } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { STAFF_ROLE_LABEL, type PublicStaff, type StaffRole } from "@shared/schema";
import { Loader2, Plus, KeyRound } from "lucide-react";
import StaffPhoneEditor from "@/components/StaffPhoneEditor";
import { isStaffMobile } from "@shared/staff-phone";

type NewStaff = {
  loginId: string;
  password: string;
  name: string;
  phone: string;
  position: string;
  staffRole: StaffRole;
  hireDate: string;
  leaveEnabled: boolean;
};

const EMPTY: NewStaff = {
  loginId: "",
  password: "",
  name: "",
  phone: "",
  position: "바리스타",
  staffRole: "staff",
  hireDate: "",
  leaveEnabled: false,
};

export default function AdminStaff() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = (user as any)?.adminRole === "owner";
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<NewStaff>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [pwFor, setPwFor] = useState<number | null>(null);
  const [pw, setPw] = useState("");

  const [view, setView] = useState("전체");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const { data: list, isLoading, isError, refetch } = useQuery<PublicStaff[]>({ queryKey: ["/api/admin/staff"] });

  const set = (patch: Partial<NewStaff>) => setD((prev) => ({ ...prev, ...patch }));
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/admin/staff"] });

  async function create() {
    setBusy(true);
    try {
      await apiRequest("POST", "/api/admin/staff", {
        loginId: d.loginId.trim(),
        password: d.password,
        name: d.name.trim(),
        phone: d.phone.trim(),
        position: d.position.trim() || "바리스타",
        staffRole: d.staffRole,
        hireDate: d.hireDate,
        leaveEnabled: d.leaveEnabled ? 1 : 0,
      });
      toast({ title: "직원 계정이 생성되었습니다." });
      setD(EMPTY);
      setOpen(false);
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "생성 실패", description: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: number, body: Record<string, any>, msg = "저장되었습니다.") {
    try {
      await apiRequest("PATCH", `/api/admin/staff/${id}`, body);
      toast({ title: msg });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "저장 실패", description: errMsg(err) });
    }
  }

  function changeRole(s: PublicStaff) {
    const toLead = s.staffRole !== "lead";
    const question = toLead
      ? `'${s.name}' 직원을 매니저로 지정할까요? 직원 화면에서 도매 상품을 새로 등록할 수 있게 됩니다.`
      : `'${s.name}' 직원의 매니저 권한을 해제할까요? 더 이상 도매 상품을 등록할 수 없습니다.`;
    if (!confirm(question)) return;
    void patch(s.id, { staffRole: toLead ? "lead" : "staff" }, toLead ? "매니저로 지정했습니다." : "매니저 권한을 해제했습니다.");
  }

  async function resetPassword(id: number) {
    if (pw.length < 6) {
      toast({ variant: "destructive", title: "비밀번호는 6자 이상이어야 합니다." });
      return;
    }
    await patch(id, { password: pw }, "비밀번호가 변경되었습니다.");
    setPwFor(null);
    setPw("");
  }

  async function remove(id: number, name: string) {
    if (!confirm(`'${name}' 계정을 삭제할까요? 기록은 남지만 계정은 사라집니다.`)) return;
    try {
      await apiRequest("DELETE", `/api/admin/staff/${id}`);
      toast({ title: "삭제되었습니다." });
      invalidate();
    } catch (err) {
      toast({ variant: "destructive", title: "삭제 실패", description: errMsg(err) });
    }
  }

  const staff = list ?? [];
  const active = staff.filter(s => s.active === 1);
  const missing = active.filter(s => !isStaffMobile(s.phone || ""));
  const tabs = [
    { label: "전체", rows: staff },
    { label: "활성", rows: active },
    { label: "비활성", rows: staff.filter(s => s.active === 0) },
    { label: "번호 확인", rows: missing },
  ];
  const term = search.trim().toLowerCase();
  const visible = (tabs.find(tab => tab.label === view)?.rows ?? staff).filter(s =>
    matchesSearch(term, [s.name, s.loginId, s.position, s.phone])
  );
  function toggleAccount(id: number) {
    setExpanded(expanded === id ? null : id);
    setPwFor(null);
    setPw("");
  }

  return (
    <AdminLayout>
      <div className="admin-desk erp-page people-page">
        <div className="people-heading">
          <div>
            <div className="eyebrow">Staff Accounts</div>
            <h1>직원 계정</h1>
          </div>
          {isOwner && !open && (
            <Button onClick={() => setOpen(true)} data-testid="button-open-staff-form"><Plus />직원 추가</Button>
          )}
        </div>
        <AdminFold id="AdminStaff.tsx-intro-0">
          <p>직원은 <a href="#/staff" target="_blank" rel="noreferrer">직원 사이트</a>에서 로그인합니다.
            휴대전화번호는 알림톡 수신에 사용합니다. 대표는 계정 관리에서, 직원은 <a href="#/staff/me" target="_blank" rel="noreferrer">내 정보</a>에서 번호를 저장할 수 있습니다.</p>
        </AdminFold>

        {isOwner && open && (
          <section className="people-form" id="new-staff-form">
            <h2>직원 추가</h2>
            <div className="people-fields">
              <div>
                <Label htmlFor="new-staff-loginId">아이디 (한글·영문·숫자)</Label>
                <Input id="new-staff-loginId" value={d.loginId} onChange={(e) => set({ loginId: e.target.value })} placeholder="로그인 아이디" data-testid="input-staff-loginid" />
              </div>
              <div>
                <Label htmlFor="new-staff-password">초기 비밀번호 (6자 이상)</Label>
                <Input type="password" autoComplete="new-password" id="new-staff-password" value={d.password} onChange={(e) => set({ password: e.target.value })} placeholder="6자 이상" />
              </div>
              <div>
                <Label htmlFor="new-staff-name">이름</Label>
                <Input id="new-staff-name" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="직원 이름" />
              </div>
              <div>
                <Label htmlFor="new-staff-phone" className="text-xs text-muted-foreground">휴대전화 · 알림톡 수신 번호</Label>
                <Input id="new-staff-phone" type="tel" inputMode="tel" maxLength={30} value={d.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="휴대전화번호" />
              </div>
              <div>
                <Label htmlFor="new-staff-position">직책</Label>
                <Input id="new-staff-position" value={d.position} onChange={(e) => set({ position: e.target.value })} placeholder="바리스타" />
              </div>
              <div>
                <Label htmlFor="new-staff-hireDate">입사일 (연차 계산 기준)</Label>
                <Input type="date" id="new-staff-hireDate" value={d.hireDate} onChange={(e) => set({ hireDate: e.target.value })} data-testid="input-hire-date" />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={d.leaveEnabled}
                    onChange={(e) => set({ leaveEnabled: e.target.checked })}
                    data-testid="checkbox-leave-enabled"
                  />
                  연차 적용
                </label>
              </div>
              <div>
                <Label htmlFor="new-staff-staffRole">권한</Label>
                <select
                  id="new-staff-staffRole" value={d.staffRole}
                  onChange={(e) => set({ staffRole: e.target.value as StaffRole })}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  <option value="staff">직원</option>
                  <option value="lead">매니저</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <Button onClick={create} disabled={busy} data-testid="button-create-staff">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "계정 만들기"}
              </Button>
              <Button variant="outline" onClick={() => { setOpen(false); setD(EMPTY); }}>취소</Button>
            </div>
          </section>
        )}

        {isError ? (
          <p role="alert" className="people-empty">직원 목록을 불러오지 못했습니다. <button onClick={() => refetch()}>다시 시도</button></p>
        ) : isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <div className="people-directory">
              <p>활성 계정 <strong>{active.length}명</strong> 중 알림톡 번호 등록 <strong>{active.length - missing.length}명</strong></p>
              <Input type="search" placeholder="이름·아이디·직책·연락처 검색" aria-label="직원 검색"
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <div className="people-tabs" role="group" aria-label="계정 상태">
              {tabs.map(tab => (
                <button key={tab.label} aria-pressed={view === tab.label} onClick={() => setView(tab.label)}>
                  {tab.label} <span data-alert={tab.label === "번호 확인" && tab.rows.length > 0}>{tab.rows.length}</span>
                </button>
              ))}
            </div>
            {(!!search || view !== "전체") && <div className="desk-result">
              <span role="status">{visible.length}명 표시</span>
              <ResetFilters active reset={()=>{ setSearch(""); setView("전체"); }}/>
            </div>}
            {view === "번호 확인" && <p className="people-note">휴대전화번호가 없거나 형식을 확인해야 하는 활성 계정입니다.</p>}
            {!visible.length && (
              <p className="people-empty" role="status">
                {!staff.length ? "등록된 직원이 없습니다." : "조건에 맞는 직원이 없습니다."}
              </p>
            )}
            <ul aria-label="직원 목록">
              {visible.map(s => (
                <li className="people-account" key={s.id} data-testid={`row-staff-${s.id}`}>
                  <div className="people-heading">
                    <div>
                      <div className="people-identity">
                        <h3>{s.name}</h3>
                        <span data-accent={s.active === 1}>{STAFF_ROLE_LABEL[s.staffRole as StaffRole] ?? s.staffRole}</span>
                        {s.active === 0 && <span>비활성</span>}
                      </div>
                      <p>{s.loginId} · {s.position}</p>
                    </div>
                    <div className="people-contact">
                      <p data-alert={s.active === 1 && !isStaffMobile(s.phone || "")}>
                        {s.phone || "번호 미등록"}{s.phone && !isStaffMobile(s.phone) ? " · 번호 확인" : ""}
                      </p>
                      <p>{s.lastLoginAt ? `최근 로그인 ${fmtDate(s.lastLoginAt)}` : "로그인 이력 없음"}</p>
                    </div>
                    <div className="people-contract">
                      <p>{s.hireDate ? `입사 ${s.hireDate}` : "입사일 미입력"}</p>
                      <p>{s.leaveEnabled === 1 ? "연차 적용" : "연차 미적용"}</p>
                    </div>
                    {isOwner && (
                      <Button size="sm" variant="outline" onClick={() => toggleAccount(s.id)}
                        aria-expanded={expanded === s.id} aria-controls={`account-settings-${s.id}`} aria-label={`${s.name} 계정 관리`}>
                        {expanded === s.id ? "닫기" : "계정 관리"}
                      </Button>
                    )}
                  </div>

                  {isOwner && (
                    <div className="people-settings" id={`account-settings-${s.id}`} hidden={expanded !== s.id}>
                      <StaffPhoneEditor staff={s} />
                      <div className="people-settings-row">
                        <label>입사일
                          <Input type="date" value={s.hireDate}
                            onChange={e => patch(s.id, { hireDate: e.target.value }, "입사일이 저장되었습니다.")}
                            data-testid={`input-hire-${s.id}`} />
                        </label>
                        <Button variant="outline" size="sm" onClick={() => patch(s.id, { leaveEnabled: s.leaveEnabled === 1 ? 0 : 1 })}>
                          연차 {s.leaveEnabled === 1 ? "해제" : "적용"}
                        </Button>
                        {s.staffRole !== "owner" && (
                          <Button variant="outline" size="sm" onClick={() => changeRole(s)} data-testid={`button-role-${s.id}`}>
                            {s.staffRole === "lead" ? "매니저 해제" : "매니저 지정"}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" aria-expanded={pwFor === s.id}
                          onClick={() => { setPwFor(pwFor === s.id ? null : s.id); setPw(""); }}>
                          <KeyRound />비밀번호
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => patch(s.id, { active: s.active === 1 ? 0 : 1 })}>
                          {s.active === 1 ? "비활성화" : "활성화"}
                        </Button>
                        {s.staffRole !== "owner" && (
                          <button className="people-danger" onClick={() => remove(s.id, s.name)}>계정 삭제</button>
                        )}
                      </div>
                      {pwFor === s.id && (
                        <div className="people-password">
                          <Input type="password" autoComplete="new-password" aria-label="새 비밀번호" value={pw}
                            onChange={e => setPw(e.target.value)} placeholder="새 비밀번호 (6자 이상)" />
                          <Button size="sm" onClick={() => resetPassword(s.id)}>변경</Button>
                          <Button size="sm" variant="ghost" onClick={() => { setPwFor(null); setPw(""); }}>취소</Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {!isOwner && <p className="people-note">계정 생성과 수정은 대표만 가능합니다.</p>}
      </div>
    </AdminLayout>
  );
}
