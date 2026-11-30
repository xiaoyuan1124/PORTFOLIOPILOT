import type {Holding} from "./types";
export const RECURRING_BUY_KEY="portfoliopilot:recurring-buy:v1";
export type RecurringBuyTemplate={holdingId:string;securityKey:string;cashId:string;cashKey:string;budget:number};
export function templateIdentity(h:Holding){return JSON.stringify([h.id,h.market,h.symbol.trim().toUpperCase(),h.type,h.currency,h.account??"",h.priceSource??""]);}
export function parseRecurringBuys(raw:unknown):RecurringBuyTemplate[]{
 if(!Array.isArray(raw))return [];
 const result:RecurringBuyTemplate[]=[];
 for(const item of raw){if(!item||typeof item!=="object"||typeof item.holdingId!=="string"||!item.holdingId||typeof item.securityKey!=="string"||typeof item.cashId!=="string"||!item.cashId||typeof item.cashKey!=="string"||typeof item.budget!=="number"||!Number.isFinite(item.budget)||item.budget<=0||item.budget>1e12||result.some(x=>x.holdingId===item.holdingId))continue;
 result.push({holdingId:item.holdingId,securityKey:item.securityKey,cashId:item.cashId,cashKey:item.cashKey,budget:item.budget});if(result.length===50)break;
 }return result;
}
export function matchingRecurringBuy(rows:RecurringBuyTemplate[],holdings:readonly Holding[],id:string){
 const t=rows.find(x=>x.holdingId===id),matches=holdings.filter(h=>h.id===id),h=matches.length===1&&matches[0]!.type!=="cash"?matches[0]:undefined;
 if(!t||!h||templateIdentity(h)!==t.securityKey)return null;
 const matchesCash=holdings.filter(c=>c.id===t.cashId);const cash=matchesCash.length===1&&matchesCash[0]!.type==="cash"&&matchesCash[0]!.currency===h.currency?matchesCash[0]:undefined;
 return cash&&templateIdentity(cash)===t.cashKey?t:null;
}
export function readRecurringBuys(){try{return parseRecurringBuys(JSON.parse(localStorage.getItem(RECURRING_BUY_KEY)??"null"));}catch{return [];}}
export function writeRecurringBuys(rows:RecurringBuyTemplate[]){try{localStorage.setItem(RECURRING_BUY_KEY,JSON.stringify(parseRecurringBuys(rows)));return true;}catch{return false;}}
