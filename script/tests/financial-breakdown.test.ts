import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FINANCIAL_SOURCE_KEYS, financialCalculation } from "../../shared/financial-breakdown";

test("financial statement detail reconciles with every displayed amount and preserves prior totals", async () => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "knit-financial-breakdown-"));
  const { DatabaseStorage } = await import("../../server/storage");
  const day = "2026-11-30";
  const source: any = {
    listOrders: async () => [
      { adminOrderDate:day, createdAt:Date.parse(day), status:"confirmed", supplyAmount:9000, isStoreOrder:0 },
      { adminOrderDate:day, createdAt:Date.parse(day), status:"confirmed", supplyAmount:99999, isStoreOrder:1 },
      { adminOrderDate:day, createdAt:Date.parse(day), status:"cancelled", supplyAmount:99999, isStoreOrder:0 },
    ],
    listStoreSales: async () => [{ sector:"store", amount:11_000 },{ sector:"online", amount:1_100 }],
    listPurchases: async () => [{ purchaseDate:day, segment:"store", totalAmount:1200 },{ purchaseDate:day, segment:"wholesale", totalAmount:900 }],
    listExpenses: async () => [
      {sector:"common",category:"이자비용",amount:101},
      {sector:"store",category:"재료비",amount:440},
      {sector:"store",category:"구독료",amount:1100},
      {sector:"store",category:"구독료",amount:-110},
      {sector:"common",category:"부가세 납부",amount:9999},
    ],
    listCustomers: async () => [],
    listFixedCostItems: async () => [
      {name:"이자비용",costType:"nonop",vatIncluded:0},{name:"재료비",costType:"cogs",vatIncluded:1},
      {name:"구독료",costType:"sga",vatIncluded:1},{name:"부가세 납부",costType:"none",vatIncluded:0},
    ],
    getCustomerBalances: async () => [{businessName:"A",balance:123},{businessName:"Credit",balance:-90}],
    getSupplierBalances: async () => [{name:"B",balance:56},{name:"Credit",balance:-100}],
  };
  const get = DatabaseStorage.prototype.getFinancialStatement.bind(source);
  for (const allocate of [true,false]) {
    const { breakdown:d, ...report } = await get(day,day,allocate,true);
    assert.deepEqual(report,await get(day,day,allocate));
    assert.ok(d);
    const sum = (items: {amount:number}[]) => items.reduce((n,r)=>n+r.amount,0);
    for (const key of FINANCIAL_SOURCE_KEYS) {
      assert.equal(sum(d.totals[key]),report.totals[key],key);
      for (const line of report.lines) {
        assert.equal(sum(d.bySector[line.sector]?.[key] ?? []),line[key],key+":"+line.sector);
      }
    }
    assert.deepEqual(d.totals.nonOperating,[{label:"이자비용",amount:101,count:1}]);
    assert.deepEqual(d.totals.sga,[{label:"구독료",amount:900,count:2}]);
    assert.equal(report.totals.revenue,20000);
    assert.equal(report.totals.cogs,2500);
    assert.equal(sum(d.excluded),report.excluded);
    assert.equal(sum(d.receivables),report.workingCapital.receivables);
    assert.equal(sum(d.payables),report.workingCapital.payables);
    assert.equal(d.bySector.store?.nonOperating[0]?.kind,allocate?"allocation":undefined);
    assert.equal(d.bySector.common?.nonOperating[0]?.label,allocate?undefined:"이자비용");
    for (const metric of ["grossProfit","operatingProfit","netProfit"] as const) {
      assert.equal(sum(financialCalculation(metric,report.totals)!.items),report.totals[metric]);
    }
  }
});
