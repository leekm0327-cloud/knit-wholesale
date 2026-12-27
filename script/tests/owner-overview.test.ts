import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-overview-"));
process.env.INITIAL_ADMIN_PASSWORD ||= "test-only-password";

const { overviewPeriods } = await import("../../shared/owner-overview");
const { parseSourceList, sourceAreas, sourceTopics, validSourceUrl } = await import("../../shared/source-map");
const { adminNavigation } = await import("../../client/src/lib/admin-navigation");

// 기간: 짧은 달·연초
assert.deepEqual(overviewPeriods("2026-12-31"), { from: "2026-12-01", to: "2026-12-31", previousFrom: "2026-11-01", previousTo: "2026-11-30", trendFrom: "2026-07-01" });
assert.deepEqual(overviewPeriods("2027-01-05"), { from: "2027-01-01", to: "2027-01-05", previousFrom: "2026-12-01", previousTo: "2026-12-05", trendFrom: "2026-08-01" });
assert.equal(overviewPeriods("2028-03-31").previousTo, "2028-02-29");

// 위계: 주제는 한 번만 나오고, 관리자 주소는 실제 메뉴에 있다
assert.equal(new Set(sourceTopics.map((t) => t.id)).size, sourceTopics.length);
assert.equal(new Set(sourceTopics.map((t) => t.title)).size, sourceTopics.length);
assert.equal(new Set(sourceAreas.map((a) => a.id)).size, sourceAreas.length);
const paths = new Set(["/admin", ...adminNavigation.map((i) => i.path)]);
for (const t of sourceTopics) for (const p of [t.origin, ...(t.also ?? [])]) {
  if (p.href?.startsWith("/")) assert(paths.has(p.href), `없는 메뉴: ${p.href}`);
  else assert(validSourceUrl(p.href ?? ""), `주소 확인: ${p.href}`);
}
for (const path of ["/admin/overview", "/admin/sources"]) assert.equal(adminNavigation.find((i) => i.path === path)?.owner, true);

// 목록 읽기
const good = "\uFEFF주제\t이름\t위치\t구분\t주소\t메모\r\n사진과 영상\t납품 폴더\t드라이브\t원본\thttps://drive.google.com/x\t2024\r\n\r\n계약과 서명\t계약서\t메일\t참고\r\n";
assert.deepEqual(parseSourceList(good).rows.map((r) => [r.topic, r.role, r.url]), [["photo", "origin", "https://drive.google.com/x"], ["contract", "reference", ""]]);
assert.deepEqual(parseSourceList(good).errors, []);
assert.equal(parseSourceList("없는 주제\t가\t\t원본\nphoto\t\t\t원본\nphoto\t가\t\t최신\nphoto\t가\t\t원본\tjavascript:alert(1)").errors.length, 4);
assert(!validSourceUrl("http://a.kr") && !validSourceUrl("https://id:pw@a.kr") && !validSourceUrl("data:text/html,x"));

// 파는 곳: 부문마다 한 번씩, 관리 화면은 실제 메뉴에 있다. 최근 주문은 결제한 것만 센다
const { channelGroups, improvementSteps, otherPlaces, sumCafe24, sumSmartstore } = await import("../../shared/sales-channels");
assert.deepEqual(channelGroups.map((g) => g.sector).sort(), ["online", "store", "wholesale"]);
const channels = channelGroups.flatMap((g) => g.channels);
assert.equal(new Set(channels.map((c) => c.id)).size, 8);
for (const href of [...channels.flatMap((c) => [c.manage.href, c.site]), ...otherPlaces.flatMap((p) => p.items.map((i) => i.href))])
  if (href) assert(href.startsWith("/") ? paths.has(href) : validSourceUrl(href), `주소 확인: ${href}`);
const shop = (id: string, amount: string | null, paid: string, cancelled: string): any => ({ id, amount, paid, cancelled, items: [], buyerName: "가상" });
assert.deepEqual(sumCafe24([shop("1", "15000", "T", "F"), shop("1", "15000", "T", "F"), shop("2", "18000", "F", "F"), shop("3", "9000", "T", "T"), shop("4", null, "T", "F")]), { count: 2, amount: 15000 });
const naver = (id: string, orderId: string, amount: number | null, status: string): any => ({ id, orderId, amount, status });
assert.deepEqual(sumSmartstore([naver("a", "1", 10000, "PAYED"), naver("b", "1", 5000, "DELIVERED"), naver("c", "2", 7000, "CANCELED"), naver("d", "3", null, "PURCHASE_DECIDED")]), { count: 2, amount: 15000 });

// 실제 저장소 함수로 계산
const { sqlite, storage } = await import("../../server/storage") as any;
await import("../../server/staff-storage");
const { initSupplyWorkflow } = await import("../../server/supply-workflow");
const { readOwnerOverview, registerOwnerOverview, importOwnerSources, listOwnerSources } = await import("../../server/owner-overview");
initSupplyWorkflow(sqlite);
const now = Date.parse("2026-12-09T15:30:00Z"); // 한국 시간 12월 10일 00:30
const empty = await readOwnerOverview(sqlite, storage, now);
assert.equal(empty.today, "2026-12-10");
assert.equal(empty.money?.current.revenue, 0);
assert(empty.inputs === null || empty.inputs.every((i) => i.date === null && i.late));

// 통장·세금계산서 표가 아직 없으면 그 칸만 비고 손익은 나온다
assert.equal(empty.tasks, null);
const express = (await import("express")).default;
const { registerBankReview } = await import("../../server/bank-review");
const scratch = express(); const pass: any = (_q: any, _s: any, n: any) => n();
registerBankReview(scratch, sqlite, pass);
const { registerWorkspaceFeatures } = await import("../../server/workspace-features");
registerWorkspaceFeatures(scratch, sqlite, { admin: pass, owner: pass, staff: pass }, storage);
const { initScheduleApproval } = await import("../../server/schedule-approval");
initScheduleApproval(sqlite);

const at = (ymd: string) => Date.parse(ymd + "T10:00:00+09:00");
sqlite.prepare("INSERT INTO customers(id,email,password,role,business_name,manager_name,phone,created_at) VALUES(50,'a@example.test','x','customer','가상 카페','담당','010',0)").run();
const order = sqlite.prepare("INSERT INTO orders(order_no,customer_id,customer_snapshot,items,supply_amount,vat,total_amount,status,ecount_date,is_store_order,created_at) VALUES(?,50,'{\"businessName\":\"가상 카페\"}','[]',?,?,?,?,?,?,?)");
order.run("A1", 100000, 10000, 110000, "done", "2026-12-02", 0, at("2026-11-30"));   // 유효 일자 우선 → 12월
order.run("A2", 40000, 4000, 44000, "pending", "", 0, at("2026-12-08"));              // 이틀째 대기
order.run("A3", 900000, 90000, 990000, "cancelled", "", 0, at("2026-12-05"));          // 취소 제외
order.run("A4", 700000, 70000, 770000, "done", "", 1, at("2026-12-05"));               // 매장 내부 제외
order.run("A5", 60000, 6000, 66000, "done", "2026-11-05", 0, at("2026-11-05"));        // 지난달 같은 기간
order.run("A6", 80000, 8000, 88000, "done", "2026-11-20", 0, at("2026-11-20"));        // 지난달이지만 10일 이후
sqlite.prepare("INSERT INTO store_sales(sale_date,amount,sector,created_at) VALUES('2026-12-03',220000,'store',0),('2026-12-11',990000,'store',0)").run();
sqlite.prepare("INSERT INTO expenses(expense_date,category,amount,sector,created_at) VALUES('2026-12-01','시험 비용',33000,'store',0)").run();
sqlite.prepare("INSERT INTO wholesale_inquiries(business_name,phone,message,status,created_at) VALUES('새 카페','010','문의',?,?)").run("new", at("2026-12-10"));

const before = sqlite.prepare("SELECT total_changes() AS n").get().n;
const o = await readOwnerOverview(sqlite, storage, now);
assert.equal(sqlite.prepare("SELECT total_changes() AS n").get().n, before, "읽기만 해야 한다");
const fs = await storage.getFinancialStatement("2026-12-01", "2026-12-10");
assert.equal(o.money!.current.revenue, 340000);
assert.equal(o.money!.current.revenue, fs.totals.revenue);
assert.equal(o.money!.current.netProfit, fs.totals.netProfit);
assert.equal(o.money!.current.revenue - o.money!.current.cost, o.money!.current.netProfit);
assert.equal(o.money!.previous.revenue, 60000);
assert.equal(o.money!.months.length, 6);
assert.equal(o.money!.months.at(-1)!.revenue, 340000);
assert.equal(o.money!.months.at(-2)!.revenue, 140000);
assert.deepEqual(o.money!.months.map((m) => m.partial), [false, false, false, false, false, true]);

const tasks = Object.fromEntries(o.tasks!.map((t) => [t.key, t]));
assert.equal(tasks.orders.count, 1); assert.equal(tasks.orders.urgent, true); assert.match(tasks.orders.reason, /2일 전/);
assert.equal(tasks.inquiries.count, 1); assert.equal(tasks.inquiries.urgent, false);
assert.equal(tasks.invoices.urgent, true, "지난달 주문이 남아 있으면 급함");
assert.match(tasks.invoices.reason, /10일까지/);
assert.match((await readOwnerOverview(sqlite, storage, now + 5 * 86400000)).tasks!.find((t) => t.key === "invoices")!.reason, /기한이 지났는지/);
assert.equal(o.tasks![0].key, "orders");
assert(o.tasks!.findIndex((t) => !t.urgent) > o.tasks!.findIndex((t) => t.key === "invoices"), "급한 일이 앞에 온다");
assert(!tasks.expenses, "이번 달 지출이 있으면 알리지 않는다");
const inputs = Object.fromEntries(o.inputs!.map((i) => [i.key, i]));
assert.deepEqual([inputs.store.date, inputs.store.days, inputs.store.late], ["2026-12-03", 7, true]); // 미래 날짜는 세지 않음
assert.deepEqual([inputs.expenses.days, inputs.bank.date], [9, null]);
assert(o.now);

// 파트: 서버가 만드는 할 일과 입력 상태는 빠짐없이 한 파트에만 나온다
const { overviewParts, partNotes } = await import("../../shared/overview-parts");
const { readFileSync } = await import("node:fs");
const source = readFileSync("server/owner-overview.ts", "utf8");
const body = (from: string, to: string) => Array.from(source.slice(source.indexOf(from), source.indexOf(to)).matchAll(/\badd\("([a-z-]+)"/g), (x) => x[1]);
const uniq = (list: string[]) => Array.from(new Set(list)).sort();
assert.deepEqual(overviewParts.flatMap((p) => p.tasks).sort(), uniq(body("async function readTasks", "function readInputs")));
assert.deepEqual(overviewParts.flatMap((p) => p.inputs).sort(), uniq(body("function readInputs", "function readNow")));
assert.deepEqual(overviewParts.flatMap((p) => p.sector ?? []).sort(), channelGroups.map((g) => g.sector).sort());
for (const p of overviewParts) assert(adminNavigation.some((i) => i.group === p.menu), `메뉴 없음: ${p.id}`);
const partOf = (id: string) => overviewParts.find((p) => p.id === id)!;
assert.equal(partNotes(partOf("wholesale"), o)[0].key, "orders");
assert.equal(partNotes(partOf("finance"), o)[0].urgent, true);
assert(partNotes(partOf("store"), o).some((n) => n.text === "매장 매출 7일 전까지 입력" && n.href === "#/admin/store-sales"));
const twice = { tasks: [{ key: "expenses", title: "이번 달 지출 입력", reason: "", count: 1, href: "", urgent: false }], inputs: [{ key: "expenses", label: "지출", date: null, days: null, late: true, href: "" }] };
assert.deepEqual(partNotes(partOf("finance"), twice).map((n) => n.key), ["expenses"], "같은 말을 두 번 하지 않는다");

// 권한: 모든 주소가 대표 확인을 거친다
const routes: [string, string, any][] = []; const owner: any = () => {};
let stepHandler: any;
const rec = (m: string) => (path: string, guard: any, handler: any) => { routes.push([m, path, guard]); if (path.includes("/steps/")) stepHandler = handler; };
registerOwnerOverview({ get: rec("get"), post: rec("post"), put: rec("put"), delete: rec("delete") } as any, sqlite, owner, storage);
assert.equal(routes.length, 7); assert(routes.every(([, , g]) => g === owner));

// 고칠 순서: 표시하고 되돌린다
assert(o.steps === null, "표를 만들기 전에는 그 칸만 빈다");
const call = (key: string, done: unknown) => new Promise<any>((ok, no) => {
  const h = routes.find(([m, p]) => m === "put" && p.includes("/steps/"))!;
  stepHandler({ params: { key }, body: { done } }, { setHeader() {}, status: (c: number) => ({ json: (b: any) => ok({ c, b }) }), json: (b: any) => ok({ c: 200, b }) }, no); assert(h);
});
assert.equal((await call("online-sales", true)).b.find((s: any) => s.key === "online-sales").doneAt > 0, true);
assert.equal((await readOwnerOverview(sqlite, storage, now)).steps!.filter((s) => s.doneAt).length, 1);
assert.equal((await call("online-sales", false)).b.filter((s: any) => s.doneAt).length, 0);
assert.equal((await call("nope", true)).c, 400); assert.equal((await call("online-sales", "예")).c, 400);
assert.equal(new Set(improvementSteps.map((s) => s.key)).size, improvementSteps.length);

// 같은 목록을 두 번 넣어도 늘어나지 않는다
const rows = parseSourceList(good).rows;
assert.deepEqual(importOwnerSources(sqlite, rows, 1), { added: 2, updated: 0 });
assert.deepEqual(importOwnerSources(sqlite, rows.map((r) => ({ ...r, note: "새 메모" })), 2), { added: 0, updated: 2 });
assert.equal(listOwnerSources(sqlite).length, 2); assert.equal(listOwnerSources(sqlite)[0].role, "origin"); assert.equal(listOwnerSources(sqlite)[1].note, "새 메모");
console.log("PASS: 기간, 자료 위계, 파는 곳, 파트, 고칠 순서, 목록 넣기, 재무제표와 같은 손익, 급한 일 순서, 입력 상태, 읽기 전용, 대표 권한");
