import {loadBundledTwQuotes} from "./market-data";
import {loadBundledMaterialEvents,loadBundledMaterialEventSummary} from "./material-events-data";
import {loadBundledRevenue} from "./revenue-data";
import {loadBundledValuations} from "./valuation-data";
import {loadBundledRevenueHistory} from "./revenue-history";
import {loadBundledQuarterlyMargins} from "./quarterly-financials";
import {loadBundledInstitutional10d} from "./institutional-data";
import {loadBundledBenchmarks} from "./benchmark";
import {loadBundledEtfCompositions} from "./etf-composition-data";
import {loadBundledStrategyOhlcv} from "./strategy-ohlcv-data";
import {loadTwPriceHistoryIndex,groupDecisionSymbols,loadDecisionHistoryGroup} from "./price-history-data";
import type {AppState} from "./types";
import {makeTracked,storeTracked,readTracked,type TrackedSeries} from "./tracked-analysis";
import {cacheMarketFreshness,shouldRejectStaleClosingCache} from "./market-data";
import {benchmarkById} from "./benchmark";
import {normalizeDecisionPoints,taipeiDate} from "./stock-decision";
import {resolveHeldTwSecurityKeys} from "./research-holdings";
const TTL=120_000;
export function createResearchLoader<T>(load:()=>Promise<T>,ttl=TTL){
 let entry:{at:number;promise:Promise<T>;pending:boolean}|null=null;
 return (force=false):Promise<T>=>{
  if(entry&&(entry.pending||(!force&&Date.now()-entry.at<ttl)))return entry.promise;
  const promise=Promise.resolve().then(load);
  entry={at:0,promise,pending:true};
  void promise.then(()=>{if(entry?.promise===promise){entry.pending=false;entry.at=Date.now();}},()=>{if(entry?.promise===promise)entry=null;});
  return promise;
 };
}
export const researchQuotes=createResearchLoader(loadBundledTwQuotes);
export const researchMaterialEvents=createResearchLoader(loadBundledMaterialEvents);
export const researchMaterialEventSummary=createResearchLoader(loadBundledMaterialEventSummary);
export const researchRevenue=createResearchLoader(loadBundledRevenue);
export const researchValuations=createResearchLoader(loadBundledValuations);
export const researchRevenueHistory=createResearchLoader(loadBundledRevenueHistory);
export const researchQuarterly=createResearchLoader(loadBundledQuarterlyMargins);
export const researchInstitutional=createResearchLoader(loadBundledInstitutional10d);
export const researchBenchmarks=createResearchLoader(loadBundledBenchmarks);
export const researchEtfs=createResearchLoader(loadBundledEtfCompositions);
export const researchStrategyOhlcv=createResearchLoader(loadBundledStrategyOhlcv);
export const researchHistoryIndex=createResearchLoader(loadTwPriceHistoryIndex);
export async function researchHistory(market:"TWSE"|"TPEx",symbol:string,signal?:AbortSignal){
 const index=await researchHistoryIndex();
 const group=await loadDecisionHistoryGroup([{market,code:symbol}],index,signal,true);
 const history=group.get(market+":"+symbol.trim().toUpperCase());
 if(!history)throw Error("此標的沒有同版本歷史行情");
 return history;
}
// Only download history for identities without an exact-generation snapshot.
export function pendingTrackedIdentities<T extends {market:"TWSE"|"TPEx";code:string}>(identities:readonly T[],saved:ReadonlyMap<string,Pick<TrackedSeries,"generation"|"asOf">>,generation:string,latest:Record<"TWSE"|"TPEx",string|null>):T[]{
 return identities.filter(x=>{const prior=saved.get(x.market+":"+x.code);return !prior||prior.generation!==generation||prior.asOf!==latest[x.market];});
}
export async function prewarmTrackedResearch(state:Pick<AppState,"holdings"|"watchlist">,signal:AbortSignal){
 if(!state.holdings.some(h=>h.market==="TW"&&h.type!=="cash")&&!(state.watchlist??[]).length)return;
 const [q,idx,bench]=await Promise.all([researchQuotes(),researchHistoryIndex(),researchBenchmarks()]);
 if(signal.aborted)return;
 const identities=q.quotes.map(x=>({market:x.market,code:x.code}));
 const keys=resolveHeldTwSecurityKeys(state.holdings,identities);
 for(const w of state.watchlist??[])keys.add(w.venue+":"+w.symbol.trim().toUpperCase());
 const candidates=identities.filter(x=>keys.has(x.market+":"+x.code));
 const latest=cacheMarketFreshness(q),bm=benchmarkById(bench,"TWSE:TAIEX-PRICE"),today=taipeiDate();
 const normalized=normalizeDecisionPoints(bm?.points.map(p=>[p.date,p.value] as const)??[],today);
 const calendar=normalized.points.map(p=>p[0]);
 const canSave=!q.offlineFallback&&!shouldRejectStaleClosingCache(q)&&!normalized.conflicts.length&&bm?.asOf===idx.endDate&&calendar.at(-1)===idx.endDate;
 if(!canSave||signal.aborted)return;
 const saved=new Map(readTracked().map(s=>[s.key,s]));
 const groups=groupDecisionSymbols(pendingTrackedIdentities(candidates,saved,idx.generatedAt,latest));
 for(let i=0;i<groups.length&&!signal.aborted;i+=3)await Promise.allSettled(groups.slice(i,i+3).map(async g=>{const loaded=await loadDecisionHistoryGroup(g,idx,signal,true);if(signal.aborted||!canSave)return;for(const h of loaded.values()){const key=h.market+":"+h.symbol,prior=saved.get(key);if(prior?.generation===h.generatedAt&&prior.asOf===latest[h.market])continue;const quotes=q.quotes.filter(x=>x.market===h.market&&x.code===h.symbol);const quote=quotes.length===1?quotes[0]:null;if(!quote||quote.date!==idx.endDate||quote.date!==latest[h.market])continue;const snapshot=makeTracked(h,calendar,quote.date,quote.close,idx.failed.filter(x=>x.market===h.market).map(x=>x.date));if(snapshot&&!signal.aborted)storeTracked(snapshot);}}));
 // Financials, revenue, valuation and ETF disclosures are loaded by their own views only.
}
