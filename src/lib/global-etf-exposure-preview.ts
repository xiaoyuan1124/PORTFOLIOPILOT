import type {AppState,EtfComposition} from "./types";
import {analyzeGlobalDisclosure,taiwanIdentityIndex,type ResearchDisclosure,type TaiwanIdentity,type EtfResearchMarket} from "./global-etf-identity";
import {holdingValueTwd} from "./calc";
import {calculateEtfLookThrough} from "./etf-lookthrough";
import {selectEffectiveEtfCompositions} from "./etf-composition-catalog";
import {validDate} from "./stock-decision";
import {currentReviewedUsMatches} from "./reviewed-us-fund-evidence";

type OfficialDisclosure=ResearchDisclosure&{url:string};
type SourceStatus={symbol:string;status:"ok"|"stale"|"error";asOf?:string};
const normalized=(s:string)=>s.trim().toUpperCase();
/** A separate, read-only estimate. Never writes state, overrides imported
 * compositions, or promotes overseas issuer tags to verified securities. */
export function previewAdditionalEtfExposure(state:AppState,history:readonly OfficialDisclosure[],sources:readonly SourceStatus[],quotes:readonly TaiwanIdentity[],today:string){
 const index=taiwanIdentityIndex(quotes);
 const local=selectEffectiveEtfCompositions(state.etfCompositions,today);
 const existing=new Set(local.map(c=>c.etfMarket+":"+normalized(c.etfSymbol)));
 const missing=[...new Set(state.holdings.filter(h=>h.type==="etf"&&h.market==="TW"&&h.quantity>0&&!existing.has("TW:"+normalized(h.symbol))).map(h=>normalized(h.symbol)))];
 const supplemental:EtfComposition[]=[];
 const skipped:{symbol:string;reason:string}[]=[];
 const marketEstimates:{symbol:string;asOf:string;valueTwd:number;rows:{market:EtfResearchMarket|"not_disclosed";weightPct:number;valueTwd:number}[]}[]=[];
 for(const symbol of missing){
  const statuses=sources.filter(s=>normalized(s.symbol)===symbol);
  if(statuses.length!==1||statuses[0]?.status!=="ok"){skipped.push({symbol,reason:"官方來源未確認成功"});continue;}
  const snapshots=history.filter(s=>normalized(s.symbol)===symbol&&validDate(s.asOf)&&s.asOf<=today).sort((a,b)=>b.asOf.localeCompare(a.asOf));
  const latest=snapshots[0];
  if(!latest||snapshots.filter(s=>s.asOf===latest.asOf).length!==1){skipped.push({symbol,reason:"缺少唯一有效快照"});continue;}
  if(statuses[0]?.asOf&&statuses[0].asOf!==latest.asOf){skipped.push({symbol,reason:"官方來源日期與快照不一致"});continue;}
  const age=(Date.parse(today+"T00:00:00Z")-Date.parse(latest.asOf+"T00:00:00Z"))/86400000;
  if(!validDate(today)||!Number.isFinite(age)||age<0||age>7){skipped.push({symbol,reason:"官方補充快照超過七天或日期異常"});continue;}
  const analysis=analyzeGlobalDisclosure(latest,index);
  if(!analysis){skipped.push({symbol,reason:"非有效基金股票資產"});continue;}
  const valueTwd=state.holdings.filter(h=>h.market==="TW"&&h.type==="etf"&&h.quantity>0&&normalized(h.symbol)===symbol).reduce((n,h)=>n+holdingValueTwd(h,state.usdTwd),0);
  if(Number.isFinite(valueTwd)&&valueTwd>0){
   const rows=analysis.marketWeights.map(row=>({market:row.market,weightPct:row.weightPct,valueTwd:valueTwd*row.weightPct/100}));
   marketEstimates.push({symbol,asOf:latest.asOf,valueTwd,rows:[...rows,{market:"not_disclosed",weightPct:analysis.unreportedWeightPct,valueTwd:valueTwd*analysis.unreportedWeightPct/100}]});
  }
  const us=currentReviewedUsMatches(latest,statuses[0]?.asOf,today);
  if(analysis.verifiedWeightPct<=0&&!us.length){skipped.push({symbol,reason:"無可配對台股或當期審查美股"});continue;}
  supplemental.push({id:"preview:TW:"+symbol,etfMarket:"TW",etfSymbol:symbol,etfName:latest.name,asOf:latest.asOf,sourceName:latest.issuer+(us.length?"＋SEC 普通股申報佐證（限當期快照估算）":""),sourceUrl:latest.url,sourceType:"official_issuer",constituents:[...analysis.rows.filter(row=>row.identity.market==="TW"&&row.identity.key&&row.weightPct>0).map(row=>({market:"TW",symbol:row.identity.symbol,name:row.name,weightPct:row.weightPct,sector:"未分類"} as const)),...us.map(row=>({market:"US",symbol:row.ticker,name:row.name,weightPct:row.weightPct,sector:"未分類"} as const))]});
 }
 const before=calculateEtfLookThrough(state.holdings,local,state.usdTwd,today);
 const after=supplemental.length?calculateEtfLookThrough(state.holdings,[...local,...supplemental],state.usdTwd,today):before;
 const prior=new Map(before.exposures.map(row=>[row.market+":"+row.symbol,row]));
 const rows=after.exposures.flatMap(row=>{
  const old=prior.get(row.market+":"+row.symbol);
  const additionalValueTwd=row.implicitValueTwd-(old?.implicitValueTwd??0);
  return additionalValueTwd>0.000001?[{...row,additionalValueTwd}]:[];
 }).sort((a,b)=>b.totalValueTwd-a.totalValueTwd||a.symbol.localeCompare(b.symbol));
 const funds=supplemental.map(c=>{
  const lots=after.etfs.filter(e=>e.market==="TW"&&normalized(e.symbol)===c.etfSymbol);
  return {symbol:c.etfSymbol,asOf:c.asOf,sourceName:c.sourceName,sourceUrl:c.sourceUrl,weightPct:c.constituents.reduce((n,r)=>n+r.weightPct,0),twWeightPct:c.constituents.filter(r=>r.market==="TW").reduce((n,r)=>n+r.weightPct,0),reviewedUsWeightPct:c.constituents.filter(r=>r.market==="US").reduce((n,r)=>n+r.weightPct,0),coveredValueTwd:lots.reduce((n,e)=>n+e.coveredValueTwd,0),valueTwd:lots.reduce((n,e)=>n+e.valueTwd,0)};
 });
 return {before,after,rows,funds,skipped,supplemental,marketEstimates};
}
