export { matchesSearch } from "../lib/record-search";

export function ResetFilters({ active, reset }: { active: boolean; reset: () => void }) {
  return active ? <button type="button" className="work-reset" onClick={reset}>조건 초기화</button> : null;
}

export function ListRetry({ subject, retry }: { subject: string; retry: () => unknown }) {
  return (
    <div role="alert" className="work-retry">
      <span>{subject} 조회에 실패했습니다.</span>
      <button type="button" onClick={() => void retry()}>다시 조회</button>
    </div>
  );
}
