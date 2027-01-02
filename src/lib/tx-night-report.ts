import {validDate} from "./stock-decision";
export type TxNightReport={source:"TAIFEX:DailyMarketReportFut";session:"night";tradingDate:string;startDate:string;endDate:string;contract:string;open:number;high:number;low:number;close:number;volume:number;observations?:unknown};
/** Night report dates are explicit. A future trading-date label is valid only
 * for a completed overnight session before that regular trading date. */
export function validateTxNightReport(raw:unknown,now=new Date()):TxNightReport|null{
 if(!raw||typeof raw!=="object"||!Number.isFinite(now.getTime()))return null;
 const x=raw as TxNightReport;
 if(x.source!=="TAIFEX:DailyMarketReportFut"||x.session!=="night"||![x.tradingDate,x.startDate,x.endDate].every(d=>typeof d==="string"&&validDate(d))||x.startDate>=x.tradingDate||x.endDate>x.tradingDate||!/^\d{4}(0[1-9]|1[0-2])$/.test(x.contract)||x.contract<x.tradingDate.slice(0,7).replace("-",""))return null;
 if(Date.parse(x.endDate+"T00:00:00Z")-Date.parse(x.startDate+"T00:00:00Z")!==86400000||Date.parse(x.endDate+"T05:00:00+08:00")>now.getTime()||Date.parse(x.tradingDate+"T00:00:00Z")-Date.parse(x.startDate+"T00:00:00Z")>14*86400000)return null;
 if(![x.open,x.high,x.low,x.close,x.volume].every(v=>typeof v==="number"&&Number.isFinite(v)&&v>0)||!Number.isInteger(x.volume)||x.high<Math.max(x.open,x.close)||x.low>Math.min(x.open,x.close))return null;
 return x;
}

export type TxNightPoint={second:number;value:number};
export function validateTxNightObservations(report:TxNightReport):TxNightPoint[]|null{
 const raw=report.observations;if(!raw||typeof raw!=="object")return null;
 const o=raw as {source:unknown;sampling:unknown;points:TxNightPoint[]};
 if(o.source!=="TAIFEX:TimeAndSalesData"||o.sampling!=="last-unambiguous-observation-per-minute"||!Array.isArray(o.points)||o.points.length<757||o.points.length>841)return null;
 let last=-1;
 for(const p of o.points){if(!p||!Number.isInteger(p.second)||p.second<0||p.second>50400||Math.floor(p.second/60)<=last||!Number.isFinite(p.value)||p.value<report.low||p.value>report.high)return null;last=Math.floor(p.second/60);}
 return o.points[0]!.second<=359&&o.points.at(-1)!.second>=50040&&o.points.at(-1)!.value===report.close?o.points:null;
}
export function txNightPlot(points:readonly TxNightPoint[]):{second:number;value:number|null}[]{
 const result:{second:number;value:number|null}[]=[];
 for(const p of points){const last=result.at(-1);if(last&&p.second-last.second>120)result.push({second:(last.second+p.second)/2,value:null});result.push(p);}
 return result;
}
export function txNightClock(second:number){const t=(second+54000)%86400;return String(Math.floor(t/3600)).padStart(2,"0")+":"+String(Math.floor(t%3600/60)).padStart(2,"0");}
