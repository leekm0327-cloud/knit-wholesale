import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-wprofit-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";
process.env.SESSION_SECRET ||= "test-only-session-secret-0123456789abcdef";
const { sqlite: db, storage } = await import("../../server/storage") as any;
const { registerWholesaleProfit, readWholesaleProfit } = await import("../../server/wholesale-profit");
const { cheap, groupCells, perKg, salesChart } = await import("../../shared/wholesale-profit");
// 통장 지출의 이름을 읽는 표
const { registerBankReview } = await import("../../server/bank-review");
const express = (await import("express")).default; registerBankReview(express(), db, ((_q: any, _s: any, n: any) => n()) as any);

db.exec("DELETE FROM fixed_cost_items; DELETE FROM expenses; DELETE FROM products; DELETE FROM product_categories; INSERT INTO product_categories(key,label,is_bean) VALUES('blend','원두',1),('dripbag','드립백',0); DELETE FROM purchases; DELETE FROM orders");
const now = Date.parse("2026-12-30T03:00:00Z"), at = (d: string) => Date.parse(d + "T03:00:00Z");
const customer = (name: string, store = 0) => Number(db.prepare("INSERT INTO customers(email,password,business_name,manager_name,phone,role,is_store,created_at) VALUES(?,'x',?,'가상','0','customer',?,1)").run(name, name, store).lastInsertRowid);
const a = customer("가상카페"), b = customer("나무다방"), shop = customer("우리매장", 1);
const product = (name: string, category = "blend") => Number(db.prepare("INSERT INTO products(name,category,price) VALUES(?,?,0)").run(name, category).lastInsertRowid);
const cotton = product("가상 원두"), silk = product("비싼 원두 500g"), drip = product("가상 드립백", "dripbag");
let no = 0;
const line = (productId: number | null, name: string, qty: number, unitPrice: number) => ({ productId, name, qty, unitPrice, amount: qty * unitPrice });
const order = (c: number, date: string, items: any[], discount = 0, status = "done", ecount = "") => { const supply = items.reduce((n, i) => n + i.amount, 0) - discount;
  db.prepare("INSERT INTO orders(order_no,customer_id,customer_snapshot,items,discount_amount,supply_amount,vat,total_amount,status,ecount_date,created_at) VALUES(?,?,'{}',?,?,?,0,?,?,?,?)").run("T" + ++no, c, JSON.stringify(items), discount, supply, supply, status, ecount, at(date)); };
const buy = (c: number | null, date: string, items: any[], segment = "wholesale") => db.prepare("INSERT INTO purchases(supplier_id,purchase_no,purchase_date,items,total_amount,segment,customer_id,created_at) VALUES(1,?,?,?,?,?,?,1)").run("P" + ++no, date, JSON.stringify(items), items.reduce((n, i) => n + i.amount, 0), segment, c);
order(a, "2026-12-03", [line(cotton, "옛 이름", 10, 27000), line(drip, "가상 드립백", 6, 7000)], 5000); buy(a, "2026-12-03", [line(cotton, "옛 이름", 10, 21900)]);
order(a, "2026-12-05", [line(null, "가상 원두", -2, 27000)]);                      // 상품 번호가 없는 반품
order(b, "2026-12-07", [line(silk, "비싼 원두", 5, 40000)]); buy(b, "2026-12-07", [line(silk, "비싼 원두", 3, 4500), line(silk, "비싼 원두", 1, 0)]);
order(b, "2027-01-02", [line(cotton, "가상 원두", 1, 27000)], 0, "done", "2026-12-08"); // 관리자가 정한 날짜
order(b, "2026-12-09", [line(cotton, "가상 원두", 99, 27000)], 0, "cancelled"); order(shop, "2026-12-09", [line(cotton, "가상 원두", 50, 21900)]); buy(shop, "2026-12-09", [line(cotton, "가상 원두", 50, 21900)], "store");
order(a, "2026-11-10", [line(cotton, "가상 원두", 4, 27000)]); buy(null, "2026-11-10", [line(cotton, "가상 원두", 4, 21900)]);
const item = (name: string, type: string, vat = 1) => db.prepare("INSERT INTO fixed_cost_items(name,sort_order,active,sector,cost_type,vat_included,created_at) VALUES(?,0,1,'common',?,?,1)").run(name, type, vat);
item("급여", "sga", 0); item("원부자재", "cogs"); item("통신비", "sga"); item("이자비용", "nonop", 0); item("사업주 개인", "none");
const spend = (date: string, category: string, amount: number, sector: string) => db.prepare("INSERT INTO expenses(expense_date,category,amount,memo,sector,created_at) VALUES(?,?,?,?,?,1)").run(date, category, amount, category + " 가게", sector);
spend("2026-12-02", "원부자재", 25000, "wholesale"); spend("2026-12-03", "통신비", 33333, "common"); spend("2026-12-04", "통신비", 11111, "common"); spend("2026-12-05", "이자비용", 90001, "common"); spend("2026-12-06", "사업주 개인", 999999, "common"); spend("2026-12-06", "통신비", 777, "store"); spend("2026-11-06", "급여", 500000, "common");
const sale = (date: string, amount: number, sector: string) => db.prepare("INSERT INTO store_sales(sale_date,amount,memo,sector,created_at) VALUES(?,?,'',?,1)").run(date, amount, sector);
sale("2026-12-10", 1100000, "store"); sale("2026-12-11", 11000, "wholesale"); sale("2026-11-10", 330000, "store");

const statement = (f: string, t: string) => storage.getFinancialStatement(f, t), range = (f: string, t: string) => readWholesaleProfit(db, statement, f, t, now), end: any = { "2026-12": "2026-12-30", "2026-11": "2026-11-30", "2026-03": "2026-03-31" }, read = (m: string) => range(m + "-01", end[m]);
const before = JSON.stringify([db.prepare("SELECT * FROM expenses").all(), db.prepare("SELECT * FROM orders").all(), db.prepare("SELECT * FROM purchases").all()]);
const d = await read("2026-12"), sum = (list: any[], k = "amount") => list.reduce((n, x) => n + x[k], 0);

// 나눈 금액을 모두 더하면 재무제표와 1원까지 같다
const fs = await storage.getFinancialStatement("2026-12-01", "2026-12-30", true, true), w = fs.lines.find((l: any) => l.sector === "wholesale");
assert.deepEqual([d.from, d.to, d.revenue, d.profit], ["2026-12-01", "2026-12-30", w.revenue, w.netProfit]);
assert.equal(sum(d.lines, "revenue") + d.other, w.revenue); assert.equal(d.other, 10000);
assert.equal(sum(d.lines, "cost"), fs.breakdown.bySector.wholesale.cogs.find((x: any) => x.label.startsWith("공장 매입")).amount);
assert.equal(d.commonShare, ["cogs", "sga", "nonOperating"].flatMap((k) => fs.breakdown.bySector.wholesale[k]).filter((x: any) => x.kind === "allocation").reduce((n: number, x: any) => n + x.amount, 0));
assert.equal(sum(d.common), fs.allocatedCommon);
assert.deepEqual(d.common.map((c) => [c.category, c.amount, c.entries.length]), [["이자비용", 90001, 1], ["통신비", 30303 + 10101, 2]]); assert.deepEqual(d.direct.map((c) => [c.category, c.amount]), [["원부자재", 22727]]);

// 거래처별과 상품별. 이름이 바뀐 상품과 번호 없는 반품은 한 상품으로 묶는다
const products = groupCells(d.lines, "product"), customers = groupCells(d.lines, "customer"), of = (list: any[], name: string) => list.find((g) => g.name === name);
assert.deepEqual(customers.map((g) => g.name).sort(), ["가상카페", "나무다방"]);
assert.equal(of(customers, "가상카페").revenue, 270000 + 42000 - 5000 - 54000); assert.equal(sum(products, "revenue"), sum(customers, "revenue"));
assert.deepEqual([of(products, "가상 원두").qty, of(products, "가상 원두").bought, of(products, "가상 원두").missing], [9, 10, 1], "한 거래처의 남는 매입이 다른 거래처의 빠진 매입을 가리지 않는다");
assert.equal(of(products, "가상 드립백").missing, 6); assert.deepEqual([of(products, "비싼 원두 500g").missing, of(products, "비싼 원두 500g").unpriced], [1, 1]);
assert(cheap(of(products, "비싼 원두 500g")) && !cheap(of(products, "가상 원두")));

// 달마다 비교: 급여가 공통에 남은 달을 알린다
assert.deepEqual(d.months.map((m) => [m.month, m.storeInCommon, m.partial]), [["2026-07", false, false], ["2026-08", false, false], ["2026-09", false, false], ["2026-10", false, false], ["2026-11", true, false], ["2026-12", false, true]]);
const nov = await read("2026-11"); assert.deepEqual(nov.months, d.months); assert.equal(nov.lines.find((c) => c.cost)!.customer, "거래처를 적지 않은 매입");
assert.equal((await read("2026-03")).months.at(-1)!.month, "2026-03"); assert.equal((await read("2026-03")).commonShare, 0);
await assert.rejects(range("2026-12-01", "2026-12-31"), /아직 오지 않은/); await assert.rejects(range("2026-12-05", "2026-12-01"), /늦습니다/); await assert.rejects(range("2025-01-01", "2026-12-01"), /400일/);

// kg당 금액: 원두만 세고, 무게는 이름에서 읽고, 매입가 미정은 원가 평균에서 뺀다
assert.deepEqual([of(products, "비싼 원두 500g").kg, of(products, "비싼 원두 500g").boughtKg], [2.5, 1.5]); assert.deepEqual(perKg(of(products, "비싼 원두 500g")), { price: 80000, cost: 9000, left: 71000 });
assert.deepEqual(perKg(of(products, "가상 원두")), { price: 27000, cost: 21900, left: 5100 }); assert.deepEqual([of(products, "가상 드립백").kg, perKg(of(products, "가상 드립백")).price], [0, null]);
assert.deepEqual(perKg(of(customers, "가상카페")), { price: 27000, cost: 21900, left: 5100 }, "드립백이 섞인 거래처도 원두만으로 낸다");
assert.deepEqual(groupCells(d.lines, "product", "thin").map((g) => g.name).slice(0, 2), ["가상 원두", "비싼 원두 500g"]);

// 달 중간에서 자른 기간도 재무제표와 같다
{ const x = await range("2026-11-10", "2026-12-04"), s = (await storage.getFinancialStatement("2026-11-10", "2026-12-04")).lines.find((l: any) => l.sector === "wholesale"); assert.deepEqual([x.revenue, x.profit], [s.revenue, s.netProfit]); assert.equal(sum(x.lines, "revenue") + x.other, s.revenue); }

// 그래프: 어느 기준으로 나눠도 합계가 같고, 팔지 않은 날도 자리를 둔다
const orders = sum(d.lines, "revenue"), counts = { day: 30, week: 5, month: 1, weekday: 7, customer: 2 } as const;
for (const [basis, n] of Object.entries(counts)) { const c = salesChart(d, basis as any, "revenue"); assert.equal(c.buckets.length, n, basis); assert.equal(sum(c.buckets, "total"), orders, basis); for (const b of c.buckets) assert.equal(b.values.reduce((a, v) => a + v, 0), b.total); }
assert.deepEqual(salesChart(d, "week", "qty").buckets.map((b) => [b.label, b.total]), [["12/1~12/6", 14], ["12/7~12/13", 6], ["12/14~12/20", 0], ["12/21~12/27", 0], ["12/28~12/30", 0]]);
{ const all = salesChart(d, "customer", "revenue"), only = salesChart(d, "day", "revenue", String(b)); assert.deepEqual(only.series, all.series, "거래처를 골라도 제품 색이 그대로다"); assert.equal(sum(only.buckets, "total"), of(customers, "나무다방").revenue); }
{ const one = salesChart(d, "customer", "qty", "", String(drip)); assert.deepEqual([one.series.length, one.series[0].name, one.buckets.map((x) => [x.label, x.total])], [1, "가상 드립백", [["가상카페", 6]]]); }
assert.equal(JSON.stringify([db.prepare("SELECT * FROM expenses").all(), db.prepare("SELECT * FROM orders").all(), db.prepare("SELECT * FROM purchases").all()]), before, "읽기만 한다");

const routes: any[] = [], owner: any = () => {};
registerWholesaleProfit({ get: (...x: any[]) => routes.push(x) } as any, db, owner, statement); assert.equal(routes.length, 1); assert.equal(routes[0][1], owner);
console.log("wholesale-profit ok"); process.exit(0);
