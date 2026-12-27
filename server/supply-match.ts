// 카드 결제와 직원 발주 기록 맞추기. 쿠팡처럼 카드 내역에 품목이 없는 곳의 용도를 알려 준다.
// 금액이 같고 날짜가 가까운 것만 짝짓는다. 두세 발주를 한 번에 결제한 것과 일부 취소된 결제도 합이 맞으면 짝짓는다. 보여 주기만 하고 장부와 발주 기록은 바꾸지 않는다.
import type Database from "better-sqlite3";
import type { SupplyMatch } from "../shared/auto-ledger";
import type { Sector } from "../shared/schema";
import { hasTable } from "./auto-job";

const DAYS = 5, DAY = 86400000;
const plain = (s: string) => s.replace(/주식회사|\(주\)|㈜|[\s()_\-·]/g, "").toLowerCase();
/** 결제 대행 이름으로 찍힌 카드 내역은 실제 구입처가 다를 수 있다. */
const AGENT = /네이버|카카오페이|토스페이|페이코|kcp|이니시스/i;

/** 2: 구입처까지 같음, 1: 구입처를 알 수 없음, 0: 다른 곳 */
function closeness(vendor: string, merchant: string) {
  const v = plain(vendor), m = plain(merchant);
  if (!v) return 1;
  if (m.includes(v) || v.includes(m)) return 2;
  return AGENT.test(m) && !v.includes("쿠팡") ? 1 : 0;
}

type CardRow = { id: number; card: string; at: string; approval: string; type: string; date: string; amount: number; merchant: string };
export type SupplyOrderRow = SupplyMatch & { id: number; amount: number; status: string };
/** 실제로 산 발주만. 필요 요청, 취소, 환불은 뺀다. 직원 이름은 읽지 않는다. */
export function boughtSupplies(db: Database.Database, from: string, to: string): SupplyOrderRow[] {
  if (!hasTable(db, "supply_orders") || !hasTable(db, "supply_order_meta")) return [];
  return db.prepare(`SELECT o.id,o.order_date AS date,o.vendor,o.body,o.amount,COALESCE(m.destination,'') AS destination,COALESCE(m.status,'recorded') AS status FROM supply_orders o
    LEFT JOIN supply_order_meta m ON m.order_id=o.id WHERE o.amount>0 AND o.order_date BETWEEN ? AND ? AND COALESCE(m.status,'recorded') NOT IN ('needed','cancelled','refunded') ORDER BY o.order_date,o.id`).all(from, to) as SupplyOrderRow[];
}

/** 카드 줄 번호마다 맞는 발주 하나. 발주 하나는 결제 하나에만 붙는다. */
export function matchSupplies(db: Database.Database, from: string, to: string) {
  const near = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
  const orders = boughtSupplies(db, near(from, -DAYS), near(to, DAYS)), found = new Map<number, SupplyMatch>(), used = new Set<number>();
  if (!orders.length) return { found, used, orders };
  const rows = db.prepare("SELECT id,card,at,approval_no AS approval,type,substr(at,1,4)||'-'||substr(at,5,2)||'-'||substr(at,7,2) AS date,amount,merchant FROM card_lines WHERE type IN ('spend','refund') AND currency='KRW' AND state NOT IN ('cancelled','void') AND substr(at,1,8) BETWEEN ? AND ?")
    .all(from.replaceAll("-", ""), to.replaceAll("-", "")) as CardRow[];
  const cards = rows.filter((c) => c.type === "spend"), refunds = rows.filter((c) => c.type === "refund");
  const show = (o: SupplyOrderRow): SupplyMatch => ({ date: o.date, vendor: o.vendor, body: o.body.slice(0, 300), destination: o.destination });
  const byAmount = new Map<number, SupplyOrderRow[]>();
  for (const o of orders) byAmount.set(o.amount, [...(byAmount.get(o.amount) ?? []), o]);
  const pairs = cards.flatMap((c) => (byAmount.get(c.amount) ?? []).map((o) => ({ c, o, close: closeness(o.vendor, c.merchant), gap: Math.abs(Date.parse(o.date) - Date.parse(c.date)) / DAY })))
    .filter((p) => p.close > 0 && p.gap <= DAYS).sort((a, b) => b.close - a.close || a.gap - b.gap || a.c.id - b.c.id || a.o.id - b.o.id);
  for (const { c, o } of pairs) {
    if (found.has(c.id) || used.has(o.id)) continue;
    used.add(o.id); found.set(c.id, show(o));
  }
  for (const c of cards) {
    if (found.has(c.id)) continue;
    const open = orders.filter((o) => !used.has(o.id) && closeness(o.vendor, c.merchant) > 0 && Math.abs(Date.parse(o.date) - Date.parse(c.date)) <= 2 * DAY);
    // 일부 취소: 결제에서 취소를 뺀 금액이 발주와 같다. 취소한 줄도 같은 품목으로 본다.
    const back = refunds.filter((r) => r.card === c.card && r.merchant === c.merchant && !found.has(r.id) && ((!!r.approval && r.approval === c.approval) || r.at === c.at)), left = c.amount - back.reduce((n, r) => n + r.amount, 0);
    const net = back.length ? open.filter((o) => o.amount === left) : [];
    if (net.length === 1) { used.add(net[0].id); for (const x of [c, ...back]) found.set(x.id, show(net[0])); continue; }
    // 두세 발주를 한 번에 결제. 딱 한 가지로만 맞을 때 믿는다.
    const sums: SupplyOrderRow[][] = [];
    for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
      const two = open[i].amount + open[j].amount;
      if (two === c.amount) sums.push([open[i], open[j]]);
      for (let k = j + 1; k < open.length; k++) if (two + open[k].amount === c.amount) sums.push([open[i], open[j], open[k]]);
    }
    if (sums.length !== 1) continue;
    sums[0].forEach((o) => used.add(o.id));
    found.set(c.id, show({ ...sums[0][0], body: sums[0].map((o) => o.body).join("\n"), destination: Array.from(new Set(sums[0].map((o) => o.destination).filter(Boolean))).join(", ") }));
  }
  return { found, used, orders };
}

const GOODS = /원부자재|식자재|소모품|포장/;
const USED_UP = /장갑|봉투|봉지\s*\d*ea|냅킨|필터|종이컵|로고컵|머핀컵|홀더|빨대|리드|캐리어|쇼핑백|세제|크린콜|키친타[올월]|휴지|티슈|용지|가스|호일|위생랩|짤주머니|핸드워시|비누|수세미|행주|트레이|건전지|스티커|라벨|테이프|랑데뷰/;
const FOOD = /크림|우유|밀크|오트사이드|버터|치즈|설탕|바질|(^|\s)딜(\s|$)|레몬|옥수수|난백|난황|계란|달걀|타르트|프로슈토|베이컨|다짐육|시럽|소스|퓨레|파우더|티백|탄산수|생수|평창수|삼다수|가루|박력분|강력분|소금|초콜릿|초콜렛|커버춰|피칸|아몬드|호두|시나몬|바닐라|크런치|조림|농축액|쌀베이스|과일|딸기/;
/**
 * 발주 품목으로 본 추천 분류. 품목을 알 수 없으면 추천하지 않는다.
 * '팝업'이라고 적힌 것은 팝업, 나머지는 매장에서 쓴 것으로 본다. 이미 매장·공통의 물품 항목에 있으면 그대로 두라고 한다.
 */
export function suggestUse(supply: SupplyMatch | null | undefined, now: { category: string; sector: string }, categories: { name: string }[]): { category: string; sector: Sector } | null {
  if (!supply) return null;
  if (/팝업/.test(supply.body)) return GOODS.test(now.category) ? { category: now.category, sector: "popup" } : null;
  const lines = supply.body.split("\n").filter((x) => x.trim()), used = lines.filter((x) => USED_UP.test(x)).length, food = lines.filter((x) => !USED_UP.test(x) && FOOD.test(x)).length;
  if (!used && !food) return null;
  if (GOODS.test(now.category) && (now.sector === "store" || now.sector === "common")) return { category: now.category, sector: now.sector };
  // 배송지가 아뜰리에면 어디서 쓴 것인지 품목만으로 알 수 없다.
  if (/아뜰리에|아틀리에/.test(supply.destination)) return null;
  const pick = (re: RegExp) => categories.find((c) => re.test(c.name))?.name, name = used > food ? pick(/소모품/) : pick(/식자재/) ?? pick(/원부자재/);
  return name ? { category: name, sector: "store" } : null;
}
