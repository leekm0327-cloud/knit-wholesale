function compact(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[\s.()–-]/g, "").replace(/(\d),(?=\d)/g, "$1");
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
