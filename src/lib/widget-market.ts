import type {BenchmarkSeries} from "./benchmark";
import {verifiedIndexPoints} from "./home-market-history";
import {validDate} from "./stock-decision";
import {validateTxIntradayCache,type TxDailyReference} from "./tx-intraday-cache";
export type WidgetMarketSeries={date:string;close:number;values:number[];contract?:string;kind:"daily"|"intraday"};
export type WidgetMarketSummary={taiex:WidgetMarketSeries|null;txDay:WidgetMarketSeries|null;txNight:null};
function sampled(values:number[],max=60){
 return values.length<=max?values:Array.from({length:max},(_,i)=>values[Math.round(i*(values.length-1)/(max-1))]!);
}
export function buildWidgetMarket(benchmark:BenchmarkSeries|null,daily:unknown,intraday:unknown,today:string):WidgetMarketSummary{
 let taiex:WidgetMarketSeries|null=null,txDay:WidgetMarketSeries|null=null;
 try{
  const points=verifiedIndexPoints(benchmark,today);
  const last=points.at(-1)!;
  taiex={date:last.date,close:last.value,values:points.slice(-20).map(p=>p.value),kind:"daily"};
 }catch{/* no verified cash series */}
 const raw=daily as {version?:unknown;asOf?:unknown;points?:TxDailyReference[]}|null;
 if(raw?.version===1&&Array.isArray(raw.points)&&raw.points.length&&raw.asOf===raw.points.at(-1)?.date&&raw.points.every((p,i)=>!!p&&validDate(p.date)&&p.date<=today&&/^\d{4}(0[1-9]|1[0-2])$/.test(p.contract)&&Number.isFinite(p.close)&&p.close>0&&(i===0||p.date>raw.points![i-1]!.date))){
  const ref=raw.points.at(-1)!;
  const verified=validateTxIntradayCache(intraday,ref,today);
  const dailySameContract=raw.points.filter(p=>p.contract===ref.contract).slice(-20).map(p=>p.close);
  txDay={date:ref.date,close:ref.close,contract:ref.contract,kind:verified?"intraday":"daily",values:verified?sampled(verified.series.points.map(p=>p.value)):dailySameContract};
 }
 // No verified overnight source is available. Never paint a daytime line
 // or fabricate points as a night session.
 return {taiex,txDay,txNight:null};
}
