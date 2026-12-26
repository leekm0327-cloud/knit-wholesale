// 테니타 잎차는 니트커피가 직접 보낸다. 클라리멘토의 출고 목록과 발주 문구에는 넣지 않는다.
const PREFIX = "tea_";
export const isDirectShip = (item: { category?: unknown } | null | undefined): boolean =>
  typeof item?.category === "string" && item.category.startsWith(PREFIX);

/** 주문 o에 클라리멘토가 보낼 품목이 하나라도 있는지 묻는 SQL 조건 */
export const roasteryItemsSql = `EXISTS(SELECT 1 FROM json_each(o.items) WHERE substr(COALESCE(json_extract(value,'$.category'),''),1,${PREFIX.length})<>'${PREFIX}')`;
