// 바로빌에 등록한 카드의 승인내역을 읽는다. 조회만 한다.
// 명세: https://dev.barobill.co.kr/docs/references/카드조회-API
import { createHash } from "node:crypto";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import type { BankCredentials } from "./bank-connection";

const NS = "http://ws.baroservice.com/";
const parser = new XMLParser({ removeNSPrefix: true, parseTagValue: false });
const builder = new XMLBuilder({ ignoreAttributes: false });
const list = (x: any): any[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (v: unknown) => (v == null || typeof v === "object" ? "" : String(v).trim());

export type CardLine = {
  card: string; tail: string; key: string; at: string;
  type: "spend" | "refund" | "void" | "unknown";
  approvalNo: string; amount: number; currency: string; merchant: string; debit: boolean;
};

async function call(method: "GetCards" | "GetApprovalHistories" | "GetCardManagementURL" | "GetBankAccountManagementURL", fields: Record<string, string | number>) {
  const what = method === "GetBankAccountManagementURL" ? "통장" : "카드";
  const body = builder.build({ "soap:Envelope": { "@_xmlns:soap": "http://schemas.xmlsoap.org/soap/envelope/", "soap:Body": { [method]: { "@_xmlns": NS, ...fields } } } });
  let r: Response;
  try {
    r = await fetch(`https://ws.baroservice.com/${what === "통장" ? "BANKACCOUNT" : "CARD"}.asmx`, { method: "POST", headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${NS}${method}"` }, body, signal: AbortSignal.timeout(25000), redirect: "error" });
  } catch { throw new Error(`바로빌 ${what} 응답을 받지 못했습니다. 잠시 뒤 다시 확인해 주세요.`); }
  if (!r.ok) throw new Error(`바로빌 ${what} 통신 오류 (${r.status})`);
  const response = parser.parse(await r.text())?.Envelope?.Body?.[method + "Response"];
  if (!response) throw new Error(`바로빌 ${what} 응답 형식을 확인할 수 없습니다.`);
  return response[method + "Result"];
}

/** 카드번호는 저장하지 않는다. 같은 카드인지 가리는 값과 끝 네 자리만 남긴다. */
export function normalizeCardLine(row: any, number: string): CardLine {
  const at = text(row.ApprovalDT), key = text(row.HistoryKey), raw = text(row.ApprovalAmount).replace(/,/g, "");
  if (!key || !/^\d{14}$/.test(at)) throw new Error("카드 내역의 식별번호와 일시를 확인해 주세요.");
  const amount = Number(raw);
  if (!raw || !Number.isFinite(amount)) throw new Error("카드 금액 형식을 확인해 주세요.");
  const type = text(row.ApprovalType).replace(/\s/g, "");
  // 해외 결제는 승인금액이 외화다. 통화가 비어 있어도 소수점이 있으면 원화로 보지 않는다.
  const currency = text(row.CurrencyCode).toUpperCase() || (text(row.UseLocation).includes("해외") || !Number.isInteger(amount) ? "외화" : "KRW");
  return {
    card: createHash("sha256").update("knit-card:" + number).digest("hex").slice(0, 24), tail: number.slice(-4), key, at,
    type: type === "승인" ? "spend" : ["취소", "승인취소", "부분취소", "환불"].includes(type) ? "refund" : type === "거절" ? "void" : "unknown",
    approvalNo: text(row.ApprovalNum), amount: currency === "KRW" ? Math.abs(Math.round(amount)) : Math.abs(amount), currency,
    merchant: text(row.StoreName) || "가맹점 이름 없음", debit: text(row.IsDebit).toLowerCase() === "true",
  };
}

/** 바로빌의 카드·통장 등록 창 주소. 로그인된 채로 열리고 60초만 쓸 수 있으므로 저장하거나 기록하지 않는다. */
export async function manageUrl(source: "bank" | "card", c: BankCredentials): Promise<string> {
  const result = text(await call(source === "bank" ? "GetBankAccountManagementURL" : "GetCardManagementURL", { CERTKEY: c.key, CorpNum: c.corp, ID: c.id, PWD: "" }));
  if (/^-\d+$/.test(result)) throw new Error(`바로빌 등록 창을 열지 못했습니다 (${result}). 바로빌 연결 정보를 확인해 주세요.`);
  let url: URL; try { url = new URL(result); } catch { throw new Error("바로빌 등록 창 주소를 확인할 수 없습니다."); }
  if (url.protocol !== "https:" || !(url.hostname === "barobill.co.kr" || url.hostname.endsWith(".barobill.co.kr"))) throw new Error("바로빌 등록 창 주소를 확인할 수 없습니다.");
  return url.href;
}

export async function readCardLines(from: string, to: string, c: BankCredentials): Promise<{ cards: number; lines: CardLine[] }> {
  const base = { CERTKEY: c.key, CorpNum: c.corp }, code = (n: number) => new Error(`바로빌 카드 조회 오류 (${n}). 바로빌에서 카드조회 이용 상태를 확인해 주세요.`);
  const cards = list((await call("GetCards", { ...base, CollectTarget: "APPROVAL", AvailOnly: 1 }))?.CardInfo).map((x) => text(x.CardNum)).filter(Boolean);
  const failed = cards.find((n) => n.startsWith("-"));
  if (failed && failed !== "-50101") throw code(Number(failed)); // -50101: 등록된 카드가 없음
  const numbers = failed ? [] : cards, lines: CardLine[] = [];
  for (const number of numbers)
    for (let page = 1; ; page++) {
      const r = await call("GetApprovalHistories", { ...base, ID: c.id, CardNum: number, StartDate: from.replaceAll("-", ""), EndDate: to.replaceAll("-", ""), CountPerPage: 100, CurrentPage: page, OrderDirection: 1 });
      const current = Number(r?.CurrentPage), max = Number(r?.MaxPageNum);
      if (current === -50152) break; // 이 기간에 쓴 내역이 없음
      if (!(current >= 0)) throw code(current);
      if (!Number.isInteger(max) || max < 0 || max > 200) throw new Error("카드 조회 페이지 정보를 확인해 주세요.");
      lines.push(...list(r.Histories?.CardApprovalHistory).map((x) => normalizeCardLine(x, number)));
      if (page >= max) break;
    }
  return { cards: numbers.length, lines };
}
