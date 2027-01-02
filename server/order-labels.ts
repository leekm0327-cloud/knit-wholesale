import type Database from "better-sqlite3";
import { HUB_CHANNELS, type HubChannel, type HubFile, type HubOrder, type OrderHub } from "../shared/order-hub";
import type { Cafe24OrderDetail } from "../shared/cafe24";
import type { SmartstoreDetail } from "../shared/smartstore";
import { isDirectShip } from "../shared/direct-ship";
import { kstYmdFromTs } from "../shared/orderDate";
import type { CoupangClient, CoupangRow } from "./coupang-client";
import { withCustomerShipping } from "./customer-shipping";
import { cafe24Items, smartstoreItems } from "./online-inbox";
import { workbook } from "./xlsx";

export type LabelClients = {
  smartstore: { detail(id: unknown): Promise<SmartstoreDetail> };
  cafe24: { detail(id: unknown): Promise<Cafe24OrderDetail> };
  coupang: Pick<CoupangClient, "orders" | "returns" | "exchanges"> | null;
};
type Label = { no: string; name: string; phones: string[]; zip: string; address: string; message: string; goods: string };

/** CJ대한통운 파일접수 열 순서. 실제로 올려 본 양식인지는 아직 확인하지 못했다. */
export const CJ_COLUMNS = ["예약구분", "집하예정일", "보내는분성명", "보내는분전화번호", "보내는분기타연락처", "보내는분우편번호", "보내는분주소(전체, 분할)", "받는분성명", "받는분전화번호", "받는분기타연락처", "받는분우편번호",
  "받는분주소(전체, 분할)", "운송장번호", "고객주문번호", "품목명", "박스수량", "박스타입", "기본운임", "배송메세지1", "배송메세지2", "운임구분"];
const sender = { name: "니트 커피", phone: "010-8412-0613", zip: "04637", address: "서울시 중구 소월로2길 30, 1층" };
const text = (v: unknown) => typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const rec = (v: unknown) => (v && typeof v === "object" ? v : {}) as CoupangRow;
const list = (v: unknown) => Array.isArray(v) ? v as CoupangRow[] : [];
const goods = (items: { name: string; qty: unknown }[]) => items.map((i) => `${i.name} ${i.qty ?? "?"}개`).join(", ");
class Skip extends Error {}
const WEEK = 7 * 86400000;

async function smartstore(c: LabelClients, o: HubOrder): Promise<Label[]> {
  const d = await c.smartstore.detail(o.no);
  // 목록을 읽은 뒤 취소되거나 보낸 주문을 다시 접수하지 않는다.
  if (smartstoreItems([d.order]).order[0]?.state !== "발송 대기" || d.delivery.trackingNo) throw new Skip("그사이 상태가 바뀌었습니다.");
  return [{ no: d.order.orderId || o.no, ...d.recipient, zip: d.recipient.zipcode, goods: goods([{ name: [d.order.name, d.order.option].filter(Boolean).join(" "), qty: d.order.remainingQuantity ?? d.order.quantity }]) }];
}
async function cafe24(c: LabelClients, o: HubOrder): Promise<Label[]> {
  const d = await c.cafe24.detail(o.no), ready = d.order.items.filter((i) => ["N20", "N21"].includes(i.status));
  if (cafe24Items([d.order]).claim.length || !ready.length) throw new Skip("그사이 상태가 바뀌었거나 배송 보류입니다.");
  if (d.shipments.length) throw new Skip("이미 송장이 있어 직접 확인해 주세요.");
  return d.receivers.flatMap((r) => {
    const own = d.receivers.length === 1 ? ready : ready.filter((i) => i.shippingCode === r.shippingCode);
    return own.length ? [{ no: o.no, name: r.name, phones: [r.cellphone, r.phone].filter(Boolean), zip: r.zipcode, address: r.address, message: r.message, goods: goods(own.map((i) => ({ name: [i.name, i.option].filter(Boolean).join(" "), qty: i.quantity }))) }] : [];
  });
}
/** 판매자가 직접 보내는 주문만 읽힌다. 로켓그로스는 쿠팡 창고에서 나가 이 목록에 없다. */
async function coupang(c: LabelClients): Promise<Label[]> {
  if (!c.coupang) return [];
  const asked = new Set([...await c.coupang.returns(), ...await c.coupang.exchanges()].map((r) => text(r.orderId)));
  return (await c.coupang.orders()).filter((o) => o.status === "INSTRUCT" && !asked.has(text(o.orderId))).map((o) => {
    const r = rec(o.receiver);
    return { no: text(o.shipmentBoxId), name: text(r.name), phones: [text(r.safeNumber), text(r.receiverNumber)].filter(Boolean), zip: text(r.postCode), address: [text(r.addr1), text(r.addr2)].filter(Boolean).join(" "), message: text(o.parcelPrintMessage),
      goods: goods(list(o.orderItems).map((i) => ({ name: text(i.vendorItemName), qty: i.shippingCount }))) };
  });
}
/** 도매에서는 니트커피가 직접 보내는 잎차만 담는다. 원두는 로스터리에서 나간다. */
function wholesale(db: Database.Database, o: HubOrder): Label[] {
  const id = Number(o.id.split(":")[1]), row = db.prepare("SELECT items,customer_snapshot AS snapshot,note FROM orders WHERE id=? AND status='done' AND is_store_order<>1 AND is_sample=0").get(id) as { items: string; snapshot: string; note: string } | undefined;
  const items = row ? (JSON.parse(row.items) as { name: string; category?: string; qty: number }[]).filter((i) => isDirectShip(i) && i.qty > 0) : [];
  if (!row || !items.length) return [];
  if (withCustomerShipping(db, { id, trackingNo: "" }).shipping) throw new Skip("일부 송장이 이미 있어 직접 확인해 주세요.");
  const s = JSON.parse(row.snapshot), address = text(s.defaultAddress);
  return [{ no: o.no, name: [text(s.businessName), text(s.managerName)].filter(Boolean).join(" "), phones: [text(s.phone)].filter(Boolean), zip: address.match(/(?:^|[([\s])(\d{5})(?=$|[)\]\s,])/)?.[1] ?? "", address, message: text(row.note), goods: goods(items) }];
}

/** 잎차가 있는 주문인지. 원두만 있는 주문은 로스터리 일이라 알리지 않는다. */
const oldTea = (db: Database.Database, o: HubOrder) => { try { return wholesale(db, o).length > 0; } catch { return true; } };
/** 원두가 먼저 출고되면 주문은 끝난 것으로 보인다. 함께 산 잎차를 잊지 않게 이름만 알린다. */
function teaBehind(db: Database.Database, o: HubOrder) {
  const id = Number(o.id.split(":")[1]), row = db.prepare("SELECT items FROM orders WHERE id=? AND is_store_order<>1 AND is_sample=0").get(id) as { items: string } | undefined, items = row ? JSON.parse(row.items) as { category?: string; qty: number }[] : [];
  const s = withCustomerShipping(db, { id, trackingNo: "" }).shipping;
  return items.some(isDirectShip) && !items.every(isDirectShip) && !(s && "consignments" in s && s.consignments.length > 1);
}

export async function labelFile(db: Database.Database, view: OrderHub, clients: LabelClients): Promise<HubFile> {
  const found: (Label & { channel: HubChannel })[] = [], left: string[] = [];
  const from = async (channel: HubChannel, no: string, read: () => Label[] | Promise<Label[]>) => {
    const who = `${HUB_CHANNELS[channel].name}${no ? " " + no : ""}`;
    try {
      for (const l of await read()) if (l.name && l.address && l.phones.length) found.push({ ...l, channel }); else left.push(`${no ? who : `${who} ${l.no}`}: 받는 분 정보가 비어 있어 뺐습니다.`);
    } catch (e) { left.push(`${who}: ${e instanceof Skip ? e.message : "주문 정보를 읽지 못해 뺐습니다."}`); }
  };
  for (const s of view.sources) if (s.state !== "ok" && s.channel !== "group-order") left.push(`${HUB_CHANNELS[s.channel].name}: ${s.message || "읽는 중이라 빠졌을 수 있습니다."}`);
  // 판매처를 연달아 두드리지 않게 하나씩 읽는다.
  for (const o of view.orders) if (o.channel === "wholesale" && o.stage === "sent" && o.state === "출고 완료" && o.at > view.now - WEEK && teaBehind(db, o)) left.push(`도매사이트 ${o.no}: 원두는 나갔습니다. 함께 주문한 잎차를 보냈는지 확인해 주세요.`);
  for (const o of view.orders) if (o.stage === "ready") {
    // 도매는 송장을 적지 않고 보내는 일이 많아, 오래된 주문은 이미 보냈을 수 있다.
    if (o.channel === "wholesale" && o.lines.length && Math.max(o.at + WEEK, o.due ?? 0) < view.now) { if (oldTea(db, o)) left.push(`도매사이트 ${o.no}: 7일이 지난 주문이라 뺐습니다. 이미 보냈는지 확인해 주세요.`); continue; }
    if (o.channel === "smartstore") await from(o.channel, o.no, () => smartstore(clients, o));
    else if (o.channel === "cafe24") await from(o.channel, o.no, () => cafe24(clients, o));
    else if (o.channel === "wholesale") await from(o.channel, o.no, () => wholesale(db, o));
    // shortcut: 두 사이트는 본사에 받는 분을 보내지 않는다. 접수까지 여기서 하려면 받는 분만 따로 읽는 길을 더한다.
    else if (o.channel === "teknita" || o.channel === "partner") left.push(`${HUB_CHANNELS[o.channel].name} ${o.no}: 그 사이트에서 접수해 주세요.`);
  }
  await from("coupang", "", () => coupang(clients));
  // 네이버는 상품마다 주문이 나뉜다. 같은 주문번호, 같은 받는 분이면 한 상자로 묶는다.
  const boxes = new Map<string, Label>();
  for (const l of found) {
    const key = JSON.stringify([l.channel, l.no, l.name, l.address]), same = boxes.get(key);
    if (same) same.goods += ", " + l.goods; else boxes.set(key, { ...l });
  }
  // 송장을 적기 전에 다시 받아도 어제 접수한 주문을 또 접수하지 않는다. 주문번호와 시각만 남긴다.
  const find = db.prepare("SELECT at FROM order_file_sent WHERE key=?"), today = kstYmdFromTs(view.now), fresh: Label[] = [], again: string[] = [];
  for (const [key, l] of Array.from(boxes)) {
    const k = `${JSON.parse(key)[0]}:${l.no}`, before = find.get(k) as { at: number } | undefined;
    if (before && kstYmdFromTs(before.at) < today) { left.push(`${l.no}: ${kstYmdFromTs(before.at)}에 이미 담은 주문이라 뺐습니다.`); continue; }
    if (before) again.push(l.no);
    fresh.push(l);
  }
  const keep = db.prepare("INSERT OR IGNORE INTO order_file_sent VALUES(?,?)");
  db.transaction(() => { for (const [key, l] of Array.from(boxes)) if (fresh.includes(l)) keep.run(`${JSON.parse(key)[0]}:${l.no}`, view.now); })();
  if (again.length) left.push(`오늘 이미 담은 ${again.length}건이 다시 들어 있습니다. CJ에 두 번 올리지 마세요: ${again.join(", ")}`);
  const rows = fresh.map((l) => ["", "", sender.name, sender.phone, "", sender.zip, sender.address, l.name, l.phones[0], l.phones[1] ?? "", l.zip, l.address, "", l.no, l.goods, 1, "", "", l.message, "", ""]);
  return { name: `CJ접수_${kstYmdFromTs(view.now)}.xlsx`, count: rows.length, left, data: workbook([{ name: "CJ접수", rows: [CJ_COLUMNS, ...rows] }]).toString("base64") };
}
