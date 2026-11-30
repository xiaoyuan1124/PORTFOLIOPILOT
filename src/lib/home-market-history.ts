import {validDate} from "./stock-decision";
import type {BenchmarkSeries} from "./benchmark";
export function verifiedIndexPoints(series:BenchmarkSeries|null,today:string){
 if(!series||series.id!=="TWSE:TAIEX-PRICE"||series.returnType!=="price_return"||!validDate(series.asOf)||series.asOf>today)throw Error("官方加權指數資料日期無效");
 const m=new Map<string,number>();
 for(const p of series.points){
  if(!validDate(p.date)||p.date>today||!Number.isFinite(p.value)||p.value<=0)throw Error("官方指數資料無效");
  if(m.has(p.date)&&m.get(p.date)!==p.value)throw Error("官方指數同日資料衝突");
  m.set(p.date,p.value);
 }
 const rows=[...m].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
 if(rows.length<2||rows.at(-1)?.date!==series.asOf)throw Error("官方指數歷史不足或截止日不符");
 return rows;
}
export function indexWindow<T extends {date:string}>(rows:readonly T[],count:number){
 return count===0?[...rows]:rows.slice(-count);
}
