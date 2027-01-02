import type Database from "better-sqlite3";
import { TEA_MIX_MINIMUM, type TeaAction, type TeaCatalog, type TeaState } from "../shared/tea-catalog";

// 테니타 잎차 6개를 확정 가격으로 한 번에 등록한다. 대표가 버튼을 누를 때만 쓴다.
// 한 번 등록한 뒤에는 이름과 가격을 상품 관리에서 고치며, 여기서 덮어쓰지 않는다.
const GROUP = "테니타";
const CATEGORIES = [
  { key: "tea_200", label: "잎차 200g", mix: 0 },
  { key: "tea_30", label: "잎차 30g", mix: TEA_MIX_MINIMUM },
];
const TEAS = [
  { id: "som", name: "솜 SOM", bulk: 52000, small: 10500, base: "제주 호지차 · 고흥 유자 · 생강 · 계피",
    text: "호지차의 고소함과 유자의 상큼함, 계피와 생강의 은은한 향",
    made: "호지차(국내산), 유자(국내산), 시나몬(베트남산), 생강", temperature: 80, minutes: 3 },
  { id: "mosi", name: "모시 MOSI", bulk: 48000, small: 9000, base: "캐모마일 · 레몬버베나 · 그린 루이보스",
    text: "사과와 레몬제스트 향미 그리고 바닐라의 은은한 단향",
    made: "캐모마일(크로아티아산), 레몬버베나(파라과이산), 그린루이보스(남아공산)", temperature: 85, minutes: 4 },
  { id: "bidan", name: "비단 BIDAN", bulk: 90000, small: 16500, base: "백모단 · 안계청향철관음",
    text: "맑은 흰 꽃향과 부드러운 차향, 오래 남는 감칠맛",
    made: "안계청향철관음(중국산), 백모단(중국산)", temperature: 90, minutes: 3 },
];
const OLD_TEXT: Record<string, string> = {
  som: "호지차의 고소한 맛과 유자의 산미가 뚜렷합니다.",
  mosi: "사과와 레몬 껍질 향이 나고 바닐라와 비슷한 단향이 남습니다.",
  bidan: "난꽃 향이 나고 질감이 부드럽습니다. 감칠맛이 오래 남습니다.",
};
const PRODUCTS = CATEGORIES.flatMap((c) => TEAS.map((t) => {
  const small = c.key === "tea_30";
  return {
    sku: `${t.id}-${small ? 30 : 200}`, category: c.key, price: small ? t.small : t.bulk,
    name: `테니타 ${t.name} ${small ? "30g" : "200g"}`, origin: t.base,
    detail: JSON.stringify({
      description: t.text,
      specifications: `${small ? "30g" : "200g · HOT 한 잔 2g 기준 약 100잔"}\n${t.made}`,
      recommendedUse: `HOT 2g / 250mL / ${t.temperature}°C / ${t.minutes}분\nICED 3g / 150mL / ${t.temperature}°C / ${t.minutes}분`,
      thumbnailImage: `/tea/${t.id}.webp`,
    }),
  };
}));

export class TeaCatalogError extends Error {}
type Row = { id: number; name: string; price: number; available: number; hidden: number };

export function createTeaCatalog(db: Database.Database, now = () => Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS tea_catalog (sku TEXT PRIMARY KEY, product_id INTEGER NOT NULL)");
  // 이미 등록한 차의 예전 설명만 바꾼다. 직접 고친 설명은 그대로 둔다.
  const refresh = db.prepare(`UPDATE products SET detail_json=replace(detail_json,?,?)
    WHERE id IN (SELECT product_id FROM tea_catalog WHERE sku LIKE ?) AND instr(detail_json,?)>0`);
  for (const t of TEAS) refresh.run(OLD_TEXT[t.id], t.text, `${t.id}-%`, OLD_TEXT[t.id]);
  const find = (sku: string) => db.prepare(`SELECT p.id,p.name,p.price,p.available,p.hidden FROM tea_catalog t
    JOIN products p ON p.id=t.product_id WHERE t.sku=?`).get(sku) as Row | undefined;
  const state = (row?: Row): TeaState => !row ? "none" : row.hidden ? "hidden" : row.available ? "on" : "soldout";

  function list(): TeaCatalog {
    const saved = db.prepare("SELECT mix_min_qty AS min FROM product_categories WHERE key='tea_30'").get() as { min: number } | undefined;
    return {
      mixMinimum: saved ? saved.min : TEA_MIX_MINIMUM,
      items: PRODUCTS.map((p) => {
        const row = find(p.sku);
        return { sku: p.sku, name: row?.name ?? p.name, price: row?.price ?? p.price, state: state(row), productId: row?.id ?? null };
      }),
    };
  }

  const register = db.transaction(() => {
    const missing = PRODUCTS.filter((p) => !find(p.sku));
    for (const p of missing) {
      if (db.prepare("SELECT 1 FROM products WHERE name=?").get(p.name))
        throw new TeaCatalogError(`'${p.name}' 상품이 이미 있습니다. 상품 관리에서 확인해 주세요. 아무것도 등록하지 않았습니다.`);
    }
    for (const c of CATEGORIES) {
      if (db.prepare("SELECT 1 FROM product_categories WHERE key=?").get(c.key)) continue;
      const { next } = db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS next FROM product_categories").get() as { next: number };
      db.prepare(`INSERT INTO product_categories (key,group_label,label,sort_order,is_bean,sample_eligible,active,mix_min_qty,created_at)
        VALUES (?,?,?,?,0,0,1,?,?)`).run(c.key, GROUP, c.label, next, c.mix, now());
    }
    for (const p of missing) {
      const { next } = db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS next FROM products").get() as { next: number };
      const { lastInsertRowid } = db.prepare(`INSERT INTO products (name,category,origin,price,available,hidden,sort_order,detail_json)
        VALUES (?,?,?,?,1,0,?,?)`).run(p.name, p.category, p.origin, p.price, next, p.detail);
      db.prepare("INSERT OR REPLACE INTO tea_catalog (sku,product_id) VALUES (?,?)").run(p.sku, lastInsertRowid);
    }
    return missing.length;
  });

  function run(action: TeaAction): number {
    if (action === "register") return register.immediate();
    return db.prepare("UPDATE products SET hidden=? WHERE id IN (SELECT product_id FROM tea_catalog)").run(action === "hide" ? 1 : 0).changes;
  }
  return { list, run };
}
