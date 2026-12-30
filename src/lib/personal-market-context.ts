import {fetchPublicData} from "./public-data-fetch";
import {z} from "zod";
import type {BenchmarkSeries} from "./benchmark";
import {normalizeDecisionPoints,validDate} from "./stock-decision";

const finite=z.number().finite(),nullable=finite.nullable();
const date=z.string().refine(validDate);
const flowSchema=z.object({sample:z.number().int().nonnegative(),foreignPct:nullable,trustPct:nullable});
const quadrantSchema=z.enum(["leading","weakening","improving","lagging"]);
const sectorRowSchema=z.object({
 industry:z.string().trim().min(1),universe:z.number().int().positive(),sample:z.number().int().nonnegative(),
 return5:nullable,return20:nullable,relative20:nullable,momentum:nullable,quadrant:quadrantSchema.nullable(),
 flow5:flowSchema,flow20:flowSchema
});
const period=z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
export const sectorContextSchema=z.object({
 version:z.literal(1),asOf:date,historyGeneration:z.iso.datetime(),classificationPeriod:period,
 benchmark5:finite,benchmark20:finite,archiveAsOf:date.nullable(),rows:z.array(sectorRowSchema).max(200)
});
export type SectorContextCache=z.infer<typeof sectorContextSchema>;
export type SectorContextRow=z.infer<typeof sectorRowSchema>;
export type SectorQuadrant=z.infer<typeof quadrantSchema>;
export const QUADRANT_LABELS={leading:"領先",weakening:"轉弱",improving:"改善",lagging:"落後"} as const;
export const TREND_LABELS={bullish:"多頭排列",bearish:"空頭排列",mixed:"混合趨勢"} as const;

export async function loadPersonalSectorContext(signal:AbortSignal):Promise<SectorContextCache>{
 const base=process.env.NEXT_PUBLIC_BASE_PATH??"";
 const response=await fetchPublicData(base+"/data/tw-sector-rotation.json",{cache:"no-store",signal});
 if(!response.ok)throw Error("每日產業輪動快取尚不可用。");
 return sectorContextSchema.parse(await response.json());
}

const mean=(rows:readonly number[])=>rows.reduce((a,b)=>a+b,0)/rows.length;
const ret=(start:number,end:number)=>(end/start-1)*100;
const near=(a:number,b:number)=>Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b));
const eligible=(n:number,total:number)=>n>=5&&n/total>=.6;
type Unavailable={status:"unavailable";reason:string;asOf:string};
export type MarketTrend=Unavailable|{status:"available";asOf:string;sourceUrl:string;regime:keyof typeof TREND_LABELS;close:number;ma20:number;ma60:number;ma120:number;return5:number;return20:number;return60:number;drawdown120:number};

/** Do not advance past the individual-stock common cutoff. Validate both the
 * index series and history calendar over the entire trailing observation window. */
export function buildPersonalMarketTrend(series:BenchmarkSeries|null,asOf:string,historyCalendar:readonly string[],today:string):MarketTrend{
 const missing=(reason:string):Unavailable=>({status:"unavailable",reason,asOf});
 if(!series||series.id!=="TWSE:TAIEX-PRICE"||series.provider!=="TWSE"||series.returnType!=="price_return"||series.currency!=="TWD"||!validDate(asOf)||asOf>today||!validDate(series.asOf)||series.asOf<asOf||series.asOf>today)return missing("加權價格指數日期或來源未能核對。");
 const seriesRows=series.points.filter(p=>p.date<=asOf);
 const rawDates=seriesRows.map(p=>p.date);
 if(rawDates.some(d=>!validDate(d))||new Set(rawDates).size!==rawDates.length||seriesRows.some(p=>!Number.isFinite(p.value)||p.value<=0))return missing("加權指數存在重複、異常日期或數值。");
 const normalized=normalizeDecisionPoints(seriesRows.map(p=>[p.date,p.value] as const),asOf);
 const points=normalized.points.slice(-121);
 if(points.length!==121||points.at(-1)?.[0]!==asOf||normalized.conflicts.length)return missing("不足121個交易日的加權指數。");
 const first=points[0]![0],historyDates=historyCalendar.filter(d=>d>=first&&d<=asOf).sort();
 if(historyDates.length!==points.length||historyDates.some((d,i)=>d!==points[i]?.[0]))return missing("近120日的指數與個股交易日未完整對齊。");
 const prices=points.map(p=>p[1]),close=prices.at(-1)!;
 const ma20=mean(prices.slice(-20)),ma60=mean(prices.slice(-60)),ma120=mean(prices.slice(-120));
 const regime=close>ma20&&ma20>ma60&&ma60>ma120?"bullish":close<ma20&&ma20<ma60&&ma60<ma120?"bearish":"mixed";
 return {status:"available",asOf,sourceUrl:series.sourceUrl,regime,close,ma20,ma60,ma120,return5:ret(prices[115]!,close),return20:ret(prices[100]!,close),return60:ret(prices[60]!,close),drawdown120:(1-close/Math.max(...prices.slice(-120)))*100};
}

export type SectorContext=Unavailable|{status:"available";asOf:string;classificationPeriod:string;archiveAsOf:string|null;rows:SectorContextRow[];excludedRows:number};
/** Cache carries the history generation, sector classification period, and
 * benchmark checksums (5/20-day returns). A mismatched cache is observation-only
 * elsewhere and is not fused with personal recommendations. */
export function alignPersonalSectorContext(cache:SectorContextCache|null,trend:MarketTrend,historyGeneration:string,periods:Readonly<Record<string,string>>,today:string):SectorContext{
 const asOf=trend.asOf,missing=(reason:string):Unavailable=>({status:"unavailable",asOf,reason});
 if(!cache)return missing("產業輪動快取尚不可用。");
 if(cache.asOf!==asOf||cache.historyGeneration!==historyGeneration)return missing("產業輪動 "+cache.asOf+" 與共同截點／歷史版本不同，未混用。");
 if(cache.classificationPeriod>=asOf.slice(0,7)||cache.classificationPeriod!==periods.TWSE||cache.classificationPeriod!==periods.TPEx)return missing("上市櫃公司分類期別未能與共同截點營收核對。");
 if(trend.status!=="available"||!near(cache.benchmark5,trend.return5)||!near(cache.benchmark20,trend.return20))return missing("產業相對大盤的基準報酬未能與共同截點核對。");
 const counts=new Map<string,number>();for(const r of cache.rows)counts.set(r.industry,(counts.get(r.industry)??0)+1);
 const flowFresh=cache.archiveAsOf!==null&&cache.archiveAsOf>=asOf&&cache.archiveAsOf<=today;
 const rows:SectorContextRow[]=[];
 for(const r of cache.rows){
  if(counts.get(r.industry)!==1||["未分類","其他","其它"].includes(r.industry)||r.sample>r.universe||!eligible(r.sample,r.universe))continue;
  const {return5,return20,relative20,momentum}=r;
  if(return5===null||return20===null||relative20===null||momentum===null||return5<=-100||return20<=-100||!near(relative20,return20-cache.benchmark20))continue;
  const quadrant:SectorQuadrant=relative20>=0?(momentum>=0?"leading":"weakening"):(momentum>=0?"improving":"lagging");
  if(r.quadrant!==quadrant)continue;
  const checkedFlow=(f:SectorContextRow["flow5"])=>{
   const ok=flowFresh&&eligible(f.sample,r.universe)&&f.sample<=r.sample&&f.foreignPct!==null&&f.trustPct!==null&&Math.abs(f.foreignPct)<=100&&Math.abs(f.trustPct)<=100;
   return ok?f:{sample:f.sample<=r.sample?f.sample:0,foreignPct:null,trustPct:null};
  };
  rows.push({...r,flow5:checkedFlow(r.flow5),flow20:checkedFlow(r.flow20)});
 }
 if(!rows.length)return missing("沒有產業符合樣本、覆蓋率及基準檢核。");
 return {status:"available",asOf,classificationPeriod:cache.classificationPeriod,archiveAsOf:flowFresh?cache.archiveAsOf:null,rows,excludedRows:cache.rows.length-rows.length};
}

export type PersonalMarketContext={market:MarketTrend;sectors:SectorContext};
