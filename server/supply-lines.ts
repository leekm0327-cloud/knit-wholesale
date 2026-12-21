import type Database from 'better-sqlite3';
import { z } from 'zod';
import { cleanItemName, maxSupplyAmount, maxSupplyLines, maxSupplyQuantity, orderAmount, type SupplyLine } from '../shared/supply-lines';

type DB = Database.Database;

export const supplyLines = z.array(z.object({
  name: z.string().max(100).transform(cleanItemName).pipe(z.string().min(1, '품목을 입력해 주세요.')),
  quantity: z.number().positive().max(maxSupplyQuantity).refine(n => Math.round(n * 1000) / 1000 === n, '수량은 소수점 셋째 자리까지 입력해 주세요.'),
  unitPrice: z.number().int().nonnegative().max(maxSupplyAmount),
  remark: z.string().trim().max(200).default(''),
})).min(1, '품목을 하나 이상 입력해 주세요.').max(maxSupplyLines)
  .refine(lines => orderAmount(lines) <= maxSupplyAmount, '발주 합계가 1억 원을 초과합니다.');

export function initSupplyLines(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS supply_record_lines (' +
    'order_id INTEGER NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE, position INTEGER NOT NULL,' +
    'name TEXT NOT NULL, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),' +
    'unit_price INTEGER NOT NULL CHECK(unit_price>=0), remark TEXT NOT NULL, PRIMARY KEY(order_id,position));' +
    'CREATE INDEX IF NOT EXISTS idx_supply_record_name ON supply_record_lines(name,order_id);');
}

// Legacy readers and alerts still get a concise summary, without prices or private remarks.
export function lineFields(lines: SupplyLine[]) {
  return { lines, vendor:'', amount: orderAmount(lines), body:lines.map(l=>l.name+' × '+l.quantity).join('\n') };
}

export function replaceLines(db:DB, orderId:number, lines?:SupplyLine[]) {
  if (!lines) return;
  db.prepare('DELETE FROM supply_record_lines WHERE order_id=?').run(orderId);
  const put=db.prepare('INSERT INTO supply_record_lines(order_id,position,name,quantity_milli,unit_price,remark) VALUES(?,?,?,?,?,?)');
  lines.forEach((l,i)=>put.run(orderId,i,l.name,Math.round(l.quantity*1000),l.unitPrice,l.remark));
}

export function attachLines(db:DB, rows:unknown[]) {
  const orders=rows as {id:number;lines?:SupplyLine[]}[];
  if (!orders.length) return orders;
  const index=new Map(orders.map(row=>[row.id,row]));
  const lines=db.prepare('SELECT order_id AS orderId,name,quantity_milli / 1000.0 AS quantity,unit_price AS unitPrice,remark ' +
    'FROM supply_record_lines WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY order_id,position')
    .all(JSON.stringify(Array.from(index.keys()))) as (SupplyLine & {orderId:number})[];
  for (const {orderId,...line} of lines) (index.get(orderId)!.lines ??= []).push(line);
  return orders;
}
