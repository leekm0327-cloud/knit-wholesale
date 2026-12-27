// 도매 읽기. 비용 읽기 열쇠로 주문, 미수금, 원두 매입을 읽기만 한다. 바꾸는 길은 두지 않는다.
//
// 거래처는 상호만 보낸다. 담당자, 연락처, 주소, 사업자번호, 이메일, 요청사항과 메모는 보내지 않는다.
// 매장 내부 계정의 주문은 도매 매출이 아니므로 store로 표시한다. 재무제표와 같은 기준이다.
import type Database from "better-sqlite3";
import { effectiveOrderYmd, kstYmdFromTs } from "../shared/orderDate";

type Line = { productId?: number | null; name?: string; category?: string; unitPrice?: number; qty?: number; amount?: number };
const lines = (text: string) => {
  let rows: unknown;
  try { rows = JSON.parse(text); } catch { rows = []; }
  return (Array.isArray(rows) ? rows as Line[] : []).map((i) => ({ productId: i.productId ?? null, name: String(i.name ?? ""), category: String(i.category ?? ""), unitPrice: Number(i.unitPrice) || 0, qty: Number(i.qty) || 0, amount: Number(i.amount) || 0 }));
};

export function readWholesale(db: Database.Database, from: string, to: string) {
  const customers = db.prepare("SELECT id,business_name AS name,is_store AS store,created_at FROM customers WHERE role='customer' OR is_store=1 ORDER BY id").all() as { id: number; name: string; store: number; created_at: number }[];
  const stores = new Set(customers.filter((c) => c.store).map((c) => c.id));
  const all = db.prepare(`SELECT customer_id AS customerId,items,is_store_order,discount_amount AS discount,supply_amount AS supply,total_amount AS total,
    ecount_date AS ecountDate,created_at AS createdAt,status,is_sample FROM orders ORDER BY created_at,id`).all() as any[];
  const orders = all.map((o) => ({ date: effectiveOrderYmd(o), customerId: o.customerId, status: o.status, sample: !!o.is_sample,
    store: o.is_store_order >= 0 ? o.is_store_order === 1 : stores.has(o.customerId), discount: o.discount, supply: o.supply, total: o.total, items: o.items }));
  const paid = new Map((db.prepare("SELECT customer_id AS id,SUM(amount) AS sum,MAX(paid_at) AS last FROM payments GROUP BY customer_id").all() as { id: number; sum: number; last: string }[]).map((p) => [p.id, p]));
  const purchases = db.prepare(`SELECT p.purchase_date AS date,COALESCE(s.name,'') AS supplier,p.segment,p.customer_id AS customerId,p.total_amount AS amount,p.items FROM purchases p
    LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.purchase_date BETWEEN ? AND ? ORDER BY p.purchase_date,p.id`).all(from, to) as any[];
  return {
    from, to,
    customers: customers.map((c) => {
      const mine = orders.filter((o) => o.customerId === c.id && o.status !== "cancelled"), dates = mine.map((o) => o.date).sort(), p = paid.get(c.id);
      const ordered = mine.reduce((n, o) => n + o.total, 0);
      return { id: c.id, name: c.name, store: !!c.store, joined: kstYmdFromTs(c.created_at), firstOrder: dates[0] ?? "", lastOrder: dates.at(-1) ?? "", orders: mine.length,
        ordered, paid: p?.sum ?? 0, balance: c.store ? 0 : ordered - (p?.sum ?? 0), lastPaid: p?.last ?? "" };
    }),
    orders: orders.filter((o) => o.date >= from && o.date <= to).map((o) => ({ ...o, items: lines(o.items) })),
    payments: db.prepare("SELECT paid_at AS date,customer_id AS customerId,amount,method FROM payments WHERE paid_at BETWEEN ? AND ? ORDER BY paid_at,id").all(from, to),
    // 줄 돈은 공급처 미지급 화면과 같이 부가세를 더한 금액이다. purchases의 amount는 부가세를 뺀 금액이다.
    suppliers: db.prepare(`SELECT s.id,s.name,(SELECT COALESCE(SUM(total_amount+CAST(ROUND(total_amount*0.1) AS INTEGER)),0) FROM purchases WHERE supplier_id=s.id) AS ordered,
      (SELECT COALESCE(SUM(amount),0) FROM supplier_payments WHERE supplier_id=s.id) AS paid FROM suppliers s ORDER BY s.id`).all(),
    supplierPayments: db.prepare("SELECT paid_at AS date,supplier_id AS supplierId,amount,method FROM supplier_payments WHERE paid_at BETWEEN ? AND ? ORDER BY paid_at,id").all(from, to),
    purchases: purchases.map((p) => ({ ...p, items: lines(p.items) })),
    products: db.prepare("SELECT id,name,category,price,cost_price AS cost,available,hidden FROM products ORDER BY id").all(),
  };
}
