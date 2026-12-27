// 카드 결제와 직원 발주 기록 맞추기. 쿠팡처럼 카드 내역에 품목이 없는 곳의 용도를 알려 준다.
// 금액이 같고 날짜가 가까운 것만 짝짓는다. 보여 주기만 하고 장부와 발주 기록은 바꾸지 않는다.
import type Database from "better-sqlite3";
import type { SupplyMatch } from "../shared/auto-ledger";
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
  const cards = db.prepare("SELECT id,substr(at,1,4)||'-'||substr(at,5,2)||'-'||substr(at,7,2) AS date,amount,merchant FROM card_lines WHERE type='spend' AND currency='KRW' AND state NOT IN ('cancelled','void') AND substr(at,1,8) BETWEEN ? AND ?")
    .all(from.replaceAll("-", ""), to.replaceAll("-", "")) as { id: number; date: string; amount: number; merchant: string }[];
  const byAmount = new Map<number, SupplyOrderRow[]>();
  for (const o of orders) byAmount.set(o.amount, [...(byAmount.get(o.amount) ?? []), o]);
  const pairs = cards.flatMap((c) => (byAmount.get(c.amount) ?? []).map((o) => ({ c, o, close: closeness(o.vendor, c.merchant), gap: Math.abs(Date.parse(o.date) - Date.parse(c.date)) / DAY })))
    .filter((p) => p.close > 0 && p.gap <= DAYS).sort((a, b) => b.close - a.close || a.gap - b.gap || a.c.id - b.c.id || a.o.id - b.o.id);
  for (const { c, o } of pairs) {
    if (found.has(c.id) || used.has(o.id)) continue;
    used.add(o.id); found.set(c.id, { date: o.date, vendor: o.vendor, body: o.body.slice(0, 300), destination: o.destination });
  }
  return { found, used, orders };
}
