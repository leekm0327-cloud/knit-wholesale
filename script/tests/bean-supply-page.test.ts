import assert from "node:assert/strict";
import type { Product } from "../../shared/schema";
import { renderSupplyPage, supplyBeans } from "../../server/bean-supply-page";

const product = (id: number, patch: Partial<Product> = {}): Product => ({
  id, name: `상품 ${id} 1kg`, category: "blend", origin: "", price: 30000, costPrice: 13777, available: 1,
  minOrderQty: 0, sortOrder: id, ecountCode: "PRIVATE-CODE", detailTemplate: "", detailImages: "", detailJson: "", ...patch,
}) as Product;
const rows = [
  product(1, { name: "코튼 블렌드 1kg", detailJson: '{"flavorNotes":"견과류"}' }),
  product(2, { price: 0 }), product(3, { available: 0 }), product(4, { hidden: 1 }), product(5, { category: "tea_200" }),
  product(6, { name: "디카페인 1kg", category: "decaf", detailJson: "broken" }), product(7, { detailJson: "null" }),
  product(8, { name: '<script>x</script> 1kg' }),
];
assert.deepEqual(supplyBeans(rows).map(b => b.name), ["코튼 블렌드", "상품 7", "<script>x</script>", "디카페인"]);
const html = renderSupplyPage(rows);
for (const s of ["13777", "PRIVATE-CODE", "<script>x", "상품 2", "상품 3", "상품 4", "상품 5"]) assert(!html.includes(s), s);
assert(html.includes("30,000원") && html.includes("견과류") && html.includes('name="phone"'));
assert(renderSupplyPage([]).includes('id="ask-form"'), "상품이 없어도 문의는 받는다");
console.log("PASS bean supply page");
