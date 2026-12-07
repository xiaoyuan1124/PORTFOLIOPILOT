import {secondsSinceMidnight,validateIntradaySeries,type IntradaySeries} from "./intraday-market";
export type TxDailyReference={date:string;contract:string;close:number};
export type TxIntradayCache={version:1;source:"TAIFEX:TimeAndSalesData";sampling:"last-unambiguous-observation-per-minute";officialClose:number;series:IntradaySeries};
export const TX_MINUTE_BUCKETS=301;
export const TX_MINUTE_MINIMUM=271;
/** Only accept the latest matching daily reference; never relabel an older series as today. */
export function validateTxIntradayCache(raw:unknown,reference:TxDailyReference,asOfDate:string):TxIntradayCache|null{
 if(!raw||typeof raw!=="object"||!Number.isFinite(reference.close)||reference.close<=0)return null;
 const c=raw as Partial<TxIntradayCache>;
 if(c.version!==1||c.source!=="TAIFEX:TimeAndSalesData"||c.sampling!=="last-unambiguous-observation-per-minute"||c.officialClose!==reference.close)return null;
 // A sampled cache must contain at most one raw observation per minute.
 if(!Array.isArray(c.series?.points)||c.series.points.length<TX_MINUTE_MINIMUM||c.series.points.length>TX_MINUTE_BUCKETS)return null;
 const series=validateIntradaySeries(c.series,asOfDate);
 if(!series||series.instrument!=="TX"||series.date!==reference.date||series.contract!==reference.contract)return null;
 if(series.points.length!==c.series.points.length||series.points.length<TX_MINUTE_MINIMUM||series.points.length>TX_MINUTE_BUCKETS||series.points[0]!.time>"08:50:59"||series.points.at(-1)!.time<"13:40:00")return null;
 const minutes=new Set(series.points.map(p=>Math.floor(secondsSinceMidnight(p.time)/60)));
 if(minutes.size!==series.points.length)return null;
 return {version:1,source:c.source,sampling:c.sampling,officialClose:c.officialClose,series};
}
