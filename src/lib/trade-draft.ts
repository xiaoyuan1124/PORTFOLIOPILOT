import type {Holding} from "./types";
export const TRADE_DRAFT_KEY="portfoliopilot:session-trade-draft:v1";
export type TradeDraft={date:string;type:"buy"|"sell";holdingId:string;securityStamp:string;cashId:string;cashStamp:string;quantity:number;price:number;fee:number;tax:number;fxRate:number;note:string};
export function holdingDraftStamp(h:Holding){return JSON.stringify([h.id,h.market,h.symbol,h.currency,h.type,h.account??"",h.priceSource??"",h.quantity,h.averageCost,...(h.type==="cash"?[h.price]:[])]);}
export function parseTradeDraft(raw:unknown):TradeDraft|null{
 if(!raw||typeof raw!=="object")return null;
 const d=raw as Record<string,unknown>;
 if(typeof d.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||(d.type!=="buy"&&d.type!=="sell")||typeof d.holdingId!=="string"||!d.holdingId||typeof d.securityStamp!=="string"||typeof d.cashId!=="string"||typeof d.cashStamp!=="string"||typeof d.note!=="string"||d.note.length>1000)return null;
 for(const key of ["quantity","price","fee","tax","fxRate"]){if(typeof d[key]!=="number"||!Number.isFinite(d[key])||Number(d[key])<0)return null;}
 return {date:d.date,type:d.type,holdingId:d.holdingId,securityStamp:d.securityStamp,cashId:d.cashId,cashStamp:d.cashStamp,quantity:d.quantity as number,price:d.price as number,fee:d.fee as number,tax:d.tax as number,fxRate:d.fxRate as number,note:d.note};
}
export function canResumeTradeDraft(d:TradeDraft|null,holdings:readonly Holding[],today:string,id:string,type:"buy"|"sell"){
 if(!d||d.date!==today||d.holdingId!==id||d.type!==type)return false;
 const matches=holdings.filter(h=>h.id===id);const h=matches.length===1&&matches[0]!.type!=="cash"?matches[0]:undefined;
 if(!h||holdingDraftStamp(h)!==d.securityStamp)return false;
 if(!d.cashId)return !d.cashStamp;
 const matchesCash=holdings.filter(h=>h.id===d.cashId);const cash=matchesCash.length===1&&matchesCash[0]!.type==="cash"?matchesCash[0]:undefined;
 return !!cash&&cash.currency===h.currency&&holdingDraftStamp(cash)===d.cashStamp;
}
export function readTradeDraft():TradeDraft|null{try{return parseTradeDraft(JSON.parse(sessionStorage.getItem(TRADE_DRAFT_KEY)??"null"));}catch{return null;}}
export function writeTradeDraft(d:TradeDraft):boolean{const safe=parseTradeDraft(d);if(!safe)return false;try{sessionStorage.setItem(TRADE_DRAFT_KEY,JSON.stringify(safe));return true;}catch{return false;}}
export function clearTradeDraft(id:string):boolean{try{const d=readTradeDraft();if(d?.holdingId===id)sessionStorage.removeItem(TRADE_DRAFT_KEY);return true;}catch{return false;}}
