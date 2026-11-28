import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerOrderState, CustomerShipping, customerOrderState } from "../../client/src/components/CustomerShipping";
import { lastRealOrder, reorderItems, summarizeItems } from "../../client/src/lib/reorder";
import type { CustomerShipping as Shipping } from "../../shared/shipping";
import type { Order, Product } from "../../shared/schema";

const snapshot = {
  items: JSON.stringify([
    { productId: 1, name: "테스트 원두 1kg", unitPrice: 10000, qty: 2 },
    { productId: 2, name: "판매 종료 상품", unitPrice: 5000, qty: 1 },
    { productId: null, name: "단발성 품목", unitPrice: 5000, qty: 1 },
  ]),
};
const current = [{ id: 1, name: "테스트 원두 1kg", category: "blend", price: 12000, effectivePrice: 11000 }, { id: 2, name: "판매 종료 상품", available: 0 }] as unknown as Product[];
const added: unknown[] = [];
assert.deepEqual(reorderItems(snapshot, current, (cartItem, qty) => added.push({ ...cartItem, qty })), {
  added: 1, skipped: ["판매 종료 상품 · 품절 또는 판매 종료", "단발성 품목 · 재주문 대상 아님"],
  changed: [{ name: "테스트 원두 1kg", before: 10000, after: 11000 }],
});
assert.deepEqual(added, [{ productId: 1, name: "테스트 원두 1kg", qty: 2, category: "blend", unitPrice: 11000 }]);
assert.equal(reorderItems({ items: "null" }, current, () => assert.fail("must not mutate")), null);
assert.match(summarizeItems(snapshot), /테스트 원두 2kg/);
const last = lastRealOrder([
  { id: 1, createdAt: 1, totalAmount: 10, status: "done", isSample: 0 },
  { id: 2, createdAt: 2, totalAmount: 10, status: "cancelled", isSample: 0 },
  { id: 3, createdAt: 3, totalAmount: 10, status: "done", isSample: 1 },
] as Order[]);
assert.equal(last?.id, 1);

const registered: Shipping = { state: "registered", carrier: "CJ", tracking: "123456789012" };
const partial: Shipping = { state: "partial_dispatch", consignments: [{ id: 1, method: "parcel", carrier: "CJ", tracking: "123456789012", trackings: ["123456789012", "000111222333"], completion: "partial", createdAt: 1 }] };
assert.equal(customerOrderState("done").label, "출고 준비 중");
assert.equal(customerOrderState("done", registered).label, "송장 등록");
assert.equal(customerOrderState("done", partial).label, "부분 출고");
assert.equal(customerOrderState("cancelled", partial).label, "취소됨");
const statusHtml = renderToStaticMarkup(React.createElement(CustomerOrderState, { status: "done", shipping: registered }));
assert.doesNotMatch(statusHtml, /처리완료|발송 확인/);
const shipHtml = renderToStaticMarkup(React.createElement(CustomerShipping, { shipping: registered }));
assert.match(shipHtml, /집하 미확인/);
const partialHtml = renderToStaticMarkup(React.createElement(CustomerShipping, { shipping: partial }));
assert.match(partialHtml, /일부만 출고로 등록/);
assert.match(partialHtml, /gnbInvcNo=123456789012/);
assert.match(partialHtml, /gnbInvcNo=000111222333/);
assert.doesNotMatch(partialHtml, /kg 남음|배송 완료/);
console.log("PASS: current pricing, exclusions, reorder summary, customer shipment truth and box-specific tracking.");
