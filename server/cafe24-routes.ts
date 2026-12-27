import {createReviewAlerts} from './review-alerts';
import {createOrderActionStore,OrderActionError} from './online-order-actions';
import type {Express,RequestHandler,Request,Response} from 'express';
import type Database from 'better-sqlite3';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {createShopCare} from './shop-care';
import {fromAdmin} from './sites';
import {HQ_ORIGIN} from '../shared/sites';
import {cafe24Config,Cafe24Error,createCafe24Client,type Cafe24Config} from './cafe24-client';
declare module 'express-session' {
 interface SessionData {cafe24OAuth?:{state:string;expires:number;userId:number;mallId:string;reviews?:boolean;care?:boolean};}
}
export function registerCafe24Routes(app:Express,db:Database.Database,admin:RequestHandler,owner:RequestHandler,options?:{config:Cafe24Config|null;fetcher?:typeof fetch;now?:()=>number}){
 let config:Cafe24Config|null=null,invalid='';
 try{config=options?options.config:cafe24Config();}catch(e){invalid=e instanceof Cafe24Error?e.message:'카페24 서버 연결 설정을 확인해 주세요.';}
 const now=options?.now||Date.now;
 const actions=createOrderActionStore(db);
 const client=createCafe24Client(db,config,options?.fetcher,now);
 const care=createShopCare(db,client,config?new URL(config.redirectUri).origin:'',now);
 const prefix='/api/admin/cafe24';
 const reviews=createReviewAlerts(db,`${config?.mallId||'unconfigured'}:${config?.shopNo||1}:4`,()=>client.reviewSignals(),now);
 const safe=(fn:(req:Request,res:Response)=>Promise<unknown>|unknown):RequestHandler=>async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  try{await fn(req,res);}catch(e){
   if(e instanceof OrderActionError){res.status(e.status).json({message:e.message});return;}if(e instanceof z.ZodError){res.status(400).json({code:'invalid_input',message:'기간(최대 90일), 주문번호, 페이지를 확인해 주세요.'});return;}
   if(e instanceof Cafe24Error){res.status(e.status).json({code:e.code,message:e.message});return;}
   res.status(500).json({code:'internal',message:'자사몰 주문 조회를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.'});
  }
 };
 const hqStates=new Map<string,number>();
 const saveSession=(req:Request)=>new Promise<void>((resolve,reject)=>req.session.save(e=>e?reject(e):resolve()));
 app.get(prefix+'/status',admin,safe((_req,res)=>res.json(invalid?{state:'error',mallId:'',shopNo:1,message:invalid}:client.status())));
 app.post(prefix+'/connect',owner,safe(async(req,res)=>{
  if(!config)throw new Cafe24Error('not_configured','카페24 앱 등록과 서버 연결 설정을 먼저 완료해 주세요.',503);
  // A credential-bearing connection can only be started from our own admin UI.
  if(!fromAdmin(req,new URL(config.redirectUri).origin))throw new Cafe24Error('origin','관리자 화면에서 연결을 시작해 주세요.',403);
  const state=randomBytes(32).toString('hex');
  req.session.cafe24OAuth={state,expires:now()+10*60000,userId:req.session.userId!,mallId:config.mallId,reviews:req.body?.reviews===true,care:req.body?.care===true};
  if(req.get('Origin')===HQ_ORIGIN){hqStates.forEach((t,k)=>{if(t<now())hqStates.delete(k);});hqStates.set(state,now()+10*60000);}
  await saveSession(req);res.json({url:client.authorizeUrl(state,req.body?.write===true,req.body?.reviews===true,req.body?.care===true)});
 }));
 // 카페24에 등록한 돌아올 주소는 도매 하나다. 본사에서 시작한 연결은 로그인과 확인값이 있는 본사로 넘긴다.
 const toHq:RequestHandler=(req,res,next)=>{
  const state=String(req.query.state??''),until=hqStates.get(state);
  if(until===undefined||req.get('host')===new URL(HQ_ORIGIN).host)return next();
  hqStates.delete(state);
  if(until<now())return next();
  res.redirect(HQ_ORIGIN+req.originalUrl);
 };
 app.get(prefix+'/callback',toHq,owner,safe(async(req,res)=>{
  const state=typeof req.query.state==='string'?req.query.state:'';
  const saved=req.session.cafe24OAuth;
  if(!/^[a-f0-9]{64}$/.test(state)||!saved||saved.expires<now()||saved.userId!==req.session.userId||saved.mallId!==config?.mallId||state.length!==saved.state.length||!timingSafeEqual(Buffer.from(state),Buffer.from(saved.state)))
   throw new Cafe24Error('oauth_state','연결 확인 시간이 지났거나 요청이 일치하지 않습니다. 관리자에서 다시 연결해 주세요.',400);
  delete req.session.cafe24OAuth;await saveSession(req);
  const back=saved.care?'#/admin/shop-care':saved.reviews?'#/admin/review-alerts':'#/admin/cafe24-orders';
  if(req.query.error){res.redirect('/?cafe24_connection_error='+(['invalid_scope','access_denied'].includes(String(req.query.error))?String(req.query.error):'failed')+back);return;}
  const code=z.string().min(1).max(2048).parse(req.query.code);
  await client.exchange(code);
  res.redirect('/'+back);
 }));
 app.get(prefix+'/reviews/summary',admin,safe(async(_req,res)=>{
  const connection=client.status();
  if(connection.state!=='connected'||!connection.canReadReviews){res.json({state:connection.state==='connected'?'permission_required':'unavailable',unread:0,through:0,checkedAt:null,initializedAt:null,latestAt:null,message:connection.state==='connected'?'카페24 게시판 읽기 권한 연결이 필요합니다.':connection.message});return;}
  res.json(await reviews.refresh());
 }));
 app.post(prefix+'/reviews/acknowledge',admin,safe((req,res)=>{
  if(!config||!fromAdmin(req,new URL(config.redirectUri).origin))throw new Cafe24Error('origin','관리자 화면에서 확인해 주세요.',403);
  const through=z.number().int().nonnegative().parse(req.body?.through);
  if(through>reviews.status().through)throw new Cafe24Error('invalid_input','새 리뷰를 다시 조회해 주세요.',400);
  res.json(reviews.acknowledge(through));
 }));
 app.get(prefix+'/care',owner,safe(async(_req,res)=>res.json(await care.status())));
 app.post(prefix+'/care/:key',owner,safe(async(req,res)=>{
  if(!config||!fromAdmin(req,new URL(config.redirectUri).origin))throw new Cafe24Error('origin','관리자 화면에서 눌러 주세요.',403);
  res.json(await care.run(req.params.key,req.body?.action));
 }));
 app.get(prefix+'/orders',admin,safe(async(req,res)=>res.json(await client.list(req.query))));
 app.get(prefix+'/orders/:id/history',admin,safe((r,s)=>s.json(actions.history('cafe24',String(r.params.id)))));
 app.post(prefix+'/orders/:id/action',admin,safe(async(r,s)=>s.json(await actions.run(r,'cafe24',String(r.params.id),()=>client.action(r.params.id,r.body)))));
 app.get(prefix+'/orders/:id',admin,safe(async(req,res)=>res.json(await client.detail(req.params.id))));
 return client;
}
