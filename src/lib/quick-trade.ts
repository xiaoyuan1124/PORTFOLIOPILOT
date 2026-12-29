import type {AppState,Holding} from "./types";
import {localDateKey} from "./calc";
import {accountName,holdingIdentityKey} from "./local-data";
import {applyCashLinkedActivity} from "./cash-account";
import {applyManagedTrade,applyOpeningBuy,type NewPositionDraft} from "./trade-inventory";

export type QuickTradeInput={
 id:string;date:string;time?:string;type:"buy"|"sell";holdingId?:string;position?:NewPositionDraft;
 quantity:number;price:number;fee:number;tax:number;fxRate:number;funding:number;fundingConfirmed:boolean;note:string;deferTaiwanSettlement?:boolean;securitiesOnly?:boolean;
};
export function sameAccountCash(state:AppState,security:Pick<Holding,"currency"|"account">){
 const matches=state.holdings.filter(h=>h.type==="cash"&&h.currency===security.currency&&accountName(h.account).toLowerCase()===accountName(security.account).toLowerCase());
 if(matches.length>1)throw Error("同帳戶有多個現金部位，請使用進階記帳指定帳戶。");
 return matches[0];
}
export function quickTradeAmounts(type:"buy"|"sell",quantity:number,price:number,fee:number,tax:number,averageCost?:number){
 const gross=quantity*price,net=type==="buy"?gross+fee+tax:gross-fee-tax;
 return {gross,net,realized:type==="sell"&&averageCost!==undefined?net-quantity*averageCost:null};
}
// Reuse the existing transaction engine; no mutation until the whole operation passes.
export function applyQuickTrade(state:AppState,input:QuickTradeInput):AppState{
 if(input.time!==undefined&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time))throw Error("成交時間格式無效。");
 if(input.date!==localDateKey())throw Error("僅能記錄今日成交，歷史交易請用歷史補登。");
 if(!input.id||state.activities.some(a=>a.id===input.id||a.id===input.id+"-fund"))throw Error("交易識別重複，請重新開啟表單。");
 const held=input.holdingId?state.holdings.find(h=>h.id===input.holdingId&&h.type!=="cash"):undefined;
 if(input.holdingId&&!held)throw Error("持股已變更，請重新選擇。");
 if(held&&input.position)throw Error("不可同時指定新舊部位。");
 const security=held??input.position;
 if(!security||security.type==="cash"||(input.type==="sell"&&!held))throw Error("請選擇有效交易標的。");
 if(input.position&&state.holdings.some(h=>h.id===security.id||holdingIdentityKey(h)===holdingIdentityKey(security)))throw Error("同一帳戶已有該部位，請使用加碼。");
 if(![input.quantity,input.price,input.fee,input.tax,input.fxRate,input.funding].every(Number.isFinite)||input.quantity<=0||input.price<=0||input.fee<0||input.tax<0||input.fxRate<=0||input.funding<0)throw Error("請確認股數、成交價、費稅及入金金額。");
 if(security.market==="TW"&&!Number.isInteger(input.quantity))throw Error("台股請輸入整數股數。");
 if(input.funding>0&&(input.type!=="buy"||!input.fundingConfirmed))throw Error("只有確認實際發生的入金才可以新增入金紀錄。");
 const amounts=quickTradeAmounts(input.type,input.quantity,input.price,input.fee,input.tax,held?.averageCost);
 if(!Number.isFinite(amounts.net)||amounts.net<=0)throw Error("成交淨額無效。");
 if(input.deferTaiwanSettlement){
  if(security.market!=="TW"||security.currency!=="TWD")throw Error("待交割目前只支援台幣台股。");
  if(input.funding!==0)throw Error("待交割交易不可附加入金。");
  const common={id:input.id,date:input.date,time:input.time,cashHoldingId:"",deferTaiwanSettlement:true,securitiesOnly:input.securitiesOnly,quantity:input.quantity,price:input.price,fee:input.fee,tax:input.tax,fxRate:1,note:input.note};
  return held?applyManagedTrade(state,{...common,type:input.type,holdingId:held.id}):applyOpeningBuy(state,{...common,position:input.position!});
 }
 let working=state;
 let cash=sameAccountCash(working,security);
 if(!cash){
  const id=input.id+"-cash";
  if(state.holdings.some(h=>h.id===id))throw Error("現金識別重複。");
  cash={id,symbol:"CASH-"+security.currency,name:security.currency+" 現金",market:security.market,type:"cash",quantity:1,price:0,averageCost:0,currency:security.currency,sector:"現金",account:accountName(security.account)};
  working={...state,holdings:[...state.holdings,cash]};
 }
 if(input.type==="buy"&&cash.price+input.funding+1e-9<amounts.net)throw Error("現金不足，請先記錄實際入金；不會自動虛增現金。");
 if(input.funding>0)working=applyCashLinkedActivity(working,{id:input.id+"-fund",date:input.date,type:"deposit",cashHoldingId:cash.id,amount:input.funding,fxRate:input.fxRate,symbol:"",note:"買進前實際入金"});
 const common={id:input.id,date:input.date,time:input.time,cashHoldingId:cash.id,quantity:input.quantity,price:input.price,fee:input.fee,tax:input.tax,fxRate:input.fxRate,note:input.note};
 return held?applyManagedTrade(working,{...common,type:input.type,holdingId:held.id}):applyOpeningBuy(working,{...common,position:input.position!});
}
