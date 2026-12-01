import test from "node:test";
import assert from "node:assert/strict";
import { parseExpenseTable, holdUnsettledTransactions, formatOriginalAmount } from "../../client/src/lib/card-expense-file";
const date = "2026.11.30";
test("USD decimal is metadata, the KRW billed amount goes to expenses", () => {
  const got = parseExpenseTable([
    ["승인일","가맹점","승인금액(USD)","청구금액(원)","승인번호"],
    [date,"Sample","12.50","18,237","99"],
  ], "test");
  assert.deepEqual(got.rows.map(r => [r.amount,r.amountCurrency,formatOriginalAmount(r.foreign!)]), [[18237,"KRW","USD 12.50"]]);
});
test("USD or other foreign amount only stays out of KRW totals and storage", () => {
  for (const [file, value, marker, checked] of [
    ["해외카드내역","12.50","",""],
    ["해외카드내역","12.50","USD",""],
    ["plain","12.50","","checked"],
    ["plain","EUR 12.50","",""],
  ]) {
    const got = parseExpenseTable([["이용일","이용하신 곳","이용금액","통화"],[date,"Sample",value,marker]],file,file,!!checked);
    assert.equal(got.pending[0].foreign?.value,12.5);
    assert.equal(got.rows.length,0);
  }
});
test("mixed domestic/foreign rows and repeated headers in one source", () => {
  const got = parseExpenseTable([
    ["국내이용내역"],["이용일","가맹점","이용금액","이용구분"],
    [date,"Domestic","1,900","국내"],[date,"Foreign","18.21","해외"],
    ["해외 이용 내역"],["이용일","가맹점","이용금액 (USD)","원화청구금액"],
    [date,"Mixed","4.21","6,500"],
  ], "test");
  assert.deepEqual(got.rows.map(r=>r.amount),[1900,6500]);
  assert.equal(got.pending.length,1);
});
test("existing domestic and bank formats retain their signs and exclude deposits", () => {
  const card = parseExpenseTable([["승인일","가맹점","승인금액","승인번호"],[date,"Cafe","10,000","1"],[date,"Cafe","-2,000","1"]],"국내카드");
  assert.deepEqual(card.rows.map(r=>r.amount),[10000,-2000]);
  const kb = parseExpenseTable([["거래일","적요","출금액","입금액","잔액"],[date,"out","500","0","100"],[date,"in","0","200","300"]],"은행");
  assert.deepEqual(kb.rows.map(r=>r.amount),[500]);
  const toss = parseExpenseTable([["거래일시","거래처","거래 금액","잔액"],[date,"out","-200","100"],[date,"in","300","400"]],"은행");
  assert.deepEqual(toss.rows.map(r=>r.amount),[200]);
});
test("missing settlement on a cancellation holds its paired charge", () => {
  const got = holdUnsettledTransactions(parseExpenseTable([
    ["승인일","가맹점","이용금액(USD)","청구금액(KRW)","승인번호"],
    [date,"same","12.50","18,237","99"], [date,"same","-12.50","","99"], [date,"other","3.40","4,900","100"],
  ], "test"));
  assert.deepEqual(got.rows.map(r=>r.amount),[4900]);
  assert.equal(got.pending.length,2);
});
test("an unlabelled fractional card charge is never rounded into the won ledger", () => {
  const got = parseExpenseTable([["이용일","이용처","이용금액"],[date,"Sample","12.50"]], "generic");
  assert.equal(got.rows.length,0);
  assert.equal(got.pending[0].foreign?.value,12.5);
});
