// 도매 손익 자세히 보기. 여기서는 읽기만 하고, 비용 구분은 cost-sides가 바꾼다. 매출과 이익은 재무제표 결과를 쓰고, 여기서는 그 안을 거래처, 상품, 비용 항목으로 나눈다.
import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { effectiveOrderYmd, kstYmdFromTs } from "../shared/orderDate";
import type { FinancialStatement } from "../shared/schema";
import type { ProfitCost, ProfitLine, ProfitMonth, WholesaleProfit } from "../shared/wholesale-profit";
import { Conflict, safeRoute, ymd } from "./auto-job";
import { costAutoSummary } from "./cost-auto";
import { STORE_COSTS, monthPeriod, readSpent } from "./cost-sides";

type DB = Database.Database;
type Statement = (from: string, to: string) => Promise<FinancialStatement>;
type Line = { productId?: number | null; name?: string; category?: string; qty?: number; unitPrice?: number; amount?: number };
const parse = (text: string): Line[] => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } };
const MAX_DAYS = 400;
const step = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);

/** 이름에 적힌 무게(kg). '1kg (샘플 500g)'처럼 둘이면 뒤엣것이 실제 무게다. */
const weightIn = (name: string) => { const all = Array.from(name.matchAll(/(\d+(?:\.\d+)?)\s*(kg|g)(?![a-z])/gi)).pop(); return all ? Number(all[1]) / (all[2].toLowerCase() === "kg" ? 1 : 1000) : 0; };

function readLines(db: DB, from: string, to: string): ProfitLine[] {
  const products = db.prepare("SELECT id,name,category FROM products").all() as { id: number; name: string; category: string }[];
  const beans = new Set((db.prepare("SELECT key FROM product_categories WHERE is_bean=1").all() as { key: string }[]).map((c) => c.key));
  const byId = new Map(products.map((p) => [p.id, p])), idOf = new Map(products.map((p) => [p.name, p.id]));
  const cells = new Map<string, ProfitLine>();
  const cell = (date: string, customerId: number, customer: string, line: Line) => {
    // 상품 번호 없이 이름만 적은 반품 줄도 같은 상품으로 묶는다.
    const name = String(line.name ?? "") || "이름 없음", id = line.productId ?? idOf.get(name), productKey = id ? String(id) : name, key = [date, customerId, productKey].join("|"), product = id ? byId.get(id) : undefined;
    let c = cells.get(key);
    if (!c) cells.set(key, c = { date, customerId, customer, productKey, product: product?.name ?? name, qty: 0, revenue: 0, bought: 0, cost: 0, unpriced: 0, kg: 0, boughtKg: 0 });
    // 원두인데 무게를 적지 않았으면 최소 주문처럼 한 개를 1kg으로 센다.
    return { c, unit: beans.has(product?.category ?? line.category ?? "") ? weightIn(name) || weightIn(product?.name ?? "") || 1 : 0 };
  };
  const orders = db.prepare(`SELECT o.customer_id AS customerId,o.items,o.supply_amount AS supply,o.created_at AS createdAt,o.ecount_date AS ecountDate,
      COALESCE(c.business_name,json_extract(o.customer_snapshot,'$.businessName'),'삭제된 거래처') AS customer
    FROM orders o LEFT JOIN customers c ON c.id=o.customer_id
    WHERE o.status<>'cancelled' AND (CASE WHEN o.is_store_order>=0 THEN o.is_store_order ELSE COALESCE(c.is_store,0) END)=0`).all() as any[];
  for (const o of orders) {
    const date = effectiveOrderYmd(o); if (date < from || date > to) continue;
    let rest = o.supply;
    for (const i of parse(o.items)) { const { c, unit } = cell(date, o.customerId, o.customer, i), amount = Number(i.amount) || 0, qty = Number(i.qty) || 0; c.qty += qty; c.kg += qty * unit; c.revenue += amount; rest -= amount; }
    if (rest) cell(date, o.customerId, o.customer, { name: "할인·조정" }).c.revenue += rest;
  }
  const purchases = db.prepare(`SELECT p.purchase_date AS date,p.customer_id AS customerId,p.items,p.total_amount AS total,COALESCE(c.business_name,NULLIF(p.customer_name,''),'거래처를 적지 않은 매입') AS customer
    FROM purchases p LEFT JOIN customers c ON c.id=p.customer_id WHERE p.segment<>'store' AND p.purchase_date BETWEEN ? AND ?`).all(from, to) as any[];
  for (const p of purchases) {
    const customerId = p.customerId ?? 0; let rest = p.total;
    for (const i of parse(p.items)) {
      const { c, unit } = cell(p.date, customerId, p.customer, i), qty = Number(i.qty) || 0, amount = Number(i.amount) || 0;
      c.bought += qty; c.cost += amount; rest -= amount; if (Number(i.unitPrice) > 0) c.boughtKg += qty * unit; else c.unpriced += qty;
    }
    if (rest) cell(p.date, customerId, p.customer, { name: "할인·조정" }).c.cost += rest;
  }
  return Array.from(cells.values());
}

function readCosts(db: DB, sector: "wholesale" | "common", from: string, to: string): ProfitCost[] {
  const items = new Map((db.prepare("SELECT name,cost_type AS type,vat_included AS vat FROM fixed_cost_items").all() as { name: string; type: string; vat: number }[]).map((i) => [i.name, i]));
  const found = new Map<string, ProfitCost>();
  for (const e of readSpent(db, "e.sector=? AND e.expense_date BETWEEN ? AND ?", sector, from, to)) {
    const item = items.get(e.category); if (item?.type === "none") continue;
    const amount = item?.vat === 0 ? e.amount : Math.round(e.amount / 1.1), category = e.category || "미분류";
    const c = found.get(category) ?? { category, amount: 0, store: STORE_COSTS.has(category), entries: [] };
    c.amount += amount; c.entries.push({ id: e.id, date: e.date, name: e.name, amount }); found.set(category, c);
  }
  return Array.from(found.values()).sort((a, b) => b.amount - a.amount);
}

export async function readWholesaleProfit(db: DB, statement: Statement, from: string, to: string, now: number): Promise<WholesaleProfit> {
  const today = kstYmdFromTs(now), thisMonth = today.slice(0, 7), days = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (days < 0) throw new Conflict("시작일이 종료일보다 늦습니다.");
  if (to > today) throw new Conflict("아직 오지 않은 날짜입니다.");
  if (days > MAX_DAYS) throw new Conflict(`기간은 ${MAX_DAYS}일 안에서 골라 주세요.`);
  const month = to.slice(0, 7), last = month > step(thisMonth, -6) ? thisMonth : month, months: ProfitMonth[] = [];
  const wholesale = async (f: string, t: string) => (await statement(f, t)).lines.find((l) => l.sector === "wholesale");
  for (let n = -5; n <= 0; n++) {
    const m = step(last, n), p = monthPeriod(m, now), line = await wholesale(p.from, p.to);
    const beans = (db.prepare("SELECT COALESCE(SUM(total_amount),0) AS n FROM purchases WHERE segment<>'store' AND purchase_date BETWEEN ? AND ?").get(p.from, p.to) as { n: number }).n;
    months.push({ month: m, revenue: line?.revenue ?? 0, beans, profit: line?.netProfit ?? 0, partial: m === thisMonth, storeInCommon: readCosts(db, "common", p.from, p.to).some((c) => c.store) });
  }
  const whole = await wholesale(from, to), revenue = whole?.revenue ?? 0, profit = whole?.netProfit ?? 0;
  const lines = readLines(db, from, to), sum = (key: "revenue" | "cost") => lines.reduce((n, c) => n + c[key], 0), beans = sum("cost");
  const direct = readCosts(db, "wholesale", from, to), asked = costAutoSummary(db);
  return { from, to, today, revenue, other: revenue - sum("revenue"), beans, lines, direct, common: readCosts(db, "common", from, to),
    commonShare: revenue - beans - direct.reduce((n, c) => n + c.amount, 0) - profit, profit, months,
    asks: asked?.oldest && asked.oldest <= to ? asked.asks : 0 };
}

export function registerWholesaleProfit(app: Express, db: DB, owner: RequestHandler, statement: Statement, now = () => Date.now()) {
  app.get("/api/admin/wholesale-profit", owner, safeRoute(async (req, res) => {
    const today = kstYmdFromTs(now());
    res.json(await readWholesaleProfit(db, statement, ymd.parse(req.query.from ?? today.slice(0, 8) + "01"), ymd.parse(req.query.to ?? today), now()));
  }));
}
