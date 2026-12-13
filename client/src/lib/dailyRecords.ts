import { kstDay } from "@shared/staff-alerts";
import type { BeanStock } from "@shared/supply-workflow";

export function needsCount(row: Pick<BeanStock,"grams"|"updatedAt">, date:string) {
  return row.grams == null || !row.updatedAt || !Number.isFinite(row.updatedAt) || kstDay(row.updatedAt) !== date;
}

type Batch = { qty:number; discardQty:number; discardedByName:string };
export function discardRecorded(row:Batch) {
  return Boolean(row.discardedByName) || row.discardQty > 0;
}

export function missingDiscard(row:Batch) {
  return row.qty > 0 && !discardRecorded(row);
}
