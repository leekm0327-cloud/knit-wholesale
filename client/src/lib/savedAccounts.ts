// 이 기기에 저장된 거래처 계정 (여러 지점 계정 전환용)
// 목록과 로그인 상태는 서버가 기기별로 기억한다. 브라우저에는 비밀번호를 저장하지 않는다.
import { API_BASE, queryClient } from "./queryClient";

export interface SavedAccount {
  id: number;
  businessName: string;
  managerName: string;
}

export const SAVED_ACCOUNTS_KEY = ["/api/auth/saved-accounts"];
const OLD_KEY = "knit_saved_accounts_v1";
let moving = false;

/**
 * 예전에는 비밀번호를 브라우저에 그대로 저장했다. 남아 있으면 한 번만 서버에 확인해 새 방식으로 옮기고 지운다.
 * 서버가 답하지 못하면 지우지 않고 다음에 다시 시도한다.
 */
export async function moveOldSavedPasswords() {
  if (moving) return;
  let raw: string | null = null;
  try { raw = localStorage.getItem(OLD_KEY); } catch { return; }
  if (raw === null) return;
  moving = true;
  try {
    let accounts: { businessName: string; password: string }[] = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed))
        accounts = parsed
          .filter((a) => a && typeof a.businessName === "string" && a.businessName && typeof a.password === "string" && a.password)
          .slice(-20)
          .map((a) => ({ businessName: a.businessName, password: a.password }));
    } catch { /* 읽을 수 없는 값은 옮기지 않고 지운다 */ }
    if (accounts.length) {
      const res = await fetch(`${API_BASE}/api/auth/saved-accounts/import`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accounts }),
      });
      if (!res.ok && res.status !== 400) return;
    }
    localStorage.removeItem(OLD_KEY);
    queryClient.invalidateQueries({ queryKey: SAVED_ACCOUNTS_KEY });
  } catch { /* 연결되지 않으면 다음에 다시 */ } finally {
    moving = false;
  }
}
