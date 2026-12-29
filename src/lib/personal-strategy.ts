import { holdingValueTwd } from "./calc";
import { calculatePortfolioRisk, type RiskSlice } from "./portfolio-risk";
import type { AppState, EtfComposition, Holding } from "./types";
import type { PersonalStrategy } from "./personal-strategy-schema";
import type { TwPriceHistorySeries } from "./price-history-data";
import { normalizeDecisionPoints } from "./stock-decision";
export const personalHoldingKey = (h: Pick<Holding,"market"|"symbol">) => h.market+":"+h.symbol.trim().toUpperCase();
const epsilon = 1e-7;
// This is a conservative data-quality heuristic, not an adjustment or a
// statement that corporate actions below this threshold are harmless.
export function hasExtremeRawGap(values:readonly number[]){
 return values.some((v,i)=>i>0&&Math.abs(v/values[i-1]!-1)>0.3);
}
// Align common exact aliases from the app's holding labels and TWSE
// official industry vocabulary. Do not infer broad sectors from tickers.
export function canonicalStrategySector(value:string){
 const key=value.trim().toLowerCase();
 const aliases:Record<string,string>={"半導體業":"半導體","ic設計":"半導體","semiconductors":"半導體","半導體製造":"半導體","電子零組件業":"電子零組件","pcb":"電子零組件","金融保險業":"金融","金融保險":"金融","生技醫療業":"生技醫療","通信網路業":"通信網路","電腦及週邊設備業":"電腦及週邊設備","資訊服務業":"資訊服務","航運業":"航運","光電業":"光電","電子通路業":"電子通路","未知":"未分類","unknown":"未分類","n/a":"未分類","":"未分類"};
 return Object.hasOwn(aliases,key)?aliases[key]!:value.trim();
}
export function groupStrategySectors(exposures:readonly RiskSlice[]){
 const totals=new Map<string,number>();
 for(const row of exposures){const key=canonicalStrategySector(row.label);totals.set(key,(totals.get(key)??0)+row.valueTwd);}
 return [...totals].map(([key,valueTwd])=>({key,label:key,valueTwd})).sort((a,b)=>b.valueTwd-a.valueTwd);
}
export function assessPersonalPortfolio(state: AppState, s: PersonalStrategy, compositions: EtfComposition[] = state.etfCompositions) {
  const value = (h:Holding) => holdingValueTwd(h,state.usdTwd);
  const total = state.holdings.reduce((sum,h)=>sum+value(h),0);
  const pct = (n:number) => total>0 ? n/total*100 : 0;
  const coreKeys = new Set(s.coreSymbols);
  const positions = new Map<string,{key:string;name:string;valueTwd:number;role:"core"|"satellite";type:Holding["type"]}>();
  let core=0,satellite=0,cash=0;
  const satelliteHoldings:Holding[]=[];
  for(const h of state.holdings) {
    const n=value(h);
    if(h.type==="cash"){cash+=n;continue;}
    const key=personalHoldingKey(h);
    const role=coreKeys.has(key)?"core":"satellite";
    if(role==="core")core+=n;else{satellite+=n;satelliteHoldings.push(h);}
    const old=positions.get(key);
    positions.set(key,{key,name:h.name,valueTwd:(old?.valueTwd??0)+n,role,type:h.type});
  }
  const rows=[...positions.values()].map(p=>({...p,pct:pct(p.valueTwd),overLimit:p.role==="satellite"&&pct(p.valueTwd)>s.positionMaxPct+epsilon})).sort((a,b)=>b.valueTwd-a.valueTwd);
  const satelliteRisk=calculatePortfolioRisk(satelliteHoldings,compositions,state.usdTwd);
  const groupedSectors=groupStrategySectors(satelliteRisk.sectorExposures);
  const sectors=groupedSectors.filter(x=>x.label!=="未分類").map(x=>({...x,pct:pct(x.valueTwd),overLimit:pct(x.valueTwd)>s.sectorMaxPct+epsilon}));
  const unknownSectorValue=satelliteRisk.unresolvedEtfValueTwd+groupedSectors.filter(x=>x.label==="未分類").reduce((sum,x)=>sum+x.valueTwd,0);
  const coreGap=Math.max(0,total*s.coreTargetPct/100-core);
  const satelliteExcess=Math.max(0,satellite-total*s.satelliteMaxPct/100);
  const coreBelow=total>0&&pct(core)+epsilon<s.coreTargetPct;
  const satelliteOver=total>0&&pct(satellite)>s.satelliteMaxPct+epsilon;
  const breaches=rows.filter(p=>p.overLimit).length+sectors.filter(p=>p.overLimit).length;
  const direction:"empty"|"reduce"|"core"|"verify"|"review"=total<=0?"empty":satelliteOver||breaches>0?"reduce":coreBelow?"core":unknownSectorValue>epsilon?"verify":"review";
  // The denominator is recorded gross holdings (including any recorded cash),
  // not inferred cash or an automatically generated order budget.
  return {total,core,satellite,cash,corePct:pct(core),satellitePct:pct(satellite),cashPct:pct(cash),coreGap,satelliteExcess,coreBelow,satelliteOver,rows,sectors,unknownSectorPct:pct(unknownSectorValue),direction,missingPrice:state.holdings.some(h=>h.type!=="cash"&&h.price<=0),untrackedSettlement:state.activities.some(a=>a.settlement?.status==="untracked")};
}
export type CoachCandidate = {
  market:"TWSE"|"TPEx"; code:string; name:string; industry:string;
  asOf:string; latestQuoteDate:string; quoteClose:number|null; pe:number|null;
  revenueYoy:number|null; revenuePeriod:string|null;
};
export type CoachResult = CoachCandidate & {
  status:"match"|"miss"|"missing"; reasons:string[]; close:number|null; drawdownPct:number|null;
  ma20:number|null; rs20:number|null;rs60:number|null;rs120:number|null;
};
export function precheckCandidate(c:CoachCandidate,s:PersonalStrategy){
  const misses:string[]=[],missing:string[]=[];
  if(s.industryQuery&&!c.industry.includes(s.industryQuery))misses.push("產業不符");
  if(s.maxPe>0){
    if(c.pe===null||!Number.isFinite(c.pe)||c.pe<=0)missing.push("本益比不足／不適用");
    else if(c.pe>s.maxPe)misses.push("本益比超過上限");
  }
  if(s.minRevenueYoy!==null){
    if(c.revenueYoy===null||!Number.isFinite(c.revenueYoy))missing.push("營收年增資料不足");
    else if(c.revenueYoy<s.minRevenueYoy)misses.push("營收年增未達門檻");
  }
  return {misses,missing};
}
export function evaluateCoachCandidate(c:CoachCandidate,s:PersonalStrategy,history:TwPriceHistorySeries|null,calendar:readonly string[],benchmark:ReadonlyMap<string,number>,failedDates:readonly string[]=[]):CoachResult {
  const base:CoachResult={...c,status:"missing",reasons:[],close:null,drawdownPct:null,ma20:null,rs20:null,rs60:null,rs120:null};
  const pre=precheckCandidate(c,s);
  if(pre.misses.length)return {...base,status:"miss",reasons:[...pre.misses,...pre.missing]};
  if(pre.missing.length)return {...base,reasons:pre.missing};
  if(!history||history.market!==c.market||history.symbol!==c.code)return {...base,reasons:["缺少同標的歷史行情"]};
  const required=Math.max(s.drawdownDays,20,s.relativeStrength==="20/60/120"?121:s.relativeStrength==="20"?21:0);
  const dates=calendar.filter(d=>d<=c.asOf).slice(-required);
  const normalized=normalizeDecisionPoints(history.points,c.asOf);
  const prices=new Map(normalized.points);
  if(dates.length!==required||dates.at(-1)!==c.asOf||new Set(dates).size!==dates.length||dates.some((d,i)=>!prices.has(d)||failedDates.includes(d)||normalized.conflicts.includes(d)||(i>0&&d<=dates[i-1]!)))return {...base,reasons:["官方交易日未對齊、缺日或歷史不足"]};
  if(hasExtremeRawGap(dates.map(d=>prices.get(d)!)))return {...base,reasons:["未還原收盤出現逾30%單日斷層，需核對公司行動或異常行情"]};
  const close=prices.get(c.asOf)!;
  if(c.quoteClose!==null&&c.latestQuoteDate===c.asOf&&close!==c.quoteClose)return {...base,reasons:["同日官方收盤不一致"]};
  const recent=dates.slice(-s.drawdownDays).map(d=>prices.get(d)!);
  const drawdownPct=(1-close/Math.max(...recent))*100;
  const ma20=dates.slice(-20).reduce((sum,d)=>sum+prices.get(d)!,0)/20;
  function rs(n:number){
    const window=calendar.filter(d=>d<=c.asOf).slice(-n-1);
    const start=window[0],end=window.at(-1);
    if(window.length!==n+1||!start||!end||end!==c.asOf||window.some(d=>!prices.has(d)||failedDates.includes(d)||normalized.conflicts.includes(d)))return null;
    if(hasExtremeRawGap(window.map(d=>prices.get(d)!)))return null;
    const a=benchmark.get(start),b=benchmark.get(end);
    if(!a||!b||!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)return null;
    return (close/prices.get(start)!/(b/a)-1)*100;
  }
  const rs20=rs(20),rs60=rs(60),rs120=rs(120);
  const computed={...base,close,drawdownPct,ma20,rs20,rs60,rs120};
  const rel=s.relativeStrength==="none"?[]:s.relativeStrength==="20"?[rs20]:[rs20,rs60,rs120];
  if(rel.some(x=>x===null))return {...computed,reasons:["大盤相對強度資料不足"]};
  const reasons:string[]=[];
  if(drawdownPct+epsilon<s.minDrawdownPct||drawdownPct>s.maxDrawdownPct+epsilon)reasons.push("距區間高點回撤未達門檻");
  if(s.requireMa20&&close<ma20)reasons.push("未站上20日均線");
  if(rel.some(x=>x!==null&&x<=0))reasons.push("相對加權指數未轉強");
  return {...computed,status:reasons.length?"miss":"match",reasons:reasons.length?reasons:["通過目前策略的全部資料門檻"]};
}
export function rankCoachCandidates(rows:CoachResult[],objective:PersonalStrategy["objective"]){
  const rank={match:0,miss:1,missing:2};
  const priority=(r:CoachResult)=>objective==="value"?-(r.pe&&r.pe>0?r.pe:Infinity):objective==="rebound"?(r.drawdownPct??-Infinity):objective==="growth"?(r.revenueYoy??-Infinity):(r.rs20??-Infinity);
  return [...rows].sort((a,b)=>rank[a.status]-rank[b.status]||priority(b)-priority(a)||a.code.localeCompare(b.code)||a.market.localeCompare(b.market));
}


// Assume an explicit fresh contribution, not a withdrawal from existing cash.
// No simulated satellite buys merely to fill unused allocation capacity.
export function personalContributionPath(state:AppState,s:PersonalStrategy,compositions:EtfComposition[]=state.etfCompositions){
 const a=assessPersonalPortfolio(state,s,compositions),budget=s.monthlyBudgetTwd;
 if(a.missingPrice||!Number.isFinite(a.total)||a.total<0||!Number.isFinite(budget)||budget<=0)return null;
 const future=a.total+budget,goal=s.coreTargetPct/100;
 const gap=Math.max(0,goal*future-a.core),core=Math.min(budget,gap),reserve=budget-core;
 const needed=a.coreGap<=epsilon?0:goal>=1?null:a.coreGap/(1-goal);
 return {budget,future,core,reserve,remainingGap:Math.max(0,gap-core),corePct:(a.core+core)/future*100,
 satellitePct:a.satellite/future*100,stillSatelliteOver:a.satellite/future*100>s.satelliteMaxPct+epsilon,
 allNewCoreCapitalToGoal:needed};
}
