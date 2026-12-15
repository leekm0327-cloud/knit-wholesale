import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import Database from "better-sqlite3";
import express from "express";
import { registerStaffProducts } from "../../server/staff-products";

test("only active staff leads can add a wholesale product, with a matching audit entry", async () => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE staff (id INTEGER PRIMARY KEY, name TEXT, staff_role TEXT, active INTEGER);
    INSERT INTO staff VALUES (1,'Lead','lead',1),(2,'Staff','staff',1),(3,'Inactive','lead',0);
    CREATE TABLE product_categories (key TEXT, active INTEGER);
    INSERT INTO product_categories VALUES ('blend',1),('archived',0);
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, category TEXT, origin TEXT, price INTEGER,
      cost_price INTEGER DEFAULT 0, min_order_qty INTEGER, available INTEGER, sort_order INTEGER,
      detail_template TEXT, detail_json TEXT, detail_images TEXT);
    CREATE TABLE activity_logs (actor_user_id INTEGER, actor_email TEXT, actor_role TEXT, action TEXT,
      target_type TEXT, target_id TEXT, summary TEXT, metadata TEXT, created_at INTEGER);
  `);
  const app = express();
  app.use(express.json());
  registerStaffProducts(app, db, (req, res, next) => {
    const staffId = Number(req.get("x-test-staff"));
    if (!staffId) return res.sendStatus(401);
    req.session = { staffId } as typeof req.session;
    next();
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert(address && typeof address === "object");
    const draft = { name: " Sample ", price: 100, category: "blend" };
    const post = (id: number, patch = {}) => fetch(`http://127.0.0.1:${address.port}/api/staff/products`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-test-staff": String(id) },
      body: JSON.stringify({ ...draft, ...patch }),
    });
    assert.equal((await post(0)).status, 401);
    for (const id of [2,3,99]) assert.equal((await post(id, { staffRole: "lead" })).status, 403);
    for (const invalid of [
      { name: "  " }, { price: -10 }, { price: 0 }, { minOrderQty: -1 }, { category: "archived" },
      { category: "unknown" }, { id: 1 }, { hidden: 1 }, { costPrice: 30 }, { sortOrder: 0 },
      { detail: { costPrice: "30" } }, { images: ["not-an-image"] }, { thumbnail: "https://example.org" },
    ]) assert.equal((await post(1, invalid)).status, 400);
    const img = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
    const created = await post(1, {
      detailTemplate: "blend", detail: { tagline: "Test" }, images: [img], thumbnail: img,
      available: false, minOrderQty: 2,
    });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { id: 1, name: "Sample" });
    const row = db.prepare("SELECT * FROM products").get() as any;
    assert.deepEqual([row.price, row.min_order_qty, row.available, row.cost_price], [100,2,0,0]);
    assert.deepEqual(JSON.parse(row.detail_json), { template: "blend", tagline: "Test", thumbnailImage: img });
    assert.deepEqual(JSON.parse(row.detail_images), [img]);
    const log = db.prepare("SELECT * FROM activity_logs").get() as any;
    assert.deepEqual([log.actor_user_id, log.actor_role, log.action, log.target_id], [1,"staff","product.create","1"]);
    db.exec("UPDATE staff SET staff_role='staff' WHERE id=1");
    assert.equal((await post(1)).status, 403);
    assert.equal(db.prepare("SELECT count(*) FROM products").pluck().get(), 1);
    assert.equal(db.prepare("SELECT count(*) FROM activity_logs").pluck().get(), 1);
  } finally {
    server.close();
    db.close();
  }
});
