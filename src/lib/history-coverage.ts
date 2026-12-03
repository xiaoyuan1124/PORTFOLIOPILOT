import type {TwPriceHistorySeries} from "./price-history-data";
export function historyCoverage(series:TwPriceHistorySeries){
 const points=[...new Set(series.points.map(p=>p[0]))].sort(),closes=new Map(series.points),candles=new Set((series.candles??[]).filter(c=>closes.get(c[0])===c[4]).map(c=>c[0]));
 const observed=new Set(points),first=points[0],last=points.at(-1);
 const sessions=series.tradingDates?.filter(d=>first&&last&&d>=first&&d<=last);
 const missing=sessions?[...new Set(sessions)].filter(d=>!observed.has(d)):null;
 return {first,last,points:points.length,candles:candles.size,closeOnly:points.filter(d=>!candles.has(d)).length,missingSessions:missing?.length??null,yearWarmup:Math.max(0,240-points.length)};
}
