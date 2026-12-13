// One-time, read-only forecast evaluation. No HTTP handler, employee details or writes.
import { dayPlus, kstDay, kstStamp } from '@shared/staff-alerts';
import { beanForecast, type Count } from '../client/src/lib/beanForecast';
import { productionPlan } from '../client/src/lib/storeReview';

type Source = { prepare(sql:string): { all(...params:any[]):unknown[] } };
type Batch = Parameters<typeof productionPlan>[0][number];
type Inventory = Count & { productId:number };
const pause = () => new Promise<void>(resolve => setImmediate(resolve));
const days = (to:string,from:string) => (Date.parse(to)-Date.parse(from))/86400000;
const unique = <T>(list:T[]) => Array.from(new Set(list));
const score = () => {
  let n=0, adjusted=0, better=0, worse=0, baseline=0, deployed=0;
  return {
    add(actual:number, usual:number, chosen:number) {
      if (![actual,usual,chosen].every(Number.isFinite)) return;
      const a = Math.abs(actual-usual), b = Math.abs(actual-chosen);
      n++; baseline+=a; deployed+=b;
      if(usual!==chosen) adjusted++;
      if(b<a) better++;
      if(b>a) worse++;
    },
    result() {
      const mean=(sum:number)=>n>=4 ? Math.round(100*sum/n)/100 : null;
      return {n, adjusted, better, worse, originalMAE:mean(baseline), activeMAE:mean(deployed)};
    }
  };
};

async function desserts(db:Source,today:string) {
  // Only bring anonymous series keys, completion flags and counts into memory.
  const data=db.prepare(`SELECT
    DENSE_RANK() OVER (ORDER BY item_id,trim(item_name),trim(unit)) AS itemId,
    'series' AS itemName, CASE WHEN trim(unit)='개' THEN '개' ELSE 'other' END AS unit,
    prod_date AS prodDate,qty,discard_qty AS discardQty,
    CASE WHEN produced_at>0 OR length(produced_by_name)>0 THEN 1 ELSE NULL END AS producedAt,
    CASE WHEN discarded_at>0 OR length(discarded_by_name)>0 THEN 1 ELSE NULL END AS discardedAt,
    '' AS producedByName,'' AS discardedByName
    FROM dessert_logs WHERE prod_date>=? AND prod_date<? AND trim(item_name)<>'' AND trim(unit)<>''
    ORDER BY prod_date DESC LIMIT 20001`).all(dayPlus(today,-168),today) as Batch[];
  if (data.length>20000) return {limited:true};
  await pause();
  const seen=new Map<string,number>();
  const rowKey=(r:Batch)=>r.itemId+'|'+r.prodDate;
  for(const r of data) seen.set(rowKey(r),(seen.get(rowKey(r))??0)+1);
  const complete=data.filter(r=>r.producedAt && r.discardedAt && r.qty>0 && Number.isInteger(r.qty)
    && Number.isInteger(r.discardQty) && r.discardQty>=0 && r.discardQty<=r.qty && seen.get(rowKey(r))===1);
  const cutoff=dayPlus(today,-112);
  const current=data.filter(r=>r.prodDate>=cutoff);
  const paired=complete.filter(r=>r.prodDate>=cutoff);
  await pause();
  const trials=score();
  const byDay=new Map<string,Batch[]>();
  for (const row of complete) {
    if(!byDay.has(row.prodDate)) byDay.set(row.prodDate,[]);
    byDay.get(row.prodDate)!.push(row);
  }
  let candidates=0;
  // Step through the last eight completed weeks. Each forecast hides its own day and all later days.
  for (let i=56;i>0;i--) {
    const target=dayPlus(today,-i);
    const actual=(byDay.get(target)??[]).filter(r=>r.unit==='개');
    if (!actual.length) continue;
    candidates+=actual.length;
    const past=Array.from({length:16},(_,w)=>byDay.get(dayPlus(target,-7*(w+1)))??[]).flat();
    const start=dayPlus(target,-56);
    const plan=new Map(productionPlan(past,target,target).map(p=>[p.key,p.quantity]));
    for(const r of actual) {
      const prediction=plan.get(JSON.stringify([r.itemId,r.itemName,r.unit]));
      if (prediction==null) continue;
      const sorted=past.filter(p=>p.itemId===r.itemId && p.prodDate>=start)
        .map(p=>p.qty-p.discardQty).sort((a,b)=>a-b);
      const n=sorted.length;
      if(n>=3) trials.add(r.qty-r.discardQty,Math.round((sorted[(n-1)>>1]+sorted[n>>1])/2),prediction);
    }
    await pause();
  }
  const plans=[];
  for(const i of [0,1]) {
    await pause();
    const target=dayPlus(today,i);
    const p=productionPlan(current,today,target);
    plans.push({items:p.length,ready:p.filter(x=>x.quantity!==null).length,adjusted:p.filter(x=>x.adjusted).length,
      compared:p.filter(x=>x.review.count>=4).length,maxSameWeekday:Math.max(0,...p.map(x=>x.count))});
  }
  const start=dayPlus(today,-3);
  const recent=current.filter(r=>r.prodDate>=start && r.producedAt && r.qty>0);
  const valid=paired.filter(r=>r.prodDate>=start);
  const lastThree={days:unique(recent.map(r=>r.prodDate)).length,produced:recent.length,paired:valid.length,
    missing:recent.filter(r=>!r.discardedAt).length,confirmedZero:valid.filter(r=>r.discardQty===0).length};
  return {lastThree,records:current.length,days:unique(current.map(r=>r.prodDate)).length,
    produced:current.filter(r=>r.producedAt && r.qty>0).length,paired:paired.length,
    pairedDays:unique(paired.map(r=>r.prodDate)).length, missingDiscard:current.filter(r=>r.producedAt&&r.qty>0&&!r.discardedAt).length,
    candidates, ...trials.result(),plans};
}

async function beans(db:Source,today:string,asOfDay:string) {
  const rows=db.prepare(`SELECT l.product_id AS productId,l.tracked,l.grams,l.created_at AS createdAt
    FROM staff_bean_stock_logs l JOIN products p ON p.id=l.product_id
    JOIN product_categories c ON c.key=p.category
    WHERE c.is_bean=1 AND l.created_at>=? AND l.created_at<=? ORDER BY l.created_at DESC,l.id DESC LIMIT 10001`)
    .all(kstStamp(dayPlus(today,-73),'00:00'),Date.now()) as Inventory[];
  if(rows.length>10000) return {limited:true};
  const tracked=db.prepare(`SELECT s.product_id AS productId,s.grams FROM staff_bean_stock s
    JOIN products p ON p.id=s.product_id JOIN product_categories c ON c.key=p.category
    WHERE c.is_bean=1 AND s.tracked=1`).all() as Pick<Inventory,'productId'|'grams'>[];
  const trials=score();
  let ready=0,fresh=0,adjusted=0,allThreeDays=0,productDays=0;
  const byProduct = new Map<number,Inventory[]>();
  for(const r of rows) {
    if(!byProduct.has(r.productId)) byProduct.set(r.productId,[]);
    byProduct.get(r.productId)!.push(r);
  }
  for(const row of tracked) {
    const series=byProduct.get(row.productId)??[];
    const hist=series.slice(0,30);
    // Only the last entry for each local day counts. A cleared quantity is missing.
    const daily=new Map<string,Inventory>();
    for(const point of series) {
      const date=kstDay(point.createdAt);
      if(date<dayPlus(today,-3)) break;
      if(date<today && !daily.has(date)) daily.set(date,point);
    }
    const count=Array.from(daily.values()).filter(p=>p.tracked && p.grams!=null).length;
    if(count===3) allThreeDays++;
    productDays+=count;
    if(row.grams!=null && hist[0]?.tracked&&hist[0].grams===row.grams&&kstDay(hist[0].createdAt)>=dayPlus(today,-3)) fresh++;
    const f=beanForecast(hist,row.grams,asOfDay);
    if(f.date) ready++;
    if(f.adjusted) adjusted++;
  }
  for (const h of Array.from(byProduct.values())) {
    for(let i=0;i<h.length-1;i++) {
      const target=kstDay(h[i].createdAt);
      if(target>=today||target<dayPlus(today,-56)||(i && kstDay(h[i-1].createdAt)===target)) continue;
      let j=i+1;
      while(j<h.length && kstDay(h[j].createdAt)===target) j++;
      if(j===h.length) continue;
      const initial=h[j].grams,final=h[i].grams,asOf=kstDay(h[j].createdAt),gap=days(target,asOf);
      if(initial==null || final==null || final<=0 || gap>3) continue;
      if(h.slice(i,j+1).some((r,k)=>!r.tracked||r.grams==null||(k>0 && r.grams<h[i+k-1].grams!))) continue;
      const history=h.slice(j,j+30), f=beanForecast(history,initial,asOf);
      if(!f.rate) continue;
      let previous=initial,oldest=initial,elapsed=0;
      for (const point of history) {
        const span=days(asOf,kstDay(point.createdAt));
        if(!point.tracked||point.grams==null||point.grams<previous||span>14) break;
        previous=point.grams;
        if(span>elapsed){oldest=previous;elapsed=span}
      }
      const base=(oldest-initial)/elapsed;
      if(base>0 && Math.ceil(initial/base)<=90) trials.add((initial-final)/gap,base,f.rate);
    }
    await pause();
  }
  return {tracked:tracked.length,allThreeDays,productDays,fresh,ready,activeAdjusted:adjusted,loggedDays:unique(rows.filter(x=>x.tracked && x.grams!=null &&
    kstDay(x.createdAt)>=dayPlus(today,-14)).map(x=>kstDay(x.createdAt))).length,...trials.result()};
}

export async function evaluateForecasts(db:Source, today:string, asOfDay=today) {
  const dessert=await desserts(db,today);
  await pause();
  return {dessert,coffee:await beans(db,today,asOfDay)};
}

// Runs on the existing production process only. A restart after the window cannot replay it.
let scheduled=false;
export function scheduleForecastCheck(db:Source) {
  if(scheduled || process.env.NODE_ENV!=="production" || !process.env.RAILWAY_DEPLOYMENT_ID
      || process.env.RAILWAY_ENVIRONMENT_NAME!=="production") return;
  const due=Date.parse("2026-12-16T22:15:00+09:00");
  const delay=due-Date.now();
  if(delay<=0 || delay>2147483647) return;
  scheduled=true;
  const tag="[forecast-check-20261216]";
  setTimeout(()=>{
    if(Date.now()>due+15*60000) {
      console.log(tag+" expired");
      return;
    }
    // Include the 16th in the completed-day sample. Forecast availability is as of closing.
    void evaluateForecasts(db,"2026-12-17","2026-12-16")
      .then(result=>console.log(tag+" "+JSON.stringify(result)))
      .catch(()=>console.log(tag+" unavailable"));
  },delay).unref();
  console.log(tag+" scheduled");
}
