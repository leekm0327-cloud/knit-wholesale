import assert from "node:assert/strict";
import type { Order } from "../../shared/schema";
import { emptyOrderView, filterAdminOrders, kstOrderDate, orderConfirmDescription, orderViewHref, readOrderView } from "../../client/src/lib/admin-order-view";

const moment = Date.parse("2026-11-28T15:10:00Z");
const data = [
 { id:1, status:"pending", createdAt:moment, ecountDate:"2026-11-27", orderNo:"KC-TEST-1", customerSnapshot:'{"businessName":"가상 카페"}',items:'[{"name":"코튼 블렌드"}]' },
 { id:2, status:"cancelled", createdAt:moment, ecountDate:"2026-11-29", orderNo:"KC-TEST-2", customerSnapshot:'{}',items:'null' },
 { id:3, status:"pending", createdAt:moment-86400000, ecountDate:"", orderNo:"KC-TEST-3", customerSnapshot:'bad snapshot',items:'bad items' },
] as Order[];
assert.equal(kstOrderDate(moment),"2026-11-29");
const view = {...emptyOrderView, range:"received" as const, from:"2026-11-29", query:"코튼"};
const href = orderViewHref(view,1);
assert.equal(new URL(href,"https://example.invalid/").hash,"#/admin/orders/1");
assert.deepEqual(readOrderView(href.slice(0,href.indexOf("#"))),view);
assert.deepEqual(filterAdminOrders(data,view,moment).map(o=>o.id),[1]);
assert.deepEqual(filterAdminOrders(data,{...emptyOrderView,status:"pending"},moment).map(o=>o.id),[3,1]);
assert.deepEqual(filterAdminOrders(data,{...emptyOrderView,range:"custom",from:"2026-11-27",to:"2026-11-27"},moment).map(o=>o.id),[1]);
assert.equal(readOrderView("?todayTask=orders").status,"pending");
assert.equal(readOrderView("?orderRange=bogus&orderFrom=2026-02-30").from,"");
assert.match(orderConfirmDescription({ status:"done",autoPurchaseId:1 }),/자동 취소되지 않습니다/);
assert.match(orderConfirmDescription({ status:"pending",autoPurchaseId:null }),/조건이 맞으면/);
console.log("PASS: admin operational deep links, KST receipt boundary, effective accounting date, robust filters, no false automatic cancellation claim");
