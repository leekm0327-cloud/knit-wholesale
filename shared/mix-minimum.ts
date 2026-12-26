// 분류별 섞음 최소 수량: 같은 분류의 상품을 종류와 상관없이 합쳐 센다. 0이면 제한 없음.
// 서버, 상품 목록, 장바구니, 주문 수정이 모두 이 함수를 쓴다.
type MixCategory = { key: string; label: string; groupLabel?: string | null; mixMinQty?: number | null };
type MixItem = { category?: string; qty?: unknown };
export type MixShortage = { key: string; name: string; min: number; have: number; need: number };

const count = (items: MixItem[], key: string) =>
  items.reduce((sum, i) => sum + (i?.category === key ? Math.max(0, Number(i.qty) || 0) : 0), 0);

export const categoryName = (c: MixCategory) => [c.groupLabel, c.label].filter(Boolean).join(" ");

/** items에 담긴 분류만 본다. existing은 오늘 이미 접수되어 합쳐질 주문이다. */
export function mixShortages(categories: MixCategory[] | undefined, items: MixItem[], existing: MixItem[] = []): MixShortage[] {
  return (categories ?? []).flatMap((c) => {
    const min = c.mixMinQty ?? 0;
    if (min < 1 || !count(items, c.key)) return [];
    const have = count(items, c.key) + count(existing, c.key);
    return have < min ? [{ key: c.key, name: categoryName(c), min, have, need: min - have }] : [];
  });
}

/** 접수한 주문을 고칠 때: 원래부터 모자랐던 주문은 그대로 두고, 고치면서 모자라게 된 분류만 막는다. */
export function newMixShortages(categories: MixCategory[] | undefined, items: MixItem[], before: MixItem[]): MixShortage[] {
  return mixShortages(categories, items).filter((s) => count(items, s.key) !== count(before, s.key));
}

export const mixMessage = (s: MixShortage) =>
  `'${s.name}' 상품은 종류를 섞어 ${s.min}개부터 주문하실 수 있습니다. (현재 ${s.have}개)`;
