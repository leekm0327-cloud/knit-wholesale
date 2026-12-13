function compact(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[\s.()–-]/g, "");
}

export function matchesSearch(term: string, fields: readonly unknown[]) {
  const tokens = term.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const text = fields.map(field => String(field ?? "").normalize("NFKC").toLowerCase());
  const flat = text.map(compact);
  return tokens.every(token => {
    const key = compact(token);
    return key ? flat.some(value => value.includes(key)) : text.some(value => value.includes(token));
  });
}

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
