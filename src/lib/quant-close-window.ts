import type {TwPriceHistorySeries,TwPriceHistoryIndex} from "./price-history-data";
import {validDate} from "./stock-decision";
export function verifiedQuantCloseWindow(history:TwPriceHistorySeries,index:TwPriceHistoryIndex,calendar:readonly string[]){
 const start=history.startDate,end=history.endDate;
 if(!start||!end||!validDate(start)||!validDate(end)||end>index.targetEndDate||history.generatedAt!==index.generatedAt)throw Error("歷史分桶版本或日期不符");
 const sorted=[...new Set(calendar)].sort();
 if(sorted.length!==calendar.length||!sorted.includes(end)||sorted[0]!>start||sorted.some(d=>!validDate(d)))throw Error("官方交易日曆覆蓋不足或重複");
 const days=sorted.filter(d=>d>=start&&d<=end),dates=new Set(days),map=new Map<string,number>();
 for(const [date,close] of history.points){
  if(!dates.has(date)||!Number.isFinite(close)||close<=0||map.has(date))throw Error("官方收盤價日期或數值異常");
  map.set(date,close);
 }
 let lastMissing=-1;for(let i=0;i<days.length;i++)if(!map.has(days[i]!))lastMissing=i;
 const tail=days.slice(lastMissing+1),points=tail.map(d=>[d,map.get(d)!] as const);
 if(points.length<120)throw Error("最近連續官方收盤價不足120個交易日，暫停量化回測。");
 const savedFailedDates=new Set(index.failed.filter(d=>d.market===history.market).map(d=>d.date));
 return {points,discarded:days.length-tail.length,retainedFailed:tail.filter(d=>savedFailedDates.has(d)).length};
}
