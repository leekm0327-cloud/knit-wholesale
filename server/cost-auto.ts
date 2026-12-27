// 비용 자동 반영. 통장 출금과 카드 사용을 읽어, 아는 곳은 지출로 넣고 모르는 곳만 물어본다.
//
//  1) 정해 둔 분류가 있거나 과거에 두 번 이상 같은 분류로 적은 곳만 저절로 넣는다. 나머지는 묻는다.
//  2) 같은 돈을 두 번 넣지 않는다. 카드대금·본인 이체·공장 지급은 비용이 아니고, 같은 금액의 지출이 이미 있으면 묻는다.
//  3) 사람이 적은 지출은 고치거나 지우지 않는다. 자동으로 넣은 것만 되돌린다.
import type Database from "better-sqlite3";
import { z } from "zod";
import { COST_SOURCES, LEDGER_START_LIMIT, type CostAction, type CostActionKind, type CostAsk, type CostAutoStatus, type CostPlace, type CostSource } from "../shared/auto-ledger";
import { isSupplierSettlement } from "../shared/bank-supplier-settlement";
import { kstYmdFromTs } from "../shared/orderDate";
import { SECTOR_LABEL, sectorSchema, type Sector } from "../shared/schema";
import { dayPlus } from "../shared/staff-alerts";
import { Conflict, hasTable, once, readJob, saveJob, startError } from "./auto-job";
import type { CardLine } from "./barobill-card";
import type { BankLive } from "./bank-review";
import { matchSupplies, suggestUse } from "./supply-match";
import { addDraw, initOwnerMoney, openFront, ownTransfer, personalCategoryFor, revertPersonal, setRepaid } from "./owner-money";
import { classifyRows, merchantKey, rememberRule, type ClassifiedRow } from "./expense-import";

type DB = Database.Database;
export const COST_JOB = "cost_sync";
export type CostClients = { bank: () => BankLive; cards: (from: string, to: string) => Promise<{ cards: number; lines: CardLine[] }> };
type Line = { source: CostSource; id: number; at: string; date: string; amount: number; name: string; tail: string; card: string; type: string; currency: string; approvalNo: string; debit: boolean };
type Spent = { id: number; date: string; amount: number; memo: string; category: string; sector: string };
type Choice = { kind: CostActionKind; category: string; sector: Sector; expenseId?: number };
type Judged = { line: Line; choice: Choice | null; ask: CostAsk | null };

const dayOf = (at: string) => `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}`;
const sourceList = (v: unknown): CostSource[] => (Array.isArray(v) ? (["bank", "card"] as const).filter((s) => v.includes(s)) : ["bank"]);
export const costJob = (db: DB) => { const j = readJob(db, COST_JOB, 6, 40); return { ...j, sources: sourceList(j.config.sources) }; };
const sectorOf = (v: unknown): Sector => { const p = sectorSchema.safeParse(v); return p.success ? p.data : "common"; };

export function initCostAuto(db: DB) {
  // 카드번호와 가맹점 주소·전화는 저장하지 않는다.
  db.exec(`CREATE TABLE IF NOT EXISTS card_lines(id INTEGER PRIMARY KEY, card TEXT NOT NULL, tail TEXT NOT NULL, key TEXT NOT NULL, at TEXT NOT NULL, type TEXT NOT NULL, approval_no TEXT NOT NULL,
      amount REAL NOT NULL, currency TEXT NOT NULL, merchant TEXT NOT NULL, debit INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, UNIQUE(card,key));
    CREATE INDEX IF NOT EXISTS card_lines_state ON card_lines(state,at);
    CREATE TABLE IF NOT EXISTS cost_actions(id INTEGER PRIMARY KEY, source TEXT NOT NULL, line_id INTEGER NOT NULL, kind TEXT NOT NULL, target_id INTEGER, posting_id INTEGER,
      category TEXT NOT NULL DEFAULT '', sector TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL, actor INTEGER NOT NULL, at INTEGER NOT NULL, undone_at INTEGER, undone_by INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS cost_actions_line ON cost_actions(source,line_id) WHERE undone_at IS NULL;
    CREATE TABLE IF NOT EXISTS cost_sync_state(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  initOwnerMoney(db);
}
const readState = (db: DB, key: string) => (db.prepare("SELECT value FROM cost_sync_state WHERE key=?").get(key) as { value: string } | undefined)?.value ?? "";
const writeState = (db: DB, key: string, value: string) => { db.prepare("INSERT INTO cost_sync_state VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, value); };

/** 해외 가맹점은 이름이 'SAN FRANCISCO USA'처럼 나라 부호로 끝난다. 카드사가 통화를 원화로 잘못 주면 달러가 원으로 적히므로 원화로 믿지 않는다. */
export const cardCurrency = (r: { currency: string; merchant: string }) => (r.currency === "KRW" && !/[가-힣]/.test(r.merchant) && /\s(USA|GBR|IRL|SGP|HKG|JPN|NLD|DEU|FRA|LUX|CAN|AUS|CHN|TWN|EST|SWE|CHE)\s*$/i.test(r.merchant) ? "외화" : r.currency);
const cardLine = (r: any): Line => ({ source: "card", id: r.id, at: r.at, date: dayOf(r.at), amount: r.amount, name: r.merchant, tail: r.tail, card: r.card, type: r.type, currency: cardCurrency(r), approvalNo: r.approval_no, debit: !!r.debit });
function pendingLines(db: DB, from: string, sources: CostSource[]): Line[] {
  const since = from.replaceAll("-", ""), out: Line[] = [];
  if (sources.includes("bank"))
    for (const r of db.prepare("SELECT id,at,withdraw,deposit,remark,account FROM bank_review WHERE environment='production' AND state='pending' AND withdraw>0 AND deposit=0 AND substr(at,1,8)>=? AND NOT EXISTS(SELECT 1 FROM bank_live_postings p WHERE p.bank_id=bank_review.id AND p.cancelled_at IS NULL)").all(since) as any[])
      // 공장 지급은 발주할 때 이미 원가로 잡혔다. 통장 내역 화면에서만 다룬다.
      if (!isSupplierSettlement(r)) out.push({ source: "bank", id: r.id, at: r.at, date: dayOf(r.at), amount: r.withdraw, name: r.remark || "적요 없음", tail: String(r.account).slice(-4), card: "", type: "spend", currency: "KRW", approvalNo: "", debit: false });
  if (sources.includes("card"))
    for (const r of db.prepare("SELECT * FROM card_lines WHERE state='pending' AND substr(at,1,8)>=?").all(since) as any[])
      out.push(cardLine(r));
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
}

/** 어느 지출이 이미 통장이나 카드 한 줄과 짝지어졌는지 */
export function takenExpenses(db: DB): Map<number, CostSource> {
  const taken = new Map<number, CostSource>();
  for (const r of db.prepare("SELECT ledger_id AS id FROM bank_live_postings WHERE kind='expense' AND cancelled_at IS NULL AND ledger_id IS NOT NULL UNION SELECT target_id FROM bank_review WHERE environment='production' AND state='expense' AND target_id IS NOT NULL").all() as { id: number }[]) taken.set(r.id, "bank");
  for (const r of db.prepare("SELECT target_id AS id FROM cost_actions WHERE source='card' AND kind IN ('expense','link') AND undone_at IS NULL AND target_id IS NOT NULL").all() as { id: number }[]) taken.set(r.id, "card");
  return taken;
}
/** 한쪽 지출과 같은 돈이라 비용에서 뺀 줄. 지출 하나에 줄 하나만 짝짓는다. */
const mirrored = (db: DB, source: CostSource) => new Set((db.prepare("SELECT target_id AS id FROM cost_actions WHERE kind='exclude' AND source=? AND undone_at IS NULL AND target_id IS NOT NULL").all(source) as { id: number }[]).map((r) => r.id));
const costCategories = (db: DB) => db.prepare("SELECT name,sector FROM fixed_cost_items WHERE active=1 ORDER BY sort_order,id").all() as { name: string; sector: string }[];

/** 대기 중인 줄마다 저절로 넣을지, 물어볼지 정한다. 화면과 반영이 같은 판단을 쓴다. */
export function judge(db: DB, from: string, sources: CostSource[]): Judged[] {
  const lines = pendingLines(db, from, sources);
  if (!lines.length) return [];
  const guess = classifyRows(lines.map((l) => ({ date: l.date, merchant: l.name, amount: Math.round(l.amount) })));
  const taken = takenExpenses(db), mine = ownTransfer(db), names = new Set(costCategories(db).map((c) => c.name));
  const near = db.prepare("SELECT id,expense_date AS date,amount,memo,category,sector FROM expenses WHERE amount=? AND expense_date BETWEEN ? AND ? ORDER BY id");
  // 처리한 적이 있는데 다시 대기로 돌아온 줄은 누군가 되돌린 것이다. 또 저절로 넣지 않는다.
  const held = new Set((db.prepare("SELECT DISTINCT source||':'||line_id AS k FROM cost_actions UNION SELECT 'bank:'||bank_id FROM bank_live_postings WHERE cancelled_at IS NOT NULL").all() as { k: string }[]).map((r) => r.k));
  const household = db.prepare("SELECT id,memo FROM personal_ledger WHERE type='expense' AND date=? AND amount=? AND id NOT IN (SELECT target_id FROM cost_actions WHERE kind='personal' AND undone_at IS NULL)");
  const always = new Set((db.prepare("SELECT merchant_key AS k FROM expense_rules WHERE ask=1").all() as { k: string }[]).map((r) => r.k));
  const mirrors = { bank: mirrored(db, "bank"), card: mirrored(db, "card") };
  const inBank = db.prepare("SELECT 1 FROM bank_review WHERE environment='production' AND withdraw=? AND deposit=0 AND substr(at,1,8) BETWEEN ? AND ?");
  // 가계부에 저절로 넣은 개인 지출도 통장과 카드에 함께 나올 수 있다.
  const personal = db.prepare("SELECT 1 FROM cost_actions a JOIN personal_ledger p ON p.id=a.target_id WHERE a.kind='personal' AND a.undone_at IS NULL AND a.source<>? AND p.amount=? AND p.date BETWEEN ? AND ?");
  // 이번에 넣을 것끼리도 겹칠 수 있다. 체크카드는 통장과 카드에 같은 돈이 함께 나온다.
  const planned: { source: CostSource; date: string; amount: number; name: string }[] = [], paired = new Set<number>();
  return lines.map((l, i) => {
    const g: ClassifiedRow = guess[i], refund = l.type === "refund", foreign = l.currency !== "KRW" ? l.currency : "";
    const spent = near.all(l.amount, dayPlus(l.date, -3), dayPlus(l.date, 3)) as Spent[];
    const free = spent.filter((e) => !taken.has(e.id) && !paired.has(e.id));
    const exact = free.find((e) => e.date === l.date && merchantKey(e.memo) === g.key);
    const other = free[0] ?? spent.find((e) => taken.has(e.id) && taken.get(e.id) !== l.source && !mirrors[l.source].has(e.id));
    const same = (p: { source: CostSource; date: string; amount: number }) => p.source !== l.source && p.amount === l.amount && Math.abs(Date.parse(p.date) - Date.parse(l.date)) <= 3 * 86400000;
    const twin = planned.some(same) || !!personal.get(l.source, l.amount, dayPlus(l.date, -3), dayPlus(l.date, 3)), both = twin || lines.some(same);
    const bothText = `${COST_SOURCES[l.source === "bank" ? "card" : "bank"]}에도 같은 금액이 있습니다. 같은 결제라면 한쪽만 비용입니다`;
    // once: 겹침, 되돌림, 취소, 외화는 이 한 건의 일이다. 그 답을 그곳의 규칙으로 삼으면 다음 비용이 빠진다.
    const ask = (reason: string, once: boolean, similar: Spent | null = null): Judged => ({ line: l, choice: null, ask: {
      source: l.source, id: l.id, date: l.date, amount: l.amount, name: l.name, tail: l.tail, refund, foreign, reason, category: names.has(g.category) ? g.category : "", sector: sectorOf(g.sector),
      // 본인 계좌로 보낸 돈은 그때마다 뜻이 다르다. 기억하지 않는 것을 처음 값으로 둔다.
      remember: once ? null : !always.has(g.key) && !(l.source === "bank" && mine(l.name)), suggest: g.excluded || twin ? "exclude" : g.personal ? "personal" : "expense", similar: similar && { id: similar.id, date: similar.date, memo: similar.memo, category: similar.category } } });
    const go = (choice: Choice): Judged => { if (choice.kind !== "exclude") planned.push({ source: l.source, date: l.date, amount: l.amount, name: l.name }); return { line: l, choice, ask: null }; };

    if (held.has(`${l.source}:${l.id}`)) return ask("되돌린 내역입니다. 다시 정해 주세요", true, free[0]);
    if (foreign) return ask(`${foreign === "외화" ? "해외" : foreign} 결제입니다. 청구된 원화 금액을 적어 주세요`, true);
    if (l.type === "unknown") return ask("승인인지 취소인지 알 수 없는 카드 내역입니다", true);
    if (refund && g.excluded && g.confidence === "high") return go({ kind: "exclude", category: "", sector: "common" });
    if (refund) return ask("카드 취소입니다. 원래 결제가 지출에 적혀 있다면 지출로 넣어 주세요. 그만큼 뺍니다", true);
    // 체크카드 결제는 통장에서 바로 빠진다. 통장 쪽을 비용으로 보고 카드 쪽은 뺀다.
    if (l.debit && sources.includes("bank") && inBank.get(l.amount, dayPlus(l.date, -1).replaceAll("-", ""), dayPlus(l.date, 1).replaceAll("-", ""))) return go({ kind: "exclude", category: "", sector: "common" });
    // 사람이 이미 적어 둔 같은 지출. 새로 넣지 않고 짝만 짓는다.
    if (exact) { paired.add(exact.id); return go({ kind: "link", category: exact.category, sector: sectorOf(exact.sector), expenseId: exact.id }); }
    if (g.excluded) return g.confidence === "high" ? go({ kind: "exclude", category: "", sector: "common" }) : ask(g.reason, false);
    if (other) return ask("같은 금액의 지출이 이미 있습니다", true, other);
    if (twin || (both && (g.confidence !== "high" || g.seen === 1))) return ask(bothText, true);
    if (g.confidence !== "high") return ask(g.reason, false);
    if (g.seen === 1) return ask("전에 한 번만 적은 곳입니다", false);
    // 가계부에 이미 적은 개인 지출이면 다시 적지 않는다.
    if (g.personal && (household.all(l.date, l.amount) as { memo: string }[]).some((h) => merchantKey(h.memo) === g.key)) return go({ kind: "exclude", category: "", sector: "common" });
    if (g.personal) return go({ kind: "personal", category: "", sector: "common" });
    if (!names.has(g.category)) return ask("전에 쓴 비용 항목이 지금 목록에 없습니다", false);
    return go({ kind: "expense", category: g.category, sector: sectorOf(g.sector) });
  });
}

/** 대표 화면에 알릴 것. 켜져 있지 않으면 null. */
export function costAutoSummary(db: DB) {
  if (!hasTable(db, "cost_actions")) return null;
  const s = costJob(db);
  if (!s.enabled || !s.from) return null;
  const asks = judge(db, s.from, s.sources).filter((j) => j.ask).map((j) => j.ask!);
  return { failed: s.lastStatus === "fail", asks: asks.length, oldest: asks[0]?.date ?? null };
}

export function createCostAuto(db: DB, clients: CostClients, now = () => Date.now()) {
  initCostAuto(db);
  const today = () => kstYmdFromTs(now());
  const setCard = (id: number, state: string) => db.prepare("UPDATE card_lines SET state=? WHERE id=?").run(state, id);
  const setBank = (id: number, state: string, target: number | null, memo: string, actor: number) =>
    db.prepare("UPDATE bank_review SET state=?,target_id=?,memo=?,updated_by=?,updated_at=? WHERE id=? AND environment='production'").run(state, target, memo, actor, now(), id);

  const liveAction = (source: CostSource, line: number) => db.prepare("SELECT * FROM cost_actions WHERE source=? AND line_id=? AND undone_at IS NULL").get(source, line) as any;
  /** 한 줄을 처리한다. 반드시 트랜잭션 안에서 부른다. */
  function settle(l: Line, c: Choice, actor: number, amount = l.amount) {
    const signed = l.type === "refund" ? -amount : amount, old = liveAction(l.source, l.id);
    // 통장 내역 화면에서 되돌린 기록이 남아 있으면 먼저 닫는다.
    if (old) {
      revertPersonal(db, old);
      db.prepare("UPDATE cost_actions SET undone_at=?,undone_by=? WHERE id=?").run(now(), actor, old.id);
    }
    let target: number | null = null, posting: number | null = null;
    if (c.kind === "link" || c.kind === "exclude") target = c.expenseId ?? null;
    else if (c.kind === "personal") target = Number(db.prepare("INSERT INTO personal_ledger(date,type,category_id,amount,memo,created_at) VALUES(?,'expense',?,?,?,?)").run(l.date, personalCategoryFor(db, l.name, now()), signed, l.name, now()).lastInsertRowid);
    else if (c.kind === "draw") target = addDraw(db, l.date, amount, l.name, now());
    else if (c.kind === "repay") {
      target = openFront(db, amount) ?? null;
      if (target === null) throw new Conflict("금액이 같은 대신 낸 돈이 없습니다.");
      setRepaid(db, target, now());
    } else if (c.kind === "expense" && l.source === "card") target = Number(db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,?,?)").run(l.date, c.category, signed, l.name, c.sector, now()).lastInsertRowid);
    else if (c.kind === "expense") {
      posting = clients.bank().post(l.id, { kind: "expense", category: c.category, sector: c.sector, memo: l.name, duplicateChecked: true, confirmProduction: true }, actor, true);
      target = (db.prepare("SELECT ledger_id AS id FROM bank_live_postings WHERE id=?").get(posting) as { id: number }).id;
    }
    if (l.source === "card") setCard(l.id, c.kind);
    else if (c.kind === "link") setBank(l.id, "expense", target, "이미 적은 지출과 연결", actor);
    else if (c.kind !== "expense") setBank(l.id, "other", null, ({ personal: "개인 지출", draw: "생활비로 가져옴", repay: "대신 낸 돈 돌려줌" } as Record<string, string>)[c.kind] ?? "비용 아님", actor);
    db.prepare("INSERT INTO cost_actions(source,line_id,kind,target_id,posting_id,category,sector,amount,actor,at) VALUES(?,?,?,?,?,?,?,?,?,?)").run(l.source, l.id, c.kind, target, posting, c.category, c.kind === "expense" || c.kind === "link" ? c.sector : "", signed, actor, now());
  }
  function revert(a: any, actor: number) {
    if (a.source === "bank") {
      if (a.kind === "expense") clients.bank().cancel(a.line_id, a.posting_id, "비용 자동 반영에서 되돌림", actor);
      else setBank(a.line_id, "pending", null, "", actor);
    } else {
      if (a.kind === "expense") db.prepare("DELETE FROM expenses WHERE id=?").run(a.target_id);
      setCard(a.line_id, "pending");
    }
    revertPersonal(db, a);
    db.prepare("UPDATE cost_actions SET undone_at=?,undone_by=? WHERE id=?").run(now(), actor, a.id);
  }

  /** 전액 취소된 카드 결제는 원래 결제와 짝지어 둘 다 없던 일로 한다. 이미 넣은 지출이면 같이 지운다. */
  function pairRefunds(from: string) {
    let paired = 0;
    for (const r of db.prepare("SELECT * FROM card_lines WHERE state='pending' AND type='refund' AND currency='KRW' AND approval_no<>'' AND substr(at,1,8)>=?").all(from.replaceAll("-", "")) as any[]) {
      const found = db.prepare("SELECT * FROM card_lines WHERE card=? AND approval_no=? AND type='spend' AND amount=? AND currency='KRW' AND at<=? AND state<>'cancelled'").all(r.card, r.approval_no, r.amount, r.at) as any[];
      if (found.length !== 1) continue;
      const action = liveAction("card", found[0].id);
      // 자동으로 넣은 지출이면 지운다. 아직 처리하지 않은 결제는 어디에도 적히지 않았을 때만 상쇄한다.
      // 직접 적었거나 통장 쪽으로 잡힌 결제라면 지출이 남아 있으므로 취소를 따로 묻는다.
      if (action?.kind === "expense" || action?.kind === "personal") revert(action, 0);
      else {
        const date = dayOf(found[0].at), low = dayPlus(date, -3), high = dayPlus(date, 3);
        if (action || found[0].state !== "pending" || date < from || found[0].debit
          || db.prepare("SELECT 1 FROM expenses WHERE amount=? AND expense_date BETWEEN ? AND ?").get(r.amount, low, high)
          || db.prepare("SELECT 1 FROM personal_ledger WHERE type='expense' AND amount=? AND date BETWEEN ? AND ?").get(r.amount, low, high)) continue;
      }
      setCard(found[0].id, "cancelled"); setCard(r.id, "cancelled"); paired++;
    }
    return paired;
  }
  function apply(actor = 0) {
    const s = costJob(db), done = { count: 0, amount: 0, linked: 0, excluded: 0, refunds: 0, failed: [] as string[] };
    if (!s.enabled || !s.from) return done;
    db.transaction(() => {
      if (s.sources.includes("card")) done.refunds = pairRefunds(s.from);
      for (const { line, choice } of judge(db, s.from, s.sources)) {
        if (!choice) continue;
        // 한 줄이 막혀도 나머지는 넣는다.
        try { db.transaction(() => settle(line, choice, actor))(); }
        catch (e) { done.failed.push(`${line.date} ${line.name}: ${(e as Error).message}`); continue; }
        if (choice.kind === "expense" || choice.kind === "personal") { done.count++; done.amount += line.amount; } else if (choice.kind === "link") done.linked++; else done.excluded++;
      }
    })();
    return done;
  }

  const job = once(async () => {
    const s = costJob(db), t = today(), on = s.enabled && !!s.from, oldest = dayPlus(t, -LEDGER_START_LIMIT);
    const from = on ? s.from : dayPlus(t, -30);
    if (from > t) return "아직 반영할 날이 없습니다. 시작일부터 반영합니다.";
    const failures: string[] = [], news: string[] = [];
    for (const source of s.sources) {
      // 늦게 올라오는 내역까지 잡도록 최근 30일을 다시 읽는다. 오래 멈췄다면 멈춘 날부터 읽는다.
      const until = readState(db, "until:" + source), recent = dayPlus(t, -30);
      let start = !until || (on && readState(db, "from:" + source) > from) ? from : until < recent ? until : recent;
      if (start < from) start = from;
      if (start < oldest) start = oldest;
      try {
        if (source === "bank") news.push(`통장 새 내역 ${(await clients.bank().sync(start, t, 0)).added}건`);
        else {
          const { cards, lines } = await clients.cards(start, t);
          writeState(db, "cards", String(cards));
          if (!cards) throw new Error("바로빌에 등록된 카드가 없습니다.");
          const insert = db.prepare("INSERT OR IGNORE INTO card_lines(card,tail,key,at,type,approval_no,amount,currency,merchant,debit,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
          news.push(`카드 새 내역 ${db.transaction(() => lines.reduce((n, l) => n + insert.run(l.card, l.tail, l.key, l.at, l.type, l.approvalNo, l.amount, l.currency, l.merchant, l.debit ? 1 : 0, l.type === "void" ? "void" : "pending", now()).changes, 0))()}건`);
        }
        writeState(db, "until:" + source, t);
        const known = readState(db, "from:" + source); if (!known || start < known) writeState(db, "from:" + source, start);
      } catch (e) { failures.push(`${COST_SOURCES[source]}: ${(e as Error).message}`); }
    }
    const done = apply();
    const parts = [...news, ...(on ? [`지출 ${done.count}건 넣음`] : ["장부에는 넣지 않았습니다"]), ...(done.linked ? [`이미 적은 지출과 연결 ${done.linked}건`] : []), ...(done.refunds ? [`취소 ${done.refunds}건 정리`] : [])];
    const asks = judge(db, from, s.sources).filter((j) => j.ask).length;
    if (asks) parts.push(`확인할 것 ${asks}건`);
    failures.push(...done.failed.slice(0, 3));
    if (failures.length) throw new Error([...failures, ...parts].join(" · "));
    return parts.join(" · ");
  });

  // 2026-12-27 화면은 항목만 골라도 부문이 '공통'으로 바뀌었다. 그때 옮겨진 매장 원부자재만 다시 매장으로 추천한다. 소프트팩은 원래 공통이다.
  const strayed = (r: { at: string; merchant: string; actor: number; category: string; sector: string }) => r.actor !== 0 && r.category === "원부자재" && r.sector === "common" && r.at < "20261228" && !r.merchant.includes("소프트팩");
  /** 카드로 넣은 지출과 개인 지출을 가게별로 묶는다. 금액과 항목은 지금 장부에 적힌 대로 보여 준다. */
  function places(from: string): CostPlace[] {
    const rows = db.prepare(`SELECT a.id,c.id AS line,c.at,c.merchant,a.kind,a.actor,COALESCE(e.amount,p.amount) AS amount,COALESCE(e.category,'') AS category,COALESCE(e.sector,'') AS sector FROM cost_actions a JOIN card_lines c ON c.id=a.line_id
      LEFT JOIN expenses e ON a.kind='expense' AND e.id=a.target_id LEFT JOIN personal_ledger p ON a.kind='personal' AND p.id=a.target_id
      WHERE a.source='card' AND a.undone_at IS NULL AND a.kind IN ('expense','personal') AND COALESCE(e.id,p.id) IS NOT NULL AND substr(c.at,1,8)>=? ORDER BY c.at DESC,a.id DESC`).all(from.replaceAll("-", "")) as any[];
    const asks = new Set((db.prepare("SELECT merchant_key AS k FROM expense_rules WHERE ask=1").all() as { k: string }[]).map((r) => r.k)), found = new Map<string, CostPlace>(), supplies = matchSupplies(db, from, today()).found, categories = costCategories(db);
    for (const r of rows) {
      const key = merchantKey(r.merchant) || r.merchant, place: CostPlace = found.get(key) ?? { name: r.merchant, ask: asks.has(key), items: [] };
      const supply = supplies.get(r.line) ?? null, use = r.kind === "expense" ? suggestUse(supply, r, categories) : null;
      // 사람이 정한 것에는 추천하지 않는다.
      let suggest = use && r.actor === 0 && r.amount > 0 ? use : null;
      if (!suggest && r.kind === "expense" && strayed(r)) suggest = { category: r.category, sector: "store" };
      place.items.push({ id: r.id, at: r.at, amount: r.amount, kind: r.kind, category: r.category, sector: r.sector, auto: r.actor === 0, supply, suggest }); found.set(key, place);
    }
    // 일부 취소는 원래 결제를 따라간다.
    for (const p of Array.from(found.values())) for (const back of p.items) {
      const from = back.kind === "expense" && back.amount < 0 && back.supply ? p.items.find((i) => i.amount > 0 && i.kind === "expense" && i.supply?.date === back.supply!.date && i.supply.body === back.supply!.body) : undefined;
      const to = from && (from.suggest ?? { category: from.category, sector: sectorOf(from.sector) });
      if (to && (to.category !== back.category || to.sector !== back.sector)) back.suggest = to;
    }
    // 금액이 큰 곳부터. 나누는 도중에 자리가 바뀌지 않도록 확인 여부는 순서에 넣지 않는다.
    const weight = (p: CostPlace) => p.items.reduce((n, i) => n + Math.abs(i.amount), 0);
    return Array.from(found.values()).sort((a, b) => weight(b) - weight(a));
  }
  const moveInput = z.object({ ids: z.array(z.number().int().positive()).min(1, "바꿀 내역을 골라 주세요.").max(500), kind: z.enum(["expense", "personal", "keep"]), category: z.string().trim().max(100).default(""), sector: sectorSchema.optional() });
  /** 카드로 넣은 여러 건을 한꺼번에 다시 정한다. 규칙은 바꾸지 않는다. keep은 지금 분류가 맞다는 뜻이다. 항목이나 부문을 비워 보내면 그쪽은 지금 값을 그대로 둔다. */
  function move(body: unknown, actor: number) {
    const p = moveInput.parse(body), ids = Array.from(new Set(p.ids));
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 눌러 주세요.");
    if (p.kind === "expense" && (p.category ? !costCategories(db).some((c) => c.name === p.category) : !p.sector)) throw new Conflict("비용 항목을 골라 주세요.");
    const total = db.transaction(() => ids.reduce((sum, id) => {
      const a = db.prepare("SELECT * FROM cost_actions WHERE id=? AND source='card' AND kind IN ('expense','personal') AND undone_at IS NULL").get(id) as any;
      const now = a && db.prepare(`SELECT amount FROM ${a.kind === "expense" ? "expenses" : "personal_ledger"} WHERE id=?`).get(a.target_id) as { amount: number } | undefined;
      if (!now) throw new Conflict("그사이 바뀐 내역이 있습니다. 새로 고쳐 주세요.");
      if (p.kind === "keep" || (p.kind === "personal" && a.kind === "personal")) db.prepare("UPDATE cost_actions SET actor=? WHERE id=?").run(actor, id);
      else if (p.kind === "expense" && a.kind === "expense") {
        db.prepare("UPDATE expenses SET category=COALESCE(NULLIF(?,''),category),sector=COALESCE(?,sector) WHERE id=?").run(p.category, p.sector ?? null, a.target_id);
        const e = db.prepare("SELECT category,sector FROM expenses WHERE id=?").get(a.target_id) as { category: string; sector: string };
        db.prepare("UPDATE cost_actions SET category=?,sector=?,actor=? WHERE id=?").run(e.category, e.sector, actor, id);
      } else {
        if (p.kind === "expense" && !p.category) throw new Conflict("개인 지출을 옮기려면 비용 항목을 골라 주세요.");
        const line = cardLine(db.prepare("SELECT * FROM card_lines WHERE id=?").get(a.line_id));
        revert(a, actor);
        settle(line, { kind: p.kind, category: p.kind === "expense" ? p.category : "", sector: p.sector ?? "common" }, actor, Math.abs(now.amount));
      }
      return sum + now.amount;
    }, 0))();
    if (p.kind === "personal") return `카드 지출 ${ids.length}건 → 개인 지출`;
    return `카드 지출 ${ids.length}건 ${total.toLocaleString("ko-KR")}원 → ${p.kind === "keep" ? "지금 분류 그대로 확인" : [p.category, p.sector && SECTOR_LABEL[p.sector]].filter(Boolean).join(" · ")}`;
  }
  /** 화면에서 본 추천 분류대로 한꺼번에 바꾼다. 하나라도 어긋나면 모두 그대로 둔다. */
  function follow(body: unknown, actor: number) {
    const p = z.object({ items: z.array(z.object({ id: z.number().int().positive(), category: z.string().trim().min(1).max(100), sector: sectorSchema })).min(1, "바꿀 내역을 골라 주세요.").max(500) }).parse(body);
    const groups = new Map<string, { ids: number[]; category: string; sector: Sector }>();
    for (const i of p.items) { const k = i.category + "|" + i.sector, g = groups.get(k) ?? { ids: [], category: i.category, sector: i.sector }; g.ids.push(i.id); groups.set(k, g); }
    return db.transaction(() => Array.from(groups.values()).map((g) => move({ ...g, kind: "expense" }, actor)).join(" · "))();
  }
  /** 살 때마다 용도가 다른 곳은 저절로 넣지 않고 매번 묻는다. 이미 넣은 것은 그대로 둔다. */
  function askAlways(body: unknown) {
    const p = z.object({ id: z.number().int().positive(), on: z.boolean() }).parse(body);
    const a = db.prepare("SELECT c.merchant AS name,a.kind,a.category,a.sector FROM cost_actions a JOIN card_lines c ON c.id=a.line_id WHERE a.id=? AND a.source='card' AND a.undone_at IS NULL").get(p.id) as any, key = a && merchantKey(a.name);
    if (!key) throw new Conflict("그사이 바뀐 내역이 있습니다. 새로 고쳐 주세요.");
    if (!db.prepare("UPDATE expense_rules SET ask=?,updated_at=? WHERE merchant_key=?").run(p.on ? 1 : 0, now(), key).changes) rememberRule(a.name, a.category, sectorOf(a.sector), a.kind === "personal", false, p.on);
    return `${a.name} ${p.on ? "매번 묻기" : "저절로 넣기"}`;
  }

  const asks = (): CostAsk[] => { const s = costJob(db); return judge(db, s.enabled && s.from ? s.from : dayPlus(today(), -30), s.sources).filter((j) => j.ask).map((j) => j.ask!).reverse(); };
  function status(): CostAutoStatus {
    const { config, ...s } = costJob(db), t = today(), on = s.enabled && !!s.from, from = on ? s.from : dayPlus(t, -30);
    const judged = judge(db, from, s.sources), ready = judged.filter((j) => j.choice?.kind === "expense" || j.choice?.kind === "personal"), taken = takenExpenses(db);
    const actions = db.prepare(`SELECT a.*,COALESCE(b.at,c.at) AS line_at,COALESCE(b.remark,c.merchant) AS name,COALESCE(substr(b.account,-4),c.tail) AS tail FROM cost_actions a
      LEFT JOIN bank_review b ON a.source='bank' AND b.id=a.line_id LEFT JOIN card_lines c ON a.source='card' AND c.id=a.line_id
      WHERE a.undone_at IS NULL AND (a.posting_id IS NULL OR EXISTS(SELECT 1 FROM bank_live_postings p WHERE p.id=a.posting_id AND p.cancelled_at IS NULL)) AND COALESCE(b.state,c.state)<>CASE a.source WHEN 'bank' THEN CASE a.kind WHEN 'expense' THEN '' ELSE 'pending' END ELSE 'pending' END ORDER BY a.at DESC,line_at DESC,a.id DESC LIMIT 100`).all() as any[];
    const written = new Map<string, { date: string; count: number; amount: number }>();
    for (const e of db.prepare("SELECT id,expense_date AS date,amount FROM expenses WHERE expense_date>=? ORDER BY expense_date").all(dayPlus(t, -LEDGER_START_LIMIT)) as { id: number; date: string; amount: number }[]) {
      if (taken.has(e.id)) continue;
      const d = written.get(e.date) ?? { date: e.date, count: 0, amount: 0 }; d.count++; d.amount += e.amount; written.set(e.date, d);
    }
    let connected = false; try { connected = clients.bank().configured(); } catch { /* 연결 전 */ }
    const cards = readState(db, "cards");
    return { ...s, connected, running: job.busy(), checkError: job.error(), today: t, cards: cards ? Number(cards) : null,
      asks: judged.filter((j) => j.ask).map((j) => j.ask!).reverse(), ready: { count: ready.length, amount: ready.reduce((n, j) => n + j.line.amount, 0) },
      recent: actions.map((a): CostAction => ({ id: a.id, source: a.source, date: dayOf(a.line_at), amount: a.amount, name: a.name, tail: a.tail, kind: a.kind, category: a.category, sector: a.sector, auto: a.actor === 0, at: a.at })),
      places: on ? places(from) : [],
      written: Array.from(written.values()), categories: costCategories(db) };
  }
  function save(body: unknown) {
    const p = z.object({ enabled: z.boolean(), from: z.string(), sources: z.array(z.enum(["bank", "card"])).min(1, "통장과 카드 중 하나는 골라 주세요.") }).parse(body), before = costJob(db);
    const wrong = startError(p, before, today());
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 바꿔 주세요.");
    if (wrong) throw new Conflict(wrong);
    saveJob(db, COST_JOB, { ...p, sources: sourceList(p.sources) }, today(), now()); job.clear();
    return `비용 자동 반영 ${p.enabled ? `켜짐, ${p.from}부터 ${sourceList(p.sources).map((s) => COST_SOURCES[s]).join("·")}` : "꺼짐"}`;
  }
  const choiceInput = z.object({ kind: z.enum(["expense", "personal", "exclude", "link", "draw", "repay"]), category: z.string().trim().max(100).default(""), sector: sectorSchema.default("common"),
    amount: z.number().int().positive().max(1e12).optional(), expenseId: z.number().int().positive().optional(), remember: z.boolean().default(true), seen: z.number() });
  /** 대표가 정한 한 줄. 기억하기로 하면 같은 곳의 나머지도 바로 따라간다. */
  function decide(source: CostSource, id: number, body: unknown, actor: number) {
    const p = choiceInput.parse(body), line = pendingLines(db, "2000-01-01", [source]).find((l) => l.id === id);
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 눌러 주세요.");
    if (!line) throw new Conflict("이미 처리한 내역입니다. 새로 고쳐 주세요.");
    if (line.amount !== p.seen) throw new Conflict("그사이 내역이 바뀌었습니다. 다시 확인해 주세요.");
    const foreign = line.currency !== "KRW";
    if (foreign && !p.amount && (p.kind === "expense" || p.kind === "personal")) throw new Conflict("청구된 원화 금액을 적어 주세요.");
    if (p.kind === "expense" && !costCategories(db).some((c) => c.name === p.category)) throw new Conflict("비용 항목을 골라 주세요.");
    const own = p.kind === "draw" || p.kind === "repay";
    if (own && source !== "bank") throw new Conflict("통장에서 나간 돈만 고를 수 있습니다.");
    if (p.kind === "link") {
      const e = p.expenseId ? db.prepare("SELECT amount FROM expenses WHERE id=?").get(p.expenseId) as { amount: number } | undefined : undefined;
      if (!e || e.amount !== line.amount) throw new Conflict("연결할 지출을 찾지 못했습니다.");
    }
    // 이미 다른 줄과 짝인 지출이면 같은 돈이 통장과 카드에 함께 나온 것이다. 이쪽은 비용에서 뺀다.
    const owner = p.kind === "link" ? takenExpenses(db).get(p.expenseId!) : undefined, twin = !!owner;
    if (owner && (owner === source || mirrored(db, source).has(p.expenseId!))) throw new Conflict("그사이 다른 내역과 연결된 지출입니다. 새로 고쳐 주세요.");
    const s = costJob(db), asked = judge(db, s.enabled && s.from ? s.from : dayPlus(today(), -30), s.sources).find((j) => j.line.source === source && j.line.id === id)?.ask;
    const lasting = !!asked && asked.remember !== null && p.kind !== "link" && !own;
    let result = { count: 0 };
    db.transaction(() => {
      settle(line, twin ? { kind: "exclude", category: "", sector: "common", expenseId: p.expenseId } : { kind: p.kind, category: p.category, sector: p.sector, expenseId: p.expenseId }, actor, foreign ? p.amount ?? 0 : line.amount);
      if (lasting && merchantKey(line.name)) rememberRule(line.name, p.category, p.sector, p.kind === "personal", p.kind === "exclude", !p.remember);
      if (lasting && p.remember) result = apply();
    })();
    const word = { expense: `${p.category} 지출`, personal: "개인 지출", exclude: "비용 아님", link: "이미 적은 지출", draw: "생활비로 가져옴", repay: "대신 낸 돈 돌려받음" }[p.kind];
    const message = `${line.date} ${line.name} ${line.amount.toLocaleString("ko-KR")}${foreign ? " " + line.currency : "원"} → ${word}${result.count ? ` · 같은 곳 ${result.count}건도 반영` : ""}`;
    // 활동 기록은 매니저도 본다. 비용이 아닌 돈의 상호와 금액은 남기지 않는다.
    return { message, log: p.kind === "expense" || p.kind === "link" ? message : "비용이 아닌 내역 1건 정리" };
  }
  function undo(id: number, actor: number) {
    const a = db.prepare("SELECT * FROM cost_actions WHERE id=? AND undone_at IS NULL").get(id) as any;
    if (job.busy()) throw new Conflict("확인하는 중입니다. 끝난 뒤 눌러 주세요.");
    if (!a) throw new Conflict("이미 되돌린 내역입니다.");
    db.transaction(() => revert(a, actor))();
    return a.kind === "expense" || a.kind === "link" ? `비용 자동 반영 되돌림 #${id} ${a.category || a.kind} ${a.amount.toLocaleString("ko-KR")}원` : `비용 자동 반영 되돌림 #${id}`;
  }
  return { run: job.run, busy: job.busy, status, asks, save, decide, undo, move, follow, askAlways };
}
