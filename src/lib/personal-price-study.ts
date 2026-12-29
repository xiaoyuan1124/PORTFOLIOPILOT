import type {PersonalStrategy} from "./personal-strategy-schema";
import type {TwPriceHistorySeries} from "./price-history-data";
import {evaluateCoachCandidate,hasExtremeRawGap} from "./personal-strategy";
import {normalizeDecisionPoints} from "./stock-decision";
import type {BacktestCosts} from "./strategy-backtest";

export type PriceStudyTrade={signalDate:string;entryDate:string;exitDate:string;entryPrice:number;exitPrice:number;quantity:number;netReturnPct:number;benchmarkPct:number;pnlTwd:number;reason:"holding_period"|"window_end"};
export type PriceStudyWindow={
 start:string;end:string;sessionCount:number;returnPct:number;benchmarkPct:number;relativePct:number;maxDrawdownPct:number;
 winRatePct:number|null;trades:PriceStudyTrade[];unfilledSignals:number;equity:{date:string;strategy:number;benchmark:number}[];
};
export type PriceStudyReport={
 status:"complete";asOf:string;name:string;symbol:string;market:"TWSE"|"TPEx";holdDays:number;
 warmupSessions:number;splitDate:string;costs:BacktestCosts;all:PriceStudyWindow;early:PriceStudyWindow;late:PriceStudyWindow;
};
const principal=100000;
const error=(s:string):never=>{throw Error(s);};
const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;

/**
 * Historical PRICE-ONLY experiment, not a full strategy backtest.
 * Today's PE, revenue, industry, and rankings are deliberately stripped.
 * Signals use the same technical gate as the scan, computed at each close.
 * Execute no earlier than the next real close. One long position, integer
 * shares, no leverage or dividends; a preset time exit or window liquidation.
 * Windows restart with their own principal and no carried positions.
 */
export function runPersonalPriceStudy(history:TwPriceHistorySeries,strategy:PersonalStrategy,calendar:readonly string[],benchmark:ReadonlyMap<string,number>,asOf:string,holdDays:number,costs:BacktestCosts,failedDates:readonly string[]=[]):PriceStudyReport {
 if(!validDate(asOf)||![5,10,20,40,60].includes(holdDays)||Object.values(costs).some(x=>!Number.isFinite(x)||x<0||x>500))error("研究期間或交易成本假設無效。");
 const rawCalendar=calendar.filter(d=>d<=asOf);
 if(rawCalendar.some((d,i)=>!validDate(d)||(i>0&&d<=rawCalendar[i-1]!))||rawCalendar.at(-1)!==asOf)error("基準交易日未能完整對齊。");
 const normalized=normalizeDecisionPoints(history.points,asOf);
 const first=normalized.points[0]?.[0];
 if(!first)error("沒有有效歷史收盤資料。");
 const dates=rawCalendar.filter(d=>d>=first!);
 const price=new Map(normalized.points);
 const missingSet=new Set([...failedDates,...normalized.conflicts]);
 if(dates.some(d=>missingSet.has(d)||!price.has(d)||!Number.isFinite(benchmark.get(d))||benchmark.get(d)!<=0))error("研究區間出現缺日、來源衝突或基準不足；不跳過缺失交易日。");
 if(hasExtremeRawGap(dates.map(d=>price.get(d)!)))error("未還原收盤出現逾30%單日斷層，疑似拆股、公司行動或異常行情；不推算失真的報酬。");
 const warmup=Math.max(strategy.drawdownDays,20,strategy.relativeStrength==="20/60/120"?121:strategy.relativeStrength==="20"?21:0);
 const evaluationStart=warmup-1;
 const eligible=dates.length-evaluationStart;
 // Require both chronological segments to have a plausible full hold and
 // sufficient sessions. A new listing may simply be too young to assess.
 if(eligible<Math.max(80,Math.ceil((holdDays+3)/0.3)))error("有效歷史太短，無法形成前70%與後30%的獨立研究區間。");
 const split=evaluationStart+Math.floor(eligible*.7);
 const technical={...strategy,maxPe:0,minRevenueYoy:null,industryQuery:""};
 const signals=new Map<number,boolean>();
 for(let i=evaluationStart;i<dates.length;i++){
   const d=dates[i]!;
   const row=evaluateCoachCandidate({market:history.market,code:history.symbol,name:history.name,industry:"",asOf:d,latestQuoteDate:"",quoteClose:null,pe:null,revenueYoy:null,revenuePeriod:null},technical,history,dates,benchmark,failedDates);
   if(row.status==="missing")error("某交易日的技術條件無法核對；研究停止。");
   signals.set(i,row.status==="match");
 }
 const fee=costs.feeBps/10000,slip=costs.slippageBps/10000,tax=costs.sellTaxBps/10000;
 function simulate(from:number,to:number):PriceStudyWindow{
   let cash=principal,shares=0,entry:{index:number;price:number;cost:number;signalDate:string}|null=null,pending:string|null=null,unfilledSignals=0,peak=principal,maxDrawdownPct=0;
   const trades:PriceStudyTrade[]=[],equity:PriceStudyWindow["equity"]=[];
   for(let i=from;i<=to;i++){
     const d=dates[i]!,close=price.get(d)!;
     if(pending&&entry===null&&i<to){
       const fill=close*(1+slip),qty=Math.floor(cash/(fill*(1+fee)));
       if(qty>0){const cost=qty*fill*(1+fee);cash-=cost;shares=qty;entry={index:i,price:fill,cost,signalDate:pending};}else unfilledSignals++;
       pending=null;
     } else if(pending&&i===to){unfilledSignals++;pending=null;}
     if(entry&&(i-entry.index>=holdDays||i===to)){
       const executed=close*(1-slip),proceeds=shares*executed*(1-fee-tax),pnl=proceeds-entry.cost;
       trades.push({signalDate:entry.signalDate,entryDate:dates[entry.index]!,exitDate:d,entryPrice:entry.price,exitPrice:executed,quantity:shares,netReturnPct:pnl/entry.cost*100,pnlTwd:pnl,benchmarkPct:(benchmark.get(d)!/benchmark.get(dates[entry.index]!)!-1)*100,reason:i-entry.index>=holdDays?"holding_period":"window_end"});
       cash+=proceeds;shares=0;entry=null;
     }
     const nav=cash+shares*close;
     peak=Math.max(peak,nav);maxDrawdownPct=Math.min(maxDrawdownPct,(nav/peak-1)*100);
     equity.push({date:d,strategy:nav,benchmark:principal*benchmark.get(d)!/benchmark.get(dates[from]!)!});
     if(!entry&&signals.get(i)){if(i<to-1)pending=d;else unfilledSignals++;}
   }
   const returnPct=(cash/principal-1)*100,benchmarkPct=(benchmark.get(dates[to]!)!/benchmark.get(dates[from]!)!-1)*100;
   return {start:dates[from]!,end:dates[to]!,sessionCount:to-from+1,returnPct,benchmarkPct,relativePct:returnPct-benchmarkPct,maxDrawdownPct,winRatePct:trades.length?trades.filter(t=>t.netReturnPct>0).length/trades.length*100:null,trades,unfilledSignals,equity};
 }
 return {status:"complete",asOf,name:history.name,symbol:history.symbol,market:history.market,holdDays,warmupSessions:warmup,splitDate:dates[split]!,costs,all:simulate(evaluationStart,dates.length-1),early:simulate(evaluationStart,split-1),late:simulate(split,dates.length-1)};
}
