export type ItemLabel = { name: string; spec?: string };
export type SupplyItem = ItemLabel & {
  id: number;
  orders: number;
  lastPrice: number;
  aliases: (ItemLabel & { id: number })[];
};
export type SupplyLine = ItemLabel & {
  // A merged item keeps its original line, even when the reporting label changes.
  canonical?: ItemLabel;
  quantity: number;
  unitPrice: number;
  remark: string;
};

export const maxSupplyLines = 100;
export const maxSupplyAmount = 100_000_000;
export const maxSupplyQuantity = 100_000;
export const cleanItemName = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ');

export const itemKey = (item: ItemLabel) => JSON.stringify([cleanItemName(item.name), cleanItemName(item.spec || '')]);
export const itemLabel = (item: ItemLabel) => item.spec ? item.name+' · '+item.spec : item.name;

// Store quantities as thousandths, round each line once to the nearest won.
export function lineAmount({ quantity, unitPrice }: Pick<SupplyLine, 'quantity'|'unitPrice'>) {
  return Math.round(Math.round(quantity * 1000) * unitPrice / 1000);
}
export function orderAmount(lines: SupplyLine[]) {
  return lines.reduce((sum, line) => sum + lineAmount(line), 0);
}

export function summarizeItems(records: {status:string; lines?:SupplyLine[]}[]) {
  const byName = new Map<string, ItemLabel & {orders:number; quantityMilli:number; amount:number}>();
  for (const row of records) {
    if (!row.lines || ['needed','cancelled','refunded'].includes(row.status)) continue;
    const counted = new Set<string>();
    for (const line of row.lines) {
      const item = line.canonical ?? line;
      const key = itemKey(item);
      const entry = byName.get(key) ?? {
        name: cleanItemName(item.name), ...(item.spec ? {spec: cleanItemName(item.spec)} : {}),
        orders:0, quantityMilli:0, amount:0,
      };
      if (!counted.has(key)) entry.orders++;
      counted.add(key);
      entry.quantityMilli += Math.round(line.quantity * 1000);
      entry.amount += lineAmount(line);
      byName.set(key, entry);
    }
  }
  return Array.from(byName.values()).sort((a,b)=>b.orders-a.orders || b.amount-a.amount || a.name.localeCompare(b.name,'ko'));
}
