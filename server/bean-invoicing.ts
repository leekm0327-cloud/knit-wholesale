import type Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {invoiceParty, invoiceDraft} from '../shared/tax-invoices';
import {effectiveOrderYmd, kstYmdFromTs} from '../shared/orderDate';
import {isValidBizRegNo, normalizeBizRegNo} from '../shared/bizRegNo';
import {buyerRepresentatives} from './tax-buyer-representatives';
import {orderInvoiceLines, orderSnapshot} from './order-invoices';
import type {BankCredentials} from './bank-connection';
import {taxCall, TaxRemoteError} from './tax-soap';

type DB = Database.Database;
export const digest = (v:unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export type SourceOrder = {
  id:number; order_no:string; customer_id:number; status:string; items:string; customer_snapshot:string;
  discount_amount:number; supply_amount:number; vat:number; total_amount:number; created_at:number;
  is_sample:number; is_store_order:number; auto_purchase_id:number|null; ecount_date:string;
  note:string; quick_request:number; desired_date:string; tracking_no:string;
};
export const signature = (o:SourceOrder) => digest([orderSnapshot(o),o.customer_snapshot,o.note,o.quick_request,o.desired_date,o.auto_purchase_id]);

export function invoiceState(db:DB,o:SourceOrder) {
  const link = db.prepare(`SELECT l.snapshot,l.draft_id,d.state FROM tax_invoice_order_links l
    LEFT JOIN tax_invoice_drafts d ON d.id=l.draft_id AND d.environment=l.environment
    WHERE l.environment='production' AND l.order_id=? AND l.active=1`).get(o.id) as
    {snapshot:string;draft_id:string;state:string|null}|undefined;
  if (link) return link.snapshot!==orderSnapshot(o) ? 'changed' : link.state || 'unknown';
  return db.prepare("SELECT 1 FROM tax_invoice_order_exclusions WHERE environment='production' AND order_id=? AND active=1").get(o.id)
    ? 'excluded' : 'unissued';
}

type Party = ReturnType<typeof invoiceParty.parse>;
type Terms = {supplier:Party; buyer:Party; date:string; method:string; draftId?:string};
type Proposal = {terms:Terms; note:''} | {terms:null; note:string};
const hold = (note:string): Proposal => ({terms:null,note});

// No order/payment inference. A receipt is the requested document type, not a payment posting.
export function proposeReceipt(db:DB,o:SourceOrder,credentials:()=>BankCredentials,reuse=false):Proposal {
  const customer = db.prepare(`SELECT business_name,manager_name,biz_reg_no,tax_email,email,
    default_address,payment_method FROM customers WHERE id=? AND role='customer' AND is_store=0`)
    .get(o.customer_id) as Record<string,string>|undefined;
  const snap = JSON.parse(o.customer_snapshot);
  if (!customer || snap.paymentMethod!==customer.payment_method ||
      snap.businessName!==customer.business_name || snap.taxEmail!==customer.tax_email ||
      normalizeBizRegNo(snap.bizRegNo)!==normalizeBizRegNo(customer.biz_reg_no)) {
    return hold("주문 후 거래처 정보가 바뀌었어요. 발행 정보를 직접 확인해 주세요.");
  }
  const method=customer.payment_method;
  if (method!=='transfer' && method!=='deferred') return hold("카드 등 별도 정산 주문은 세금계산서 메뉴에서 확인해 주세요.");
  const date=effectiveOrderYmd({createdAt:o.created_at,ecountDate:o.ecount_date});
  if (date>kstYmdFromTs(Date.now())) return hold("작성일이 미래예요. 주문 날짜를 확인해 주세요.");
  const corpNum=normalizeBizRegNo(customer.biz_reg_no);
  if (!isValidBizRegNo(corpNum) || /^0+$/.test(corpNum)) return hold("거래처 사업자등록번호를 확인해 주세요.");
  let corp:string;
  try { corp=credentials().corp; } catch {return hold("바로빌 운영 연결을 확인해 주세요.");}
  const profile = db.prepare("SELECT payload FROM tax_invoice_profiles WHERE environment='production'").get() as {payload:string}|undefined;
  const supplier = invoiceParty.safeParse(profile && JSON.parse(profile.payload));
  if (!supplier.success || supplier.data.corpNum!==corp) return hold("세금계산서 메뉴에서 공급자 정보를 확인하고 저장해 주세요.");
  const ceo=buyerRepresentatives(db,'production',corp)[corpNum];
  if (!ceo) return hold("저장된 대표자명이 없어요. 첫 계산서는 세금계산서 메뉴에서 발행해 주세요.");
  const buyer=invoiceParty.safeParse({corpNum,name:customer.business_name,ceo,address:customer.default_address,
    contact:customer.manager_name,email:customer.tax_email||customer.email});
  if (!buyer.success) return hold("거래처 주소·담당자·이메일을 확인해 주세요.");
  let expected:ReturnType<typeof invoiceDraft.parse>;
  try {
    expected=invoiceDraft.parse({supplier:supplier.data,buyer:buyer.data,date,purpose:'1',item:o.order_no,
      amount:o.supply_amount,tax:o.vat,lines:orderInvoiceLines([o])});
  } catch {return hold("주문 품목과 금액을 확인해 주세요.");}
  // Unlinked manual drafts are ambiguous even before their first issue request.
  const conflict=db.prepare(`SELECT 1 FROM tax_invoice_drafts d WHERE environment='production'
    AND state NOT IN ('cancelled','discarded') AND json_valid(payload)
    AND json_extract(payload,'$.supplier.corpNum')=? AND json_extract(payload,'$.buyer.corpNum')=?
    AND json_extract(payload,'$.date')=? AND json_extract(payload,'$.amount')=? AND json_extract(payload,'$.tax')=?
    AND NOT EXISTS(SELECT 1 FROM tax_invoice_order_links WHERE draft_id=d.id AND active=1)`).get(corp,corpNum,date,o.supply_amount,o.vat);
  if (conflict) return hold("같은 거래처·날짜·금액의 문서가 있어요. 중복 여부를 확인해 주세요.");
  const terms={supplier:supplier.data,buyer:buyer.data,date,method};
  if (!reuse) return {terms,note:''};

  // Only the exact, untouched, single-order receipt may be carried forward.
  // Never adopt a draft just because its customer or total looks familiar.
  const draft=db.prepare(`SELECT d.id,d.payload,l.snapshot FROM tax_invoice_order_links l
    JOIN tax_invoice_drafts d ON d.id=l.draft_id AND d.environment=l.environment
    WHERE l.environment='production' AND l.order_id=? AND l.active=1
      AND d.state='draft' AND d.remote_state IS NULL AND d.error IS NULL
      AND NOT EXISTS(SELECT 1 FROM tax_invoice_order_links x
        WHERE x.draft_id=d.id AND x.active=1 AND x.id<>l.id)
      AND NOT EXISTS(SELECT 1 FROM tax_invoice_order_exclusions x
        WHERE x.order_id=l.order_id AND x.environment=l.environment AND x.active=1)`).get(o.id) as
      {id:string;payload:string;snapshot:string}|undefined;
  if (!draft || draft.snapshot!==orderSnapshot(o))
    return hold("합산 문서이거나 발행 상태가 불확실해요. 기존 문서를 확인해 주세요.");
  try {
    const doc=invoiceDraft.parse(JSON.parse(draft.payload));
    if (doc.purpose!=='1') return hold("청구로 작성된 문서예요. 영수로 자동 발행하지 않아요.");
    if (!isDeepStrictEqual(doc,expected))
      return hold("기존 문서의 거래처·수신처·작성일·품목 또는 금액이 달라요. 발행 내용을 확인해 주세요.");
  } catch {
    return hold("기존 문서를 검증하지 못했어요. 세금계산서에서 확인해 주세요.");
  }
  return {terms:{...terms,draftId:draft.id},note:''};
}

// A local draft isn't proof of absence at the provider. Only the explicit
// 'no such document' result permits issuance with the original management key.
export async function lookupReceipt(credentials:BankCredentials,id:string) {
  try {
    const result=await taxCall('production',credentials,'GetTaxInvoiceStateEX',{MgtKey:id});
    const state=String(result?.BarobillState);
    if (state==='-21002') return {kind:'missing'} as const;
    if (['3011','3021','3014'].includes(state)) return {kind:'issued',result} as const;
  } catch (error) {
    if (error instanceof TaxRemoteError && error.code==='-21002') return {kind:'missing'} as const;
  }
  return {kind:'uncertain'} as const;
}
