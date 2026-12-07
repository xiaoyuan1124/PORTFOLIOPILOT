import type {PortfolioActivity} from "./types";
/** Only explicitly recorded batches clear an execution. A date passing is not evidence. */
export function settledTaiwanTradeIds(activities:readonly PortfolioActivity[],through?:string){
 const ids=new Set<string>();
 for(const a of activities)if(a.type==="settlement"&&a.settlementBatch&&(!through||a.date<=through))for(const id of a.settlementBatch.tradeIds)ids.add(id);
 return ids;
}
export function unsettledTaiwanTrades(activities:readonly PortfolioActivity[],through?:string){
 const settled=settledTaiwanTradeIds(activities,through);
 return activities.filter(a=>a.settlement?.status==="pending"&&(!through||a.date<=through)&&!settled.has(a.id));
}
