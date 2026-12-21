import type Database from 'better-sqlite3';
import { z } from 'zod';
import { compatiblePacks } from '../shared/supply-matching';
import type { SupplyItem } from '../shared/supply-lines';

type DB = Database.Database;

export function initSupplyItems(db:DB) {
  db.transaction(()=>{
    if (!db.prepare("SELECT 1 FROM pragma_table_info('supply_record_lines') WHERE name='spec'").get())
      db.exec("ALTER TABLE supply_record_lines ADD COLUMN spec TEXT NOT NULL DEFAULT ''");
    db.exec(`
      CREATE TABLE IF NOT EXISTS supply_items (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, spec TEXT NOT NULL,
        merged_into INTEGER REFERENCES supply_items(id), UNIQUE(name,spec),
        CHECK(merged_into IS NULL OR merged_into<>id)
      );
      CREATE INDEX IF NOT EXISTS idx_supply_items_parent ON supply_items(merged_into);
      INSERT OR IGNORE INTO supply_items(name,spec) SELECT DISTINCT name,spec FROM supply_record_lines;
      CREATE TABLE IF NOT EXISTS supply_item_changes (
        id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, previous_id INTEGER, next_id INTEGER,
        admin_id INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
    `);
  })();
}

export function supplyCatalog(db:DB): SupplyItem[] {
  // Count one order per canonical item. A later backdated entry must not override a newer price.
  const items = db.prepare(`
    WITH purchases AS (
      SELECT coalesce(i.merged_into,i.id) AS item_id, l.order_id,l.unit_price,
        row_number() OVER (PARTITION BY coalesce(i.merged_into,i.id)
          ORDER BY o.order_date DESC,o.id DESC,l.position DESC) AS recency
      FROM supply_record_lines l JOIN supply_orders o ON o.id=l.order_id
      JOIN supply_items i ON i.name=l.name AND i.spec=l.spec
      LEFT JOIN supply_order_meta m ON m.order_id=o.id
      WHERE coalesce(m.status,'recorded') NOT IN ('needed','cancelled','refunded')
    )
    SELECT i.id,i.name,i.spec,count(DISTINCT p.order_id) AS orders,
      max(CASE WHEN recency=1 THEN p.unit_price END) AS lastPrice
    FROM purchases p JOIN supply_items i ON i.id=p.item_id
    GROUP BY i.id ORDER BY orders DESC,max(p.order_id) DESC,i.name,i.spec
  `).all() as SupplyItem[];
  const byId=new Map(items.map(item=>[item.id,item]));
  for (const item of items) item.aliases=[];
  const aliases=db.prepare('SELECT id,name,spec,merged_into AS parent FROM supply_items WHERE merged_into IS NOT NULL ORDER BY id')
    .all() as (SupplyItem['aliases'][number] & {parent:number})[];
  for (const {parent,...label} of aliases) byId.get(parent)?.aliases.push(label);
  return items;
}

export const itemChange = z.object({
  action:z.enum(['merge','separate']), sourceId:z.number().int().positive(), targetId:z.number().int().positive(),
}).refine(v=>v.sourceId!==v.targetId);

export function changeSupplyItem(db:DB,change:z.infer<typeof itemChange>,adminId:number) {
  return db.transaction(()=>{
    const items=supplyCatalog(db);
    const target=items.find(i=>i.id===change.targetId);
    const source=items.find(i=>i.id===change.sourceId);
    const stale='품목 목록이 변경됐어요. 다시 확인해 주세요.';
    if (!target) return stale;
    const now=Date.now();
    function move(id:number, before:number|null, after:number|null) {
      db.prepare('UPDATE supply_items SET merged_into=? WHERE id=?').run(after,id);
      db.prepare('INSERT INTO supply_item_changes(item_id,previous_id,next_id,admin_id,created_at) VALUES(?,?,?,?,?)')
        .run(id,before,after,adminId,now);
    }
    if (change.action==='separate') {
      if (!target.aliases.some(a=>a.id===change.sourceId)) return stale;
      move(change.sourceId,target.id,null);
    } else {
      if (!source) return stale;
      if (!compatiblePacks(source,target)) return '규격이 다른 품목은 통합할 수 없어요.';
      // Keep redirects one level deep, never rewrite order lines, event history or prices.
      for (const alias of source.aliases) move(alias.id,source.id,target.id);
      move(source.id,null,target.id);
    }
    return null;
  })();
}
