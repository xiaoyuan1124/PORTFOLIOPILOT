import {researchBenchmarks,researchHistoryIndex} from "./research-data";
import {benchmarkById} from "./benchmark";
import {loadDecisionHistoryGroup} from "./price-history-data";
import {normalizeDecisionPoints,taipeiDate} from "./stock-decision";
import {runPersonalPriceStudy} from "./personal-price-study";
import type {PersonalStrategy} from "./personal-strategy-schema";
import type {BacktestCosts} from "./strategy-backtest";
export async function loadPersonalPriceStudy(market:"TWSE"|"TPEx",code:string,strategy:PersonalStrategy,holdDays:number,costs:BacktestCosts,signal:AbortSignal){
 const assertActive=()=>{if(signal.aborted)throw new DOMException("Aborted","AbortError");};
 assertActive();
 code=code.trim().toUpperCase();
 if(!/^\d{4}[0-9A-Z]{0,2}$/.test(code))throw Error("請輸入台股證券代號。");
 const [index,bench]=await Promise.all([researchHistoryIndex(true),researchBenchmarks(true)]);
 assertActive();
 const bm=benchmarkById(bench,"TWSE:TAIEX-PRICE");
 if(index.offlineFallback||!index.startDate||!index.endDate||!index.tradingDates?.length||!bm)throw Error("無法確認歷史行情共同版本及官方加權指數。");
 const asOf=[index.endDate,bm.asOf,taipeiDate()].sort()[0]!;
 const normalized=normalizeDecisionPoints(bm.points.map(p=>[p.date,p.value] as const),asOf);
 if(normalized.conflicts.length)throw Error("加權指數有衝突資料。");
 const baseline=new Map(normalized.points);
 const dates=normalized.points.map(p=>p[0]).filter(d=>d>=index.startDate!&&d<=asOf);
 // Union detects days present in only one official feed rather than silently
 // intersecting the datasets. Missing benchmark/stock dates fail closed.
 const indexCalendar=index.tradingDates.filter(d=>d>=index.startDate!&&d<=asOf);
 if(new Set(indexCalendar).size!==indexCalendar.length)throw Error("官方歷史交易日存在重複資料。");
 const calendar=[...new Set([...dates,...indexCalendar])].sort();
 const priceStudyHistory=await loadDecisionHistoryGroup([{market,code}],index,signal);
 assertActive();
 const history=priceStudyHistory.get(market+":"+code);
 if(!history)throw Error("找不到此市場與代號的同版本歷史行情。");
 const failed=index.failed.filter(x=>x.market===market).map(x=>x.date);
 const missing=calendar.filter(d=>!indexCalendar.includes(d)||!baseline.has(d));
 return runPersonalPriceStudy(history,strategy,calendar,baseline,asOf,holdDays,costs,[...failed,...missing]);
}
