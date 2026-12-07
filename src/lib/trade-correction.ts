import type {AppState,PortfolioActivity} from "./types";
import {localDateKey} from "./calc";
import {applyManagedTrade,applyOpeningBuy,revertManagedTrade} from "./trade-inventory";
export type TradeCorrection={quantity:number;price:number;fee:number;tax:number;fxRate:number;note:string};
export function canOfferTradeCorrection(state:AppState,a:PortfolioActivity){
 return a.date===localDateKey()&&(a.type==="buy"||a.type==="sell")&&a.inventoryImpact?.kind==="trade"&&Boolean(a.cashImpact||a.settlement)&&!a.historicalTrade&&!state.activities.some(x=>x.settlementBatch?.tradeIds.includes(a.id))&&state.activities.at(-1)?.id===a.id&&!state.activities.some(x=>x.date>a.date);
}
// Only the last recorded, same-day trade can be corrected. This deliberately
// disallows replay across later cash flows (including TWR boundary snapshots).
// Rollback and replay are pure; no intermediate state is ever persisted.
export function correctLatestTrade(state:AppState,expected:PortfolioActivity,input:TradeCorrection):AppState{
 const matches=state.activities.filter(a=>a.id===expected.id);
 const original=matches[0];
 if(matches.length!==1||!original||JSON.stringify(original)!==JSON.stringify(expected)||!canOfferTradeCorrection(state,original))throw Error("只能更正今日最後一筆持股連動交易；資料已變動或有後續紀錄。");
 const impact=original.inventoryImpact!;
 if(impact.kind!=="trade"||(!original.cashImpact&&!original.settlement))throw Error("缺少原始持股、現金異動或待交割資料。");
 const position=impact.before??impact.after;
 if(!position||position.type==="cash"||![input.quantity,input.price,input.fee,input.tax,input.fxRate].every(Number.isFinite)||input.quantity<=0||input.price<=0||input.fee<0||input.tax<0||input.fxRate<=0||(position.market==="TW"&&!Number.isInteger(input.quantity)))throw Error("請核對股數、成交價格、費稅及匯率。");
 const gross=input.quantity*input.price;
 const net=original.type==="buy"?gross+input.fee+input.tax:gross-input.fee-input.tax;
 if(!Number.isFinite(net)||net<=0)throw Error("成交淨額無效。");
 const restored=revertManagedTrade(state,original.id);
 const common={...input,id:original.id,date:original.date,cashHoldingId:original.cashImpact?.cashHoldingId??"",deferTaiwanSettlement:!!original.settlement,securitiesOnly:original.settlement?.status==="untracked"};
 let next:AppState;
 if(impact.before){
   next=applyManagedTrade(restored,{...common,type:original.type as "buy"|"sell",holdingId:impact.holdingId});
 }else{
   if(original.type!=="buy"||!impact.after)throw Error("原始首次買進資料不足。");
   const current=state.holdings.find(h=>h.id===impact.holdingId);
   if(!current)throw Error("找不到原始新部位。");
   const {quantity:oldQuantity,averageCost:oldCost,...draft}=current;
   if(!Number.isFinite(oldQuantity)||!Number.isFinite(oldCost))throw Error("原始成本無效。");
   next=applyOpeningBuy(restored,{...common,position:draft});
 }
 if(next.holdings.some(h=>![h.quantity,h.averageCost,h.price].every(Number.isFinite)))throw Error("更正後數值無效。");
 const updated=next.activities.at(-1);
 if(!updated||updated.id!==original.id||updated.inventoryImpact?.kind!=="trade"||!Number.isFinite(updated.inventoryImpact.realizedPnl))throw Error("更正後交易無效。");
 return {...next,activities:[...next.activities.slice(0,-1),{...updated,...(original.time?{time:original.time}:{})}]};
}
