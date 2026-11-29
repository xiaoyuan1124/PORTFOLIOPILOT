import {z} from "zod";
import type {TwPriceHistorySeries} from "./price-history-data";
import {normalizeDecisionPoints,technicalSnapshot,validDate} from "./stock-decision";
import {buildWorkbenchBars} from "./workbench-chart";
import {indicator} from "./technical-analysis-v2";
export const TRACKED_KEY="pp:tracked-analysis:v1";
export const TRACKED_EVENT="pp:tracked-analysis-updated";
const numeric=z.number().finite().nullable();
const rowSchema=z.object({date:z.string().refine(validDate),close:z.number().finite().positive(),rawPct:numeric,ma20:numeric,bias:numeric,rsi:numeric,dif:numeric,k:numeric,d:numeric});
const seriesSchema=z.object({key:z.string().regex(/^(TWSE|TPEx):[A-Z0-9]+$/),name:z.string(),generation:z.string(),asOf:z.string().refine(validDate),rows:z.array(rowSchema).max(30)});
const schema=z.object({version:z.literal(1),series:z.array(seriesSchema).max(100)});
export type TrackedSeries=z.infer<typeof seriesSchema>;
export function parseTracked(raw:string|null){
 try{return schema.parse(JSON.parse(raw??"null")).series.filter(s=>s.rows.length&&s.rows.at(-1)?.date===s.asOf&&s.rows.every((r,i)=>i===0||r.date>s.rows[i-1]!.date));}catch{return [];}
}
export function makeTracked(history:TwPriceHistorySeries,calendar:readonly string[],asOf:string,officialClose:number,issues:readonly string[]):TrackedSeries|null{
 const n=normalizeDecisionPoints(history.points,asOf);
 const dates=calendar.filter(d=>d<=asOf).slice(-270);
 if(n.conflicts.length||dates.at(-1)!==asOf||n.points.at(-1)?.[0]!==asOf||n.points.at(-1)?.[1]!==officialClose)return null;
 const map=new Map(n.points),bad=new Set(issues);
 // Keep the uninterrupted tail of verified trading dates; do not pretend a suspension is a trading bar.
 const tail:string[]=[];for(let i=dates.length-1;i>=0;i--){const d=dates[i]!;if(!map.has(d)||bad.has(d))break;tail.unshift(d);}
 if(!tail.length)return null;
 const points=tail.map(d=>[d,map.get(d)!] as const);
 const bars=buildWorkbenchBars(points,history.candles??[],asOf,"day");
 const rsi=indicator(bars,"rsi",14).plots[0]?.values??[],dif=indicator(bars,"macd",12).plots.find(p=>p.label==="DIF")?.values??[],kd=indicator(bars,"kd",9).plots;
 const value=(v:number|null|undefined)=>typeof v==="number"&&Number.isFinite(v)?v:null;
 const rows=bars.slice(-30).map((b,j)=>{const i=bars.length-Math.min(30,bars.length)+j;const previous=bars[i-1];let complete=0;for(let k=i;k>=0&&bars[k]?.open!==null;k--)complete++;return {date:b.date,close:b.close,rawPct:previous?(b.close/previous.close-1)*100:null,ma20:b.ma20,bias:b.ma20?(b.close/b.ma20-1)*100:null,rsi:value(rsi[i]),dif:value(dif[i]),k:complete>=21?value(kd[0]?.values[i]):null,d:complete>=21?value(kd[1]?.values[i]):null};});
 // Cross-check the same final close against the existing technical engine.
 if(technicalSnapshot(points,asOf).lastDate!==asOf)return null;
 return {key:history.market+":"+history.symbol,name:history.name,generation:history.generatedAt,asOf,rows};
}
export function storeTracked(next:TrackedSeries){
 try{const existing=parseTracked(localStorage.getItem(TRACKED_KEY));const prev=existing.find(s=>s.key===next.key);if(prev&&prev.asOf>next.asOf)return;
 const all=[next,...existing.filter(s=>s.key!==next.key)].slice(0,100);
 localStorage.setItem(TRACKED_KEY,JSON.stringify({version:1,series:all}));
 window.dispatchEvent(new Event(TRACKED_EVENT));
 }catch{/* no changes to portfolio storage if optional analysis cache fails */}
}
export function readTracked(){try{return parseTracked(localStorage.getItem(TRACKED_KEY));}catch{return [];}}
