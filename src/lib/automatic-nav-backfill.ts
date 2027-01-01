import type {AppState,Holding,NetWorthSnapshot} from "./types";
import {localDateKey,withTodaySnapshot} from "./calc";
import {validDate} from "./stock-decision";
import {reverseInventoryAtClose} from "./historical-nav-preview";
import {unsettledTaiwanTrades} from "./settlement-links";
import {applyTwQuotes,shouldRejectStaleClosingCache,type TwQuoteCache} from "./market-data";
import type {TwPriceHistoryIndex,TwPriceHistorySeries} from "./price-history-data";
import {isScheduledTaiwanStockClosure} from "./tw-scheduled-market-closures";

const DAY=86400000,LOOKBACK=90;
const keyDate=(n:number)=>new Date(n).toISOString().slice(0,10);
const ms=(d:string)=>Date.parse(d+"T00:00:00Z");
// Exact, deterministic inventory evidence; price movements alone do not invalidate it.
export function inventoryKey(holdings:readonly Holding[]){
 const entries=holdings.filter(h=>h.type!=="cash"||h.price!==0).map(h=>[h.id,h.market,h.symbol.trim().toUpperCase(),h.type,h.currency,h.account??"",h.quantity,h.type==="cash"?h.price:h.averageCost]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
 return JSON.stringify(entries);
}
// A zero-balance cash account adds no economic position; normalize older checkpoint keys too.
function normalizedCheckpoint(key:string){try{const rows=JSON.parse(key);if(!Array.isArray(rows))return key;return JSON.stringify(rows.filter(r=>!(Array.isArray(r)&&r[3]==="cash"&&r[7]===0)));}catch{return key;}}
export function withInventoryCheckpoint(state:AppState,date=new Date()):AppState{
 const next=withTodaySnapshot(state,date);
 if(next.dataMode==="demo"||!next.holdings.length)return next;
 const today=localDateKey(date),key=inventoryKey(next.holdings),cutoff=keyDate(ms(today)-LOOKBACK*DAY);
 return {...next,snapshots:next.snapshots.map(s=>{
  if(s.date===today&&key.length<=8192){
   const provisional=next.holdings.every(h=>h.market==="TW"&&h.currency==="TWD")&&next.holdings.some(h=>h.type!=="cash"&&(h.priceAsOf!==today||(h.priceSource!=="TWSE"&&h.priceSource!=="TPEx")));
   return {...s,inventoryKey:key,...(provisional?{provisional:true as const}:{})};
  }
  if(s.inventoryKey&&s.date<cutoff){const {inventoryKey:_,...rest}=s;void _;return rest;}
  return s;
 })};
}
export function missingNavDates(state:AppState,today:string){
 if(state.dataMode==="demo"||!state.holdings.length||!validDate(today))return [];
 const dates=state.snapshots.filter(s=>validDate(s.date)&&s.date<today).map(s=>s.date).sort();
 if(!dates.length)return [];
 const existing=new Set(dates),first=Math.max(ms(dates[0]!),ms(today)-LOOKBACK*DAY);
 const provisional=new Set(state.snapshots.filter(s=>s.date<today&&s.provisional===true&&s.inventoryKey&&s.origin!=="reconstructed").map(s=>s.date));
 const result:string[]=[];
 for(let t=first;t<ms(today);t+=DAY){const d=keyDate(t);if(!existing.has(d)||provisional.has(d))result.push(d);}
 return result;
}
type Job={date:string;holdings:Holding[];usdTwd:number;pendingSettlementTwd?:number};
export type NavReviewJob=Job&{reason:string};
export type NavValuationLine={symbol:string;name:string;market:string;quantity:number;close:number;value:number};
export type NavReview={row:NetWorthSnapshot;lines:NavValuationLine[];reason:string};
export function planNavBackfill(state:AppState,today:string,confirmLegacy=false){
 const jobs:Job[]=[],reviewJobs:NavReviewJob[]=[],legacy:string[]=[],blocked:{date:string;reason:string}[]=[];
 const snapshots=state.snapshots.filter(s=>validDate(s.date)).sort((a,b)=>a.date.localeCompare(b.date));
 const memo=new Map<string,ReturnType<typeof reverseInventoryAtClose>>();
 const inventoryAt=(date:string)=>{const old=memo.get(date);if(old)return old;const r=reverseInventoryAtClose(state,date,today);memo.set(date,r);return r;};
 for(const date of missingNavDates(state,today)){

  const prior=snapshots.filter(s=>s.date<date);
  const anchor=snapshots.filter(s=>s.date<=date&&s.inventoryKey&&s.inventoryBasis!=="confirmed_inventory").at(-1);
  try{
   const {holdings}=inventoryAt(date);
   if(holdings.some(h=>h.market!=="TW"||h.currency!=="TWD"))throw Error("含外幣或海外資產，尚不能完整回推");
   const pendingSettlementTwd=unsettledTaiwanTrades(state.activities,date).reduce((sum,a)=>sum+a.settlement!.deltaTwd,0);
   const job={date,holdings,usdTwd:prior.at(-1)?.usdTwd??state.usdTwd,pendingSettlementTwd};
   if(!anchor&&!confirmLegacy){legacy.push(date);reviewJobs.push({...job,reason:"舊快照缺少庫存核對紀錄"});continue;}
   if(anchor){let matched=false;try{matched=inventoryKey(inventoryAt(anchor.date).holdings)===normalizedCheckpoint(anchor.inventoryKey!);}catch{/* earlier evidence may be incomplete; the requested day was independently reversed above */}
    if(!matched){const reason="庫存與先前紀錄不符，可能存在未記帳異動";blocked.push({date,reason});reviewJobs.push({...job,reason});continue;}}
   jobs.push(job);
  }catch(e){blocked.push({date,reason:e instanceof Error?e.message:"庫存紀錄不足"});}
 }
 return {jobs,legacy,blocked,reviewJobs};
}
type Identity={market:"TWSE"|"TPEx";code:string};
export function holdingIdentity(h:Holding,quotes:TwQuoteCache["quotes"]):Identity|null{
 if(h.type==="cash")return null;
 const code=h.symbol.trim().toUpperCase();
 if(h.priceSource==="TWSE"||h.priceSource==="TPEx")return {market:h.priceSource,code};
 const venues=[...new Set(quotes.filter(q=>q.code.trim().toUpperCase()===code).map(q=>q.market))];
 if(venues.length!==1)throw Error(h.symbol+" 無唯一官方市場");
 return {market:venues[0]!,code};
}
export type NavPriceData={quotes:TwQuoteCache["quotes"];index:Pick<TwPriceHistoryIndex,"generatedAt"|"failed">|null;series:ReadonlyMap<string,TwPriceHistorySeries>};
class MissingOfficialClose extends Error{}
function officialClose(id:Identity,date:string,data:NavPriceData){
 const rows=data.quotes.filter(q=>q.market===id.market&&q.code.trim().toUpperCase()===id.code&&q.date===date);
 if(rows.length>1)throw Error(id.code+" 同日行情重複");
 const q=rows[0]?.close;
 const s=data.series.get(id.market+":"+id.code);
 const hist=s&&data.index&&s.generatedAt===data.index.generatedAt&&s.market===id.market&&s.symbol===id.code&&!data.index.failed.some(f=>f.market===id.market&&f.date===date)?[...new Set(s.points.filter(p=>p[0]===date).map(p=>p[1]))]:[];
 if(hist.length>1||(q!==undefined&&hist.length&&q!==hist[0]))throw Error(id.code+" 同日官方行情不一致");
 const close=q??hist[0];
 if(close===undefined)throw new MissingOfficialClose(id.code+" 缺 "+date+" 官方收盤價");
 if(!Number.isFinite(close)||close<=0)throw Error(id.code+" 官方收盤價無效");
 return close;
}
export function reconstructDailyNavDetail(job:Job,data:NavPriceData):{row:NetWorthSnapshot;lines:NavValuationLine[]}{
 // Exact same-day closes first. Carry only across consecutive confirmed non-trading days.
 const value=(priceDate:string)=>{
  let total=0,cost=0;const lines:NavValuationLine[]=[];
  for(const h of job.holdings){
   if(h.currency!=="TWD"||h.market!=="TW")throw Error("不支援外幣估值");
   const id=holdingIdentity(h,data.quotes),close=id?officialClose(id,priceDate,data):h.price;
   const v=h.quantity*close;
   total+=v;cost+=id?h.quantity*h.averageCost:v;
   lines.push({symbol:h.symbol,name:h.name,market:id?.market??"TWD 現金",quantity:h.quantity,close,value:v});
  }
  if(!Number.isFinite(total)||!Number.isFinite(cost)||total<0||cost<0)throw Error("資產估值無效");
  const offset=job.pendingSettlementTwd??0;
  if(!Number.isFinite(offset)||!Number.isFinite(total+offset)||!Number.isFinite(cost+offset))throw Error("歷史交割估值無效");
  total+=offset;cost+=offset;
  if(offset!==0)lines.push({symbol:"SETTLEMENT",name:"待交割淨額",market:"TWD 待交割",quantity:1,close:offset,value:offset});
  return {row:{date:job.date,total,cost,gain:total-cost,usdTwd:job.usdTwd,origin:"reconstructed" as const,priceDate,...(offset!==0?{pendingSettlementTwd:offset}:{})},lines};
 };
 try{return value(job.date);}catch(e){
  if(!(e instanceof MissingOfficialClose)||!isScheduledTaiwanStockClosure(job.date))throw e;
  let candidate=job.date;
  for(let i=0;i<14;i++){
   if(!isScheduledTaiwanStockClosure(candidate))return value(candidate);
   // Any observed official quote or historical point on a presumed closure
   // contradicts the carry assumption, even for a different security.
   if(data.quotes.some(q=>q.date===candidate)||[...data.series.values()].some(s=>s.points.some(p=>p[0]===candidate)))throw Error(candidate+" 休市日與官方行情不一致");
   candidate=keyDate(ms(candidate)-DAY);
  }
  throw e;
 }
}
export function reconstructDailyNav(job:Job,data:NavPriceData):NetWorthSnapshot{return reconstructDailyNavDetail(job,data).row;}
export function syncCurrentTaiwanCloses(state:AppState,cache:TwQuoteCache|null,now=new Date()){
 const eligible=state.holdings.filter(h=>h.market==="TW"&&h.type!=="cash"&&h.priceSource!=="manual");
 const manual=state.holdings.filter(h=>h.market==="TW"&&h.type!=="cash"&&h.priceSource==="manual").length;
 if(state.dataMode==="demo"||!eligible.length)return {state,updated:0,warning:manual?"手動價格未自動覆寫；可至資產頁同步資料。":""};
 if(!cache||cache.offlineFallback||!Number.isFinite(Date.parse(cache.generatedAt))||shouldRejectStaleClosingCache(cache,now))return {state,updated:0,warning:"最新官方收盤行情尚未取得，保留原估值。"};
 const r=applyTwQuotes(eligible,cache,now),byId=new Map(r.holdings.map(h=>[h.id,h]));
 const warning=[r.matched<eligible.length?"部分持股未能安全匹配官方行情。":"",manual?"手動價格未自動覆寫。":""].filter(Boolean).join(" ");
 return {state:r.updated?{...state,holdings:state.holdings.map(h=>byId.get(h.id)??h)}:state,updated:r.updated,warning};
}
export async function fetchDailyNavBackfill(state:AppState,today:string,confirmLegacy:boolean,signal:AbortSignal,suppliedQuotes?:TwQuoteCache|null,forceHistory=false){
 const plan=planNavBackfill(state,today,confirmLegacy),rows:NetWorthSnapshot[]=[],review:NavReview[]=[],details:NavReview[]=[],blocked=[...plan.blocked];
 const allJobs=[...plan.jobs,...plan.reviewJobs];
 if(!allJobs.length)return {rows,legacy:plan.legacy,blocked,review,details};
 const [{researchQuotes,researchHistoryIndex},{groupDecisionSymbols,loadDecisionHistoryGroup}]=await Promise.all([import("./research-data"),import("./price-history-data")]);
 const [qr,ir]=await Promise.allSettled([suppliedQuotes===undefined?researchQuotes():Promise.resolve(suppliedQuotes),researchHistoryIndex(forceHistory)]);
 const quotes=qr.status==="fulfilled"?qr.value?.quotes??[]:[],index=ir.status==="fulfilled"?ir.value:null;
 const identities=new Map<string,Identity>();
 for(const job of allJobs)for(const h of job.holdings){try{const id=holdingIdentity(h,quotes);if(id)identities.set(id.market+":"+id.code,id);}catch{/* record per-day failure below */}}
 const series=new Map<string,TwPriceHistorySeries>();
 if(index)for(const group of groupDecisionSymbols([...identities.values()])){
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  try{for(const [k,v] of await loadDecisionHistoryGroup(group,index,signal,true))series.set(k,v);}catch{/* exact quote cache can still cover latest day */}
 }
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 for(const job of plan.jobs){
  try{const detail=reconstructDailyNavDetail(job,{quotes,index,series});rows.push(detail.row);details.push({...detail,reason:"已核對庫存"});}
  catch(e){blocked.push({date:job.date,reason:e instanceof Error?e.message:"缺少官方行情"});}
 }
 for(const job of plan.reviewJobs){try{const detail=reconstructDailyNavDetail(job,{quotes,index,series});review.push({...detail,row:{...detail.row,inventoryBasis:"confirmed_inventory"},reason:job.reason});}catch(e){blocked.push({date:job.date,reason:e instanceof Error?e.message:"缺少官方行情"});}}
 return {rows,legacy:plan.legacy,blocked,review,details};
}
export function appendReconstructedNav(state:AppState,rows:readonly NetWorthSnapshot[],today:string){
 const byDate=new Map(state.snapshots.map(s=>[s.date,s]));
 let count=0;
 for(const row of rows){
  if(!validDate(row.date)||row.date>=today||row.origin!=="reconstructed")continue;
  const old=byDate.get(row.date);
  if(old){
   if(old.origin==="reconstructed"||old.provisional!==true||!old.inventoryKey)continue;
   byDate.set(row.date,{...row,inventoryKey:old.inventoryKey,observed:{total:old.total,cost:old.cost,gain:old.gain,usdTwd:old.usdTwd}});count++;continue;
  }
  if(byDate.size>=1825)continue;
  byDate.set(row.date,row);count++;
 }
 return count?{...state,snapshots:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date))}:state;
}
