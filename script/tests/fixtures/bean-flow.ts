import express, {type RequestHandler} from 'express';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {customers, products} from '../../../shared/schema';
import {isValidBizRegNo} from '../../../shared/bizRegNo';
import {confirmCustomerOrder} from '../../../server/order-confirmation';
import {registerBeanFlow} from '../../../server/bean-flow';
import {registerPurchaseLinks} from '../../../server/purchase-link';
import {registerTaxInvoices} from '../../../server/tax-invoices';

// Separate process only. No network fallback, no real credentials, no application bootstrap.
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'knit-bean-flow-'));
const soap:string[]=[], sms:string[]=[], received:number[]=[];
const remote={
  mode:'success',sms:'accepted' as 'accepted'|'unknown'|'rejected', target:'00000000000' as string|null,
  lookup:'-21002', lookups:[] as string[], onLookup:()=>{},
  onCertificate:()=>{}, onIssue:()=>{},
};
globalThis.fetch=async(_input,opts)=>{
  const method=String((opts?.headers as any)?.SOAPAction).split('/').pop()!.replaceAll('"','');
  let result='1';
  if(method==='GetTaxInvoiceStateEX') {
    remote.lookups.push(String(opts?.body));remote.onLookup();
    if(remote.lookup==='timeout')throw new Error('mock lookup timeout');
    result=remote.lookup;
  }else if(method==='CheckCERTIsValid') {
    remote.onCertificate();
    if(remote.mode==='no-cert')result='0';
  }else if(method==='RegistAndIssueTaxInvoice'){
    soap.push(String(opts?.body));remote.onIssue();
    if(remote.mode==='timeout')throw new Error('mock timeout');
    if(remote.mode==='reject')result='-123';
  }else throw new Error('Network disabled in fixture');
  return new Response(`<Envelope><Body><${method}Response><${method}Result>${result}</${method}Result></${method}Response></Body></Envelope>`);
};
const {db,sqlite,storage,seedProductCategories}=await import('../../../server/storage');
const {registerRoasteryShipping}=await import('../../../server/roastery-shipping');
seedProductCategories();
const app=express();
app.use(express.json());
const corp=Array.from({length:10},(_,i)=>'123456789'+i).find(isValidBizRegNo)!;
let serial=0;
function customer(name:string,patch:Partial<typeof customers.$inferInsert>={}){
  return db.insert(customers).values({
    email:'c'+(++serial)+'@example.invalid', password:'fixture',businessName:name,
    managerName:'김예시',phone:'000-0000-0000',defaultAddress:'서울시 예시구 커피로 12',
    taxEmail:'billing@example.invalid',bizRegNo:corp,createdAt:1,...patch,
  }).returning().get();
}
const owner=customer('니트커피',{role:'admin',adminRole:'owner'});
const manager=customer('예시 매니저',{role:'admin',adminRole:'manager'});
const adminOnly:RequestHandler=(req,res,next)=>{
  const actor=req.header('X-Test-Role')==='manager'?manager:owner;
  if(req.header('X-Test-Role')==='customer'){res.sendStatus(403);return;}
  (req as any).session={userId:actor.id,adminRole:actor.adminRole,role:actor.role};next();
};
const ownerOnly:RequestHandler=(req,res,next)=>{
  if(req.header('X-Test-Role')==='manager'){res.sendStatus(403);return;}
  adminOnly(req,res,next);
};
const supplier={name:'니트커피 예시',corpNum:'1111111111',ceo:'예시대표',address:'예시로 1',contact:'가상담당',email:'demo@example.invalid'};
const services={
  credentials:()=>({key:'fixture',corp:supplier.corpNum,id:'fixture'}),
  notifyCustomer:(o:{id:number})=>{received.push(o.id);},
  notifyOwner:async(_to:string,text:string)=>{sms.push(text);return remote.sms;},
  smsTarget:()=>remote.target,
};
registerRoasteryShipping(app,sqlite,adminOnly,ownerOnly);
registerTaxInvoices(app,sqlite,ownerOnly,services.credentials);
registerPurchaseLinks(app,sqlite,adminOnly);
const flow=registerBeanFlow(app,sqlite,adminOnly,ownerOnly,services);
sqlite.exec(`INSERT INTO suppliers(name,created_at) VALUES('별도 공급처',1),('클라리멘토',2);
  INSERT INTO roastery_members VALUES(101,2,1)`);
sqlite.prepare("INSERT INTO tax_invoice_profiles VALUES('production',?)").run(JSON.stringify(supplier));
sqlite.prepare(`INSERT INTO tax_invoice_drafts(id,environment,fingerprint,payload,created_at,state)
  VALUES('old','production','old',?,1,'issued')`).run(JSON.stringify({
    supplier,buyer:{...supplier,corpNum:corp,ceo:'정예시'},date:'2025-01-01',amount:1000,tax:100,
  }));
const product=(name:string,category:string,price:number)=>db.insert(products).values({
  name,category,price,costPrice:price/2,description:'',createdAt:1,
}).returning().get();
const bean=product('코튼 블렌드 1kg','blend',28000);
const silk=product('실크 블렌드 1kg','blend',32000);
const other=product('드립백 10개입','dripbag',12000);
function order(customerId:number,items:[typeof bean,number][]=[[bean,5]],note='문 앞에 놓아주세요.'){
  const body={items:items.map(([p,qty])=>({productId:p.id,name:p.name,category:p.category,qty,unitPrice:p.price,amount:p.price*qty})),note,quickRequest:false};
  const {quote}=confirmCustomerOrder(db,customerId,body,undefined,undefined,flow);
  const saved=confirmCustomerOrder(db,customerId,{...body,confirmationRevision:quote.revision},'DEMO-'+(++serial),undefined,flow);
  return saved.order!;
}
export {db,sqlite,storage,app,flow,services,remote,sms,soap,received,owner,manager,customer,order,bean,silk,other,supplier,corp};
