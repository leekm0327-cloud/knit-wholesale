import type Database from 'better-sqlite3';
import { z } from 'zod';
import { initSupplyItems } from './supply-items';
import { cleanItemName, itemLabel, maxSupplyAmount, maxSupplyLines, maxSupplyQuantity, orderAmount, type SupplyLine } from '../shared/supply-lines';

type DB = Database.Database;

export const supplyLines = z.array(z.object({
  name: z.string().max(100).transform(cleanItemName).pipe(z.string().min(1, '품목을 입력해 주세요.')),
  spec: z.string().max(60).transform(cleanItemName).optional(),
  quantity: z.number().positive().max(maxSupplyQuantity).refine(n => Math.round(n * 1000) / 1000 === n, '수량은 소수점 셋째 자리까지 입력해 주세요.'),
  unitPrice: z.number().int().nonnegative().max(maxSupplyAmount),
  remark: z.string().trim().max(200).default(''),
})).min(1, '품목을 하나 이상 입력해 주세요.').max(maxSupplyLines)
  .refine(lines => orderAmount(lines) <= maxSupplyAmount, '발주 합계가 1억 원을 초과합니다.');

export function initSupplyLines(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS supply_record_lines (' +
    'order_id INTEGER NOT NULL REFERENCES supply_orders(id) ON DELETE CASCADE, position INTEGER NOT NULL,' +
    "name TEXT NOT NULL, spec TEXT NOT NULL DEFAULT '', quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0)," +
    'unit_price INTEGER NOT NULL CHECK(unit_price>=0), remark TEXT NOT NULL, PRIMARY KEY(order_id,position));' +
    'CREATE INDEX IF NOT EXISTS idx_supply_record_name ON supply_record_lines(name,order_id);');
  initSupplyItems(db);
}

// Legacy readers and alerts still get a concise summary, without prices or private remarks.
export function lineFields(lines: SupplyLine[]) {
  return { lines, vendor:'', amount: orderAmount(lines), body:lines.map(l=>itemLabel(l)+' × '+l.quantity).join('\n') };
}

export function replaceLines(db:DB, orderId:number, lines?:SupplyLine[]) {
  if (!lines) return;
  db.prepare('DELETE FROM supply_record_lines WHERE order_id=?').run(orderId);
  const add=db.prepare('INSERT OR IGNORE INTO supply_items(name,spec) VALUES(?,?)');
  const put=db.prepare('INSERT INTO supply_record_lines(order_id,position,name,spec,quantity_milli,unit_price,remark) VALUES(?,?,?,?,?,?,?)');
  lines.forEach((l,i)=>{
    add.run(l.name,l.spec ?? '');
    put.run(orderId,i,l.name,l.spec ?? '',Math.round(l.quantity*1000),l.unitPrice,l.remark);
  });
}

export function attachLines(db:DB, rows:unknown[]) {
  const orders=rows as {id:number;lines?:SupplyLine[]}[];
  if (!orders.length) return orders;
  const index=new Map(orders.map(row=>[row.id,row]));
  const lines=db.prepare(`SELECT l.order_id AS orderId,l.name,l.spec,l.quantity_milli / 1000.0 AS quantity,
    l.unit_price AS unitPrice,l.remark,c.name AS primaryName,c.spec AS primarySpec
    FROM supply_record_lines l LEFT JOIN supply_items i ON i.name=l.name AND i.spec=l.spec
    LEFT JOIN supply_items c ON c.id=i.merged_into
    WHERE l.order_id IN (SELECT value FROM json_each(?)) ORDER BY l.order_id,l.position`)
    .all(JSON.stringify(Array.from(index.keys()))) as (SupplyLine & {orderId:number;primaryName:string|null;primarySpec:string|null})[];
  for (const {orderId,primaryName,primarySpec,spec,...line} of lines) {
    if (spec) Object.assign(line,{spec});
    if (primaryName) line.canonical={name:primaryName,spec:primarySpec || ''};
    (index.get(orderId)!.lines ??= []).push(line);
  }
  return orders;
}
