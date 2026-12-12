/** Keep server diagnostics out of notifications. Never retry a write from here. */
export function staffFeedback(error: unknown, reading = false): string {
  const message = error instanceof Error ? error.message : "";
  const status = Number(message.match(/^(\d{3}):/)?.[1]);
  if (status === 401) return "로그인 시간이 만료됐습니다. 다시 로그인해 주세요.";
  if (status === 403) return "이 작업을 할 권한이 없습니다. 관리자에게 문의해 주세요.";
  if (status === 404) return "해당 항목을 찾을 수 없습니다. 목록을 다시 확인해 주세요.";
  if (status === 429) return "요청이 많습니다. 잠시 후 다시 시도해 주세요.";
  if (reading) return "연결 상태를 확인한 뒤 다시 불러와 주세요.";
  if (status === 400 || status === 409 || status === 422) {
    try {
      const detail = JSON.parse(message.slice(4)).message;
      if (typeof detail === "string" && detail.length <= 150 && /[가-힣]/.test(detail)
        && !/[<>{}\[\]\r\n]|https?:|\b(?:SQLITE|Error|stack|token)\b/i.test(detail)) return detail;
    } catch { /* Fall back to instructions for this status. */ }
    return status === 409 ? "최신 기록을 확인한 뒤 다시 시도해 주세요." : "입력한 값과 필수 항목을 확인해 주세요.";
  }
  return "처리 결과를 확인할 수 없습니다. 중복 입력을 막기 위해 목록에서 반영 여부를 먼저 확인해 주세요.";
}
