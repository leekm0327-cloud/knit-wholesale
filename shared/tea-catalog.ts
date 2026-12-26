export const TEA_MIX_MINIMUM = 6;
export type TeaState = "none" | "on" | "soldout" | "hidden";
export type TeaItem = { sku: string; name: string; price: number; state: TeaState; productId: number | null };
export type TeaCatalog = { items: TeaItem[]; mixMinimum: number };
export type TeaAction = "register" | "hide" | "show";
