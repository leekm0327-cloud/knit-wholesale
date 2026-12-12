// #3 멀티 계정 빠른 전환
// 한 사장님이 여러 지점(상호명 계정)을 운영할 때, 로그아웃/로그인 없이
// 저장된 계정 사이를 바로 전환할 수 있는 드롭다운.
import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { getSavedAccounts, removeAccount, saveAccount } from "@/lib/savedAccounts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronsUpDown, Plus, Loader2 } from "lucide-react";

export function AccountSwitcher() {
  const { user } = useAuth();
  const { clear: clearCart, count } = useCart();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [switching, setSwitching] = useState(false);
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [accounts, setAccounts] = useState(getSavedAccounts);

  function refresh() {
    setAccounts(getSavedAccounts());
  }

  // 로그인 상태가 아니면 노출하지 않음.
  // 계정이 1개여도 '다른 계정 추가 로그인' 진입점을 제공하기 위해 항상 표시함.
  if (!user) {
    return null;
  }

  const others = accounts.filter(acc => acc.businessName !== user.businessName);
  const label = others.length ? "계정 전환" : "계정 추가";

  async function switchTo(businessName: string, password: string) {
    if (businessName === user?.businessName) return;
    setSwitching(true);
    try {
      // 서버 세션을 새 계정으로 교체 (기존 세션 쿠키를 덮어씀)
      const res = await apiRequest("POST", "/api/auth/login", {
        businessName,
        password,
        rememberMe: true,
      });
      const nextUser = await res.json();
      // 이전 계정의 장바구니가 섞이지 않도록 비우기
      clearCart();
      // 최종적으로 전환할 계정을 저장(마지막 접속 계정 갱신)
      saveAccount({ businessName, password, managerName: nextUser.managerName });
      // React Query 캐시를 부분적으로 갱신하면 staleTime:Infinity + 관찰자 재구독
      // 타이밍에 따라 헤더/체크 표시가 이전 계정으로 남는 경합이 발생함.
      // 세션 쿠키는 이미 새 계정으로 바뀌었으므로, 전체 새로고침으로
      // 모든 상태를 새 세션 기준으로 확실하게 다시 로드한다.
      // (해시 라우팅) 카탈로그로 이동 후 전체 리로드.
      window.location.hash = "#/catalog";
      window.location.reload();
    } catch (err: any) {
      // 비밀번호 변경 등으로 저장된 정보가 더 이상 유효하지 않을 수 있음
      toast({
        title: "계정 전환 실패",
        description: `${errMsg(err)} 저장된 로그인 정보가 만료되었을 수 있습니다.`,
        variant: "destructive",
      });
      setSwitching(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={(next) => {
      if (next) refresh();
      setRemoving(null);
      setOpen(next);
    }}>
      <PopoverTrigger asChild>
        <button type="button" data-testid="button-account-switcher" disabled={switching}
          className="inline-flex items-center gap-1" aria-label={label}>
          {switching ? <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            : <ChevronsUpDown size={15} aria-hidden="true" />}
          {switching ? "전환 중" : label}
        </button>
      </PopoverTrigger>
      <PopoverContent className="partner-account-menu" collisionPadding={{ top: 12, bottom: 12 }} align="center"
        aria-labelledby="account-menu-heading" data-testid="account-menu"
        onOpenAutoFocus={e => { e.preventDefault(); heading.current?.focus(); }}>
        <h2 id="account-menu-heading" tabIndex={-1} ref={heading}>현재 계정</h2>
        <p className="partner-account-name">
          <strong>{user.businessName}</strong>{user.managerName && <span>{user.managerName}</span>}
        </p>
        {others.length > 0 && (
          <>
            <h3>이 기기에 저장된 다른 계정</h3>
            {count > 0 && (
              <p className="partner-switch-note">계정을 전환하면 장바구니에 담은 상품 {count}개가 비워집니다.</p>
            )}
            <ul>
              {others.map(acc => (
                <li key={acc.businessName}>
                  {removing === acc.businessName ? (
                    <div className="partner-remove-confirm">
                      <p>이 기기에서 <strong>{acc.businessName}</strong>의 저장된 로그인 정보를 지울까요?</p>
                      <div>
                        <button type="button" autoFocus onClick={() => {
                          setRemoving(null);
                          heading.current?.focus();
                        }}>취소</button>
                        <button type="button" data-testid="confirm-forget" onClick={() => {
                          removeAccount(acc.businessName);
                          refresh();
                          setRemoving(null);
                          heading.current?.focus();
                        }}>저장 해제</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button type="button" disabled={switching} className="partner-account-name"
                        data-testid={`account-item-${acc.businessName}`}
                        aria-label={`${acc.businessName} 계정으로 전환`}
                        onClick={() => switchTo(acc.businessName, acc.password)}>
                        <strong>{acc.businessName}</strong>
                        {acc.managerName && <span>{acc.managerName}</span>}
                      </button>
                      <button type="button" disabled={switching} className="partner-forget"
                        data-testid={`account-remove-${acc.businessName}`}
                        aria-label={`${acc.businessName} 로그인 정보 저장 해제`}
                        onClick={() => setRemoving(acc.businessName)}>저장 해제</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" disabled={switching} className="partner-account-add" data-testid="account-add-new"
          onClick={() => {
            try { sessionStorage.setItem("knit.addAccount", "1"); } catch { /* 무시 */ }
            setOpen(false);
            navigate("/login");
          }}>
          <Plus size={16} aria-hidden="true" /> 다른 계정 추가 로그인
        </button>
      </PopoverContent>
    </Popover>
  );
}
