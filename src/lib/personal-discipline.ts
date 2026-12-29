import type {AppState,PortfolioActivity} from "./types";
import {personalTradePlansSchema,type PersonalPlanRecord} from "./personal-plan-record-schema";
import {linkedTradeArithmeticValid} from "./data-integrity";
import {dateKeySchema} from "./schema";

export function taipeiIsoDate(iso:string){
 const ms=Date.parse(iso);return Number.isFinite(ms)?new Date(ms+8*3600_000).toISOString().slice(0,10):"";
}
function recordedMoment(a:PortfolioActivity){
 if(!dateKeySchema.safeParse(a.date).success)return NaN;
 if(a.time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time))return NaN;
 // Same-day without time cannot be proven to follow a plan. With no time,
 // only the earliest possible instant that day is used.
 return Date.parse(a.date+"T"+(a.time??"00:00")+":00+08:00");
}
function signature(a:PortfolioActivity){
 const t=a.inventoryImpact;
 if(t?.kind!=="trade")return "";
 const holding=(h:typeof t.before)=>h?[h.id,h.symbol,h.market,h.currency,h.account??"",h.quantity,h.averageCost,h.type]:null;
 return JSON.stringify([a.id,a.date,a.time??"",a.symbol,a.currency,a.fxRate,a.quantity,a.price,a.amount,a.account??"",t.holdingId,holding(t.before),holding(t.after),t.fee,t.tax,t.realizedPnl,a.settlement?.status??"",a.settlement?.deltaTwd??null]);
}
function eligible(state:AppState,p:PersonalPlanRecord,a:PortfolioActivity,now:string,unique?:boolean){
 const h=a.inventoryImpact?.kind==="trade"?a.inventoryImpact.after:null;
 const ms=recordedMoment(a),saved=Date.parse(p.savedAt),confirmed=Date.parse(now);
 return !a.historicalTrade&&a.type==="buy"&&!!h&&a.currency===h.currency&&a.currency===(h.market==="TW"?"TWD":"USD")&&h.symbol.trim().toUpperCase()===a.symbol.trim().toUpperCase()&&
  h.market+":"+h.symbol.trim().toUpperCase()===p.key&&(unique??(state.activities.filter(x=>x.id===a.id).length===1))&&linkedTradeArithmeticValid(a)&&
  Number.isFinite(a.fxRate)&&a.fxRate>0&&Number.isFinite(ms)&&Number.isFinite(confirmed)&&ms>saved&&ms<=confirmed&&
  (!a.time?a.date>taipeiIsoDate(p.savedAt)&&a.date<=taipeiIsoDate(now):true);
}
export function eligiblePlanTrades(state:AppState,p:PersonalPlanRecord,now:string){
 const used=new Set((state.personalTradePlans??[]).filter(x=>x.id!==p.id&&x.link).map(x=>x.link!.activityId));
 const counts=new Map<string,number>();for(const a of state.activities)counts.set(a.id,(counts.get(a.id)??0)+1);
 return state.activities.filter(a=>!used.has(a.id)&&eligible(state,p,a,now,counts.get(a.id)===1)).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
export function confirmPlanTrade(state:AppState,planId:string,activityId:string,now:string):AppState{
 const p=state.personalTradePlans?.find(x=>x.id===planId);
 if(!p||p.link)throw Error("請先確認未配對的交易計畫。");
 const a=eligiblePlanTrades(state,p,now).find(x=>x.id===activityId);
 if(!a)throw Error("成交不符合時間、標的、記帳完整性或唯一配對要求。");
 return {...state,personalTradePlans:personalTradePlansSchema.parse(state.personalTradePlans!.map(x=>x.id===planId?{...x,link:{activityId,confirmedAt:now,signature:signature(a)}}:x))};
}
export function unlinkPlanTrade(state:AppState,id:string):AppState{
 if(!state.personalTradePlans?.some(p=>p.id===id&&p.link))throw Error("找不到已配對計畫。");
 return {...state,personalTradePlans:state.personalTradePlans.map(p=>{
  if(p.id!==id)return p;
  const {link,...rest}=p;void link;return rest;
 })};
}
export function reviewPlanTrade(state:AppState,p:PersonalPlanRecord,now:string){
 if(!p.link)return {status:"unpaired" as const};
 const a=state.activities.find(a=>a.id===p.link!.activityId);
 if(!a||!eligible(state,p,a,p.link.confirmedAt)||Date.parse(p.link.confirmedAt)>Date.parse(now)||signature(a)!==p.link.signature||
  state.personalTradePlans?.filter(x=>x.link?.activityId===a.id).length!==1||a.inventoryImpact?.kind!=="trade")
  return {status:"changed" as const};
 const fx=a.currency==="USD"?a.fxRate:1;
 const outlay=a.amount*fx,fees=(a.inventoryImpact.fee+a.inventoryImpact.tax)*fx;
 const stop=p.stopPct>0?p.maxEntryPrice*(1-p.stopPct/100):null;
 const exit=stop===null?null:stop*a.quantity*fx*(1-p.slippageBps/10000)*(1-(p.feeBps+p.sellTaxBps)/10000);
 const stopLoss=exit===null?null:Math.max(0,outlay-exit);
 if(![outlay,fees,stopLoss??0].every(Number.isFinite))return {status:"changed" as const};
 const greater=(actual:number,limit:number)=>actual-limit>Math.max(1e-8,Math.abs(limit)*1e-10);
 const deviations=[
  ...(greater(a.price,p.maxEntryPrice)?["成交價超過計畫上限"]:[]),
  ...(greater(a.quantity,p.maxQuantity)?["股數超過計畫上限"]:[]),
  ...(greater(outlay,p.plannedOutlayTwd)?["記帳成本超過預估"]:[]),
  ...(stopLoss!==null&&p.plannedLossTwd!==null&&greater(stopLoss,p.plannedLossTwd)?["假設停損損失超過原試算"]:[]),
  ...(!p.profile.coreSymbols.includes(p.key)&&stopLoss!==null&&(p.profile.maxTradeLossTwd??0)>0&&greater(stopLoss,p.profile.maxTradeLossTwd!)?["假設停損損失超過策略單筆門檻"]:[])
 ];
 return {status:deviations.length?"deviation" as const:"within" as const,activity:a,outlay,fees,stopLoss,stop,deviations};
}
