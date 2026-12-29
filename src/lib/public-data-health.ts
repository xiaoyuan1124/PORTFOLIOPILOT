import {cacheMarketFreshness,type TwQuoteCache} from "./market-data";
import type {BenchmarkCache} from "./benchmark";
import type {TwPriceHistoryIndex} from "./price-history-data";
import {validDate,taipeiDate} from "./stock-decision";

type HealthRow={id:string;label:string;date:string|null;state:"aligned"|"behind"|"unknown";detail:string};
export function publicDataHealth(quote:TwQuoteCache|null,bench:BenchmarkCache|null,history:TwPriceHistoryIndex|null,now=new Date()){
 const today=taipeiDate(now),valid=(d:string|null|undefined):d is string=>!!d&&validDate(d)&&d<=today;
 const dates=quote?cacheMarketFreshness(quote,now):{TWSE:null,TPEx:null};
 let reference=[dates.TWSE,dates.TPEx].filter(valid).sort().at(-1)??null;
 const confirmedSessions=new Set<string>();
 const rows:HealthRow[]=[];
 const add=(id:string,label:string,date:string|null|undefined,detail:string,problem=false)=>{
  const safe=valid(date)?date:null;
  const state=!safe||!reference?"unknown":safe!==reference||problem?"behind":"aligned";
  rows.push({id,label,date:safe,state,detail});
 };
 add("twse","上市收盤",dates.TWSE,"TWSE 官方收盤");
 add("tpex","上櫃收盤",dates.TPEx,"TPEx 官方收盤");
 for(const [id,label,type] of [["TWSE:TAIEX-PRICE","加權股價指數","price_return"],["TWSE:TAIEX-TR","加權報酬指數","total_return"]] as const){
  const matches=bench?.benchmarks.filter(b=>b.id===id&&b.returnType===type)??[];
  const item=matches.length===1?matches[0]:null;
  const seen=new Map<string,number>();
  let consistent=!!item&&valid(item.asOf);
  for(const p of item?.points??[]){
   if(!valid(p.date)||!Number.isFinite(p.value)||p.value<=0||(seen.has(p.date)&&seen.get(p.date)!==p.value))consistent=false;
   seen.set(p.date,p.value);
  }
  consistent=consistent&&seen.size>=2&&[...seen.keys()].sort().at(-1)===item?.asOf;
  if(consistent&&item){
   if(!reference||item.asOf>reference)reference=item.asOf;
   for(const day of seen.keys())confirmedSessions.add(day);
  }
  add(id,label,consistent?item?.asOf:null,"TWSE 官方歷史指數");
 }
 const historyProblem=!!history&&(!valid(history.targetEndDate)||history.endDate!==history.targetEndDate||history.failed.some(f=>f.date===reference||f.date===history.targetEndDate));
 add("history","個股歷史行情索引",history?.endDate,historyProblem?"目標日期未達或當日有缺漏":"索引日期，不代表每檔完整",historyProblem);
 // Reevaluate all rows against the newest independently confirmed official session.
 for(const row of rows){
  if(row.id==="history")continue;
  row.state=!row.date||!reference?"unknown":row.date===reference?"aligned":"behind";
  if(row.date&&row.state==="behind"){
   const count=[...confirmedSessions].filter(day=>day>row.date!&&day<=reference!).length;
   if(count>0)row.detail+=` · 至少落後 ${count} 個已確認交易日`;
  }
 }
 const offline=!!quote?.offlineFallback;
 // Calendar age is not a trading-day count. Warn without pretending to
 // know a missing session when all independent public caches are old.
 const calendarAgeDays=reference?(Date.parse(today+"T00:00:00Z")-Date.parse(reference+"T00:00:00Z"))/86400000:null;
 const freshness:"unknown"|"review"|"recent"=calendarAgeDays===null?"unknown":calendarAgeDays>=4?"review":"recent";
 return {reference,rows,offline,calendarAgeDays,freshness,aligned:!!reference&&!offline&&rows.every(r=>r.state==="aligned")};
}
