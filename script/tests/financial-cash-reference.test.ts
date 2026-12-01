import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {readFinancialCashReference, financialCashReferenceRange} from "../../server/financial-cash-reference";

test("cash reference reads November personal, classified real bank loans and existing business entries separately", ()=>{
 const db=new Database(":memory:");
 try{
  db.exec(`
  CREATE TABLE personal_categories(id INTEGER,name TEXT);
  CREATE TABLE personal_ledger(id INTEGER,date TEXT,type TEXT,category_id INTEGER,memo TEXT,amount INTEGER);
  CREATE TABLE bank_review(id INTEGER,at TEXT,environment TEXT,remark TEXT,memo TEXT,withdraw INTEGER,state TEXT,currency TEXT);
  CREATE TABLE fixed_cost_items(id INTEGER,name TEXT,cost_type TEXT,sort_order INTEGER);
  CREATE TABLE expenses(id INTEGER,expense_date TEXT,category TEXT,memo TEXT,amount INTEGER);
  INSERT INTO personal_categories VALUES (1,'생활비');
  INSERT INTO personal_ledger VALUES (1,'2026-11-01','expense',1,'개인 소비',2000),
    (2,'2026-11-05','income',1,'수입',9999),(3,'2026-10-19','expense',1,'이전 달',500);
  INSERT INTO bank_review VALUES (1,'20261130235959','production','대출 상환','',704107,'loan','KRW'),
    (2,'20261103000001','test','테스트','',99999,'loan','KRW'),
    (3,'20261101000000','production','대출 관련','',52,'loan','KRW'),
    (4,'20261019103100','production','이전 달','',704107,'loan','KRW'),
    (5,'20261125000000','production','이체','',99999,'transfer','KRW'),
    (6,'20261125000001','production','대출 입금','',0,'loan','KRW');
  INSERT INTO fixed_cost_items VALUES (1,'이자비용','nonop',1),(2,'대출 상환','none',2),(3,'이자비용','sga',0);
  INSERT INTO expenses VALUES (1,'2026-11-30','이자비용','기존 이자',101),
    (2,'2026-11-30','대출 상환','통장과 같은 거래',704107),
    (3,'2026-11-30','급여','이자 메모만',999999);
  `);
  const d=readFinancialCashReference(db,"2026-11-01","2026-11-30");
  assert.deepEqual(d.personal.map(x=>[x.id,x.label,x.amount]),[[1,"생활비",2000]]);
  assert.deepEqual(d.bankLoans.map(x=>[x.id,x.amount,x.treatment]),[[1,704107,"원금·이자 미구분"],[3,52,"원금·이자 미구분"]]);
  assert.deepEqual(d.businessLoans.map(x=>[x.id,x.amount,x.treatment]),[[2,704107,"none"],[1,101,"nonop"]]);
  assert.equal(db.prepare("select count(*) as count from expenses").get()!.count,3);
 }finally{ db.close(); }
});
test("date range validation rejects impossible or reverse dates",()=>{
 assert.equal(financialCashReferenceRange("2026-11-31","2026-12-01"),null);
 assert.equal(financialCashReferenceRange("2026-11-30","2026-11-01"),null);
 assert.deepEqual(financialCashReferenceRange("2026-11-01","2026-11-30"),{from:"2026-11-01",to:"2026-11-30"});
});
