import type {Holding} from "./types";
export const RECURRING_BUY_KEY="portfoliopilot:recurring-buy:v1";
export type RecurringBuyTemplate={holdingId:string;securityKey:string;cashId:string;cashKey:string;budget:number};
export function templateIdentity(h:Holding){return JSON.stringify([h.id,h.market,h.symbol.trim().toUpperCase(),h.type,h.currency,h.account??"",h.priceSource??""]);}
export function parseRecurringBuys(raw:unknown):RecurringBuyTemplate[]{
 if(!Array.isArray(raw))return [];
 const result:RecurringBuyTemplate[]=[];
 for(const item of raw){if(!item||typeof item!=="object"||typeof item.holdingId!=="string"||!item.holdingId||typeof item.securityKey!=="string"||typeof item.cashId!=="string"||typeof item.cashKey!=="string"||(!item.cashId!==!item.cashKey)||typeof item.budget!=="number"||!Number.isFinite(item.budget)||item.budget<=0||item.budget>1e12||result.some(x=>x.holdingId===item.holdingId))continue;
 result.push({holdingId:item.holdingId,securityKey:item.securityKey,cashId:item.cashId,cashKey:item.cashKey,budget:item.budget});if(result.length===50)break;
 }return result;
}
export function matchingRecurringBuy(rows:RecurringBuyTemplate[],holdings:readonly Holding[],id:string){
 const t=rows.find(x=>x.holdingId===id),matches=holdings.filter(h=>h.id===id),h=matches.length===1&&matches[0]!.type!=="cash"?matches[0]:undefined;
 if(!t||!h||templateIdentity(h)!==t.securityKey)return null;
 if(!t.cashId)return h.market==="TW"&&h.currency==="TWD"&&!t.cashKey?t:null;
 const matchesCash=holdings.filter(c=>c.id===t.cashId);const cash=matchesCash.length===1&&matchesCash[0]!.type==="cash"&&matchesCash[0]!.currency===h.currency?matchesCash[0]:undefined;
 return cash&&templateIdentity(cash)===t.cashKey?t:null;
}
export function readRecurringBuys(){try{return parseRecurringBuys(JSON.parse(localStorage.getItem(RECURRING_BUY_KEY)??"null"));}catch{return [];}}
export function writeRecurringBuys(rows:RecurringBuyTemplate[]){try{localStorage.setItem(RECURRING_BUY_KEY,JSON.stringify(parseRecurringBuys(rows)));return true;}catch{return false;}}

/** Strict read for applying or editing a plan. A malformed list is not a valid empty list. */
export function readValidatedRecurringBuys(storage:Pick<Storage,"getItem">):RecurringBuyTemplate[]|null{
 try{const raw:unknown=JSON.parse(storage.getItem(RECURRING_BUY_KEY)??"[]");if(!Array.isArray(raw))return null;const rows=parseRecurringBuys(raw);return rows.length===raw.length?rows:null;}catch{return null;}
}
export function sameRecurringBuy(a:RecurringBuyTemplate,b:RecurringBuyTemplate){return a.holdingId===b.holdingId&&a.securityKey===b.securityKey&&a.cashId===b.cashId&&a.cashKey===b.cashKey&&a.budget===b.budget;}

/** Apply an explicit template edit against latest stored data; never evict a different position. */
export type RecurringBuyEditResult={ok:true;rows:RecurringBuyTemplate[]}|{ok:false;reason:"capacity"|"invalid"|"storage"};
export function editRecurringBuy(storage:Pick<Storage,"getItem"|"setItem">,holdingId:string,next:RecurringBuyTemplate|null):RecurringBuyEditResult{
 try{
  const raw:unknown=JSON.parse(storage.getItem(RECURRING_BUY_KEY)??"[]");
  if(!Array.isArray(raw))return {ok:false,reason:"invalid"};
  const rows=parseRecurringBuys(raw);
  if(rows.length!==raw.length)return {ok:false,reason:"invalid"};
  if(next&&(next.holdingId!==holdingId||parseRecurringBuys([next]).length!==1))return {ok:false,reason:"invalid"};
  const rest=rows.filter(r=>r.holdingId!==holdingId);
  if(next&&rest.length>=50)return {ok:false,reason:"capacity"};
  const updated=next?[next,...rest]:rest;
  storage.setItem(RECURRING_BUY_KEY,JSON.stringify(updated));
  return {ok:true,rows:updated};
 }catch{return {ok:false,reason:"storage"};}
}
