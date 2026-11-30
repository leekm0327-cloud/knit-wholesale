import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type Database from 'better-sqlite3';
import { todayInvoiceExclusionClause } from '../../server/today-tasks';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE sample_rows (id INTEGER PRIMARY KEY); INSERT INTO sample_rows VALUES (1), (2)');

function visibleRows() {
  const clause = todayInvoiceExclusionClause(db as unknown as Database.Database);
  const from = `FROM sample_rows o WHERE 1=1 ${clause}`;
  const count = db.prepare(`SELECT COUNT(*) AS count ${from}`).get()!.count;
  const ids = db.prepare(`SELECT o.id ${from} ORDER BY o.id`).all().map(row => row.id);
  return { count, ids };
}

const both = { count: 2, ids: [1, 2] };
assert.deepEqual(visibleRows(), both); // Before the exclusions table is created.
db.exec(`CREATE TABLE tax_invoice_order_exclusions (
  environment TEXT, order_id INTEGER, active INTEGER, PRIMARY KEY (environment, order_id)
)`);
db.exec("INSERT INTO tax_invoice_order_exclusions VALUES ('test', 1, 1)");
assert.deepEqual(visibleRows(), both);
db.exec("INSERT INTO tax_invoice_order_exclusions VALUES ('production', 1, 1)");
assert.deepEqual(visibleRows(), { count: 1, ids: [2] });
db.exec("UPDATE tax_invoice_order_exclusions SET active=0 WHERE environment='production' AND order_id=1");
assert.deepEqual(visibleRows(), both);
db.close();
