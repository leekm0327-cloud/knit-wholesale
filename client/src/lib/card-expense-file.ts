export type ForeignAmount = { value: number; code: string };
type Item = { date: string; merchant: string; source: string; refNo: string; foreign?: ForeignAmount };
export type ParsedRow = Item & { amount: number; amountCurrency: "KRW" };
export type PendingRow = Item & { foreign?: ForeignAmount };
export type CardImport = { rows: ParsedRow[]; pending: PendingRow[] };

const currencies = /(?:^|[^A-Z])(KRW|USD|JPY|EUR|GBP|CNY|RMB|HKD|AUD|CAD|SGD|TWD|THB|VND|CHF|NZD|IDR|PHP|MYR|AED|INR|MXN|SEK|NOK|DKK|PLN|BRL|TRY|ZAR)(?![A-Z])/i;
const overseas = /해외|국외|외화|현지통화|외국통화|overseas|foreign/i;
const amountHeader = /금액|출금|결제액|청구액|원화환산액|amount/i;
const wonMark = /KRW|원화|한화|₩|\(원\)|원$/i;

function currency(value: string) {
  const code = value.match(currencies)?.[1]?.toUpperCase();
  if (code) return code === "RMB" ? "CNY" : code;
  if (/미화|US\$|달러/i.test(value) || /^[+-]?\s*\$/.test(value)) return "USD";
  if (/일본엔|엔화/.test(value)) return "JPY";
  if (/유로|€/.test(value)) return "EUR";
  if (wonMark.test(value)) return "KRW";
  return "";
}
function find(cells: string[], re: RegExp) {
  return cells.findIndex((x) => re.test(x));
}
function toDate(s = "") {
  const m = s.match(/(\d{4})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}
function number(v = ""): number | null {
  if (!/\d/.test(v)) return null;
  const stripped = v.replace(/[^0-9.\-−]/g, "").replace("−", "-");
  const n = Number(stripped);
  return Number.isFinite(n) ? (n > 0 && /\(.*\)/.test(v) ? -n : n) : null;
}

export function parseExpenseTable(raw: unknown[][], source: string, context = source, forceOverseas = false): CardImport {
  const rows: ParsedRow[] = [], pending: PendingRow[] = [];
  let header: string[] = [];
  let section = context.normalize("NFC");
  let index: {date:number; merchant:number; alt:number; withdraw:number; balance:number; ref:number; unit:number; div:number} | undefined;
  for (const line of raw) {
    const cells = line.map((x) => String(x ?? "").normalize("NFC").trim());
    const populated = cells.filter(Boolean);
    if (populated.length < 3 && populated.length > 0 && !cells.some((x) => !!toDate(x))
      && /국내|해외|국외|외화|overseas|foreign/i.test(populated.join(" "))) {
      section = populated.join(" ");
      index = undefined;
      continue;
    }
    const normalized = cells.map((x) => x.replace(/\s/g, ""));
    const date = find(normalized, /승인일|이용일|거래일|사용일|매출일/);
    const merchant = find(normalized, /가맹점|이용하신곳|적요|보낸분|받는분|거래처|내용|이용처/);
    if (date >= 0 && merchant >= 0 && normalized.some((x) => amountHeader.test(x))) {
      header = normalized;
      index = {date,merchant,alt:find(normalized,/적요|내용|거래유형|구분/),withdraw:find(normalized,/출금/),
        balance:find(normalized,/잔액/),ref:find(normalized,/승인번호/),
        unit:find(normalized,/^(?:(?:거래|이용|결제|현지|원거래)?통화(?:코드)?|통화단위|currency)$/i),
        div:find(normalized,/국내외|국내\/해외|이용구분|거래구분|국내해외/)};
      continue;
    }
    if (!index) continue;
    const usedDate = toDate(cells[index.date]);
    const name = cells[index.merchant] || cells[index.alt] || "";
    if (!usedDate || !name || /^(소계|합계|총계)$/.test(name)) continue;
    const base = { date: usedDate, merchant: name, source: source.slice(0, 20), refNo: cells[index.ref] || "" };
    const amountCols = header.map((h,i) => amountHeader.test(h) && !/수수료|할인|캐시백|부가세|포인트|잔액|입금|공급가|할부잔액/.test(h) ? i : -1).filter((i) => i >= 0);
    if (index.withdraw >= 0 || index.balance >= 0) {
      const value = number(cells[index.withdraw >= 0 ? index.withdraw : amountCols[0]]);
      if (value === null || (index.withdraw >= 0 ? value <= 0 : value >= 0)) continue;
      rows.push({...base, amount: Math.abs(Math.round(value)), amountCurrency:"KRW"});
      continue;
    }
    const read = amountCols.map((i) => ({h:header[i], value:number(cells[i]), unit:currency(cells[i]) || currency(header[i])}));
    const unit = currency(cells[index.unit] ?? "");
    const rowDomestic = /국내/.test(cells[index.div] ?? "") || unit === "KRW";
    const label = cells[index.div] ?? "";
    const isOverseas = (unit && unit !== "KRW") || read.some((x) => x.value !== null && x.value !== 0 && ((x.unit && x.unit !== "KRW") || overseas.test(x.h)))
      || overseas.test(label) || (!rowDomestic && (forceOverseas || (!/국내/.test(section) && overseas.test(section))));
    const settled = read.filter((x) => x.unit === "KRW" && x.value !== null)
      .sort((a,b) => Number(/청구|결제/.test(b.h))-Number(/청구|결제/.test(a.h)))[0];
    const generic = read.filter((x) => !x.unit && !overseas.test(x.h));
    const original = read.find((x) => x.value !== null && x.value !== 0 && x.unit && x.unit !== "KRW")
      ?? read.find((x) => x.value !== null && x.value !== 0 && !x.unit && overseas.test(x.h))
      ?? (isOverseas ? generic.find((x) => x.value !== null) : undefined);
    const foreignCode = original?.unit || (unit !== "KRW" && unit) || currency(section) || (forceOverseas ? "USD" : "");
    const foreign = original && original.value !== null ? {value: original.value, code: foreignCode} : undefined;
    const genericValue = generic.find((x) => x.value !== null);
    const ambiguousDecimal = !settled && genericValue?.value != null && !Number.isInteger(genericValue.value);
    const charged = settled?.value ?? (!isOverseas && !ambiguousDecimal ? genericValue?.value : undefined);
    if (charged == null || charged === 0) {
      if (isOverseas && (foreign || read.some((x) => x.value !== null))) pending.push({...base, foreign});
      else if (ambiguousDecimal) pending.push({...base, foreign:{value:genericValue!.value!,code:""}});
      continue;
    }
    rows.push({...base, amount:Math.round(charged), amountCurrency:"KRW", foreign});
  }
  return {rows, pending};
}

const refKey = (r: Item) => JSON.stringify([r.date, r.refNo]);
export function holdUnsettledTransactions(batch: CardImport): CardImport {
  const unknownRefs = new Set(batch.pending.filter((r) => r.refNo).map(refKey));
  const rows = batch.rows.filter((r) => !r.refNo || !unknownRefs.has(refKey(r)));
  return {rows, pending:[...batch.pending, ...batch.rows.filter((r) => r.refNo && unknownRefs.has(refKey(r)))]};
}

export function formatOriginalAmount(foreign: ForeignAmount) {
  return `${foreign.code || "외화"} ${new Intl.NumberFormat("ko-KR", {minimumFractionDigits: foreign.code === "USD" ? 2 : 0, maximumFractionDigits: 6}).format(foreign.value)}`;
}
