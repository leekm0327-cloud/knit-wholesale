import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { canRegisterStaffProduct, staffProductSchema } from "../shared/staff-product";

export function registerStaffProducts(app: Express, db: Database.Database, requireStaff: RequestHandler) {
  app.post("/api/staff/products", requireStaff, (req, res) => {
    // Recheck against the current staff row even if an older session still exists.
    const me = db.prepare("SELECT id, name, active, staff_role AS staffRole FROM staff WHERE id = ?")
      .get(req.session.staffId) as { id: number; name: string; active: number; staffRole: string } | undefined;
    if (!me || !canRegisterStaffProduct(me)) {
      return res.status(403).json({ message: "활성 매니저 계정만 상품을 등록할 수 있습니다." });
    }

    const parsed = staffProductSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "상품명, 분류, 판매 단가와 상세 정보를 확인해 주세요." });
    const p = parsed.data;
    const detail = JSON.stringify({ ...p.detail, template: p.detailTemplate, thumbnailImage: p.thumbnail });
    const images = JSON.stringify(p.images);
    const id = db.transaction(() => {
      if (!db.prepare("SELECT 1 FROM product_categories WHERE key = ? AND active = 1").get(p.category)) return null;
      const result = db.prepare(`INSERT INTO products
        (name, category, origin, price, min_order_qty, available, sort_order, detail_template, detail_json, detail_images)
        VALUES (?, ?, ?, ?, ?, ?, 99, ?, ?, ?)`)
        .run(p.name, p.category, p.origin, p.price, p.minOrderQty, Number(p.available), p.detailTemplate, detail, images);
      const productId = Number(result.lastInsertRowid);
      db.prepare(`INSERT INTO activity_logs
        (actor_user_id, actor_email, actor_role, action, target_type, target_id, summary, metadata, created_at)
        VALUES (?, ?, 'staff', 'product.create', 'product', ?, ?, ?, ?)`)
        .run(me.id, me.name, String(productId), `상품 '${p.name}' 생성 · 직원 화면`,
          JSON.stringify({ staffId: me.id, staffRole: me.staffRole }), Date.now());
      return productId;
    }).immediate();
    if (id === null) return res.status(400).json({ message: "현재 사용 중인 상품 분류를 선택해 주세요." });
    return res.status(201).json({ id, name: p.name });
  });
}
