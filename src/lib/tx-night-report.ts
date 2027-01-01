import {validDate} from "./stock-decision";
export type TxNightReport={source:"TAIFEX:DailyMarketReportFut";session:"night";tradingDate:string;startDate:string;endDate:string;contract:string;open:number;high:number;low:number;close:number;volume:number};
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
