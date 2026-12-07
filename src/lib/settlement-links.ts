import type {AppState,Holding,PortfolioActivity} from "./types";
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

/** Default only when this broker has no tracked TWD cash. Never reinterpret old events. */
export function isTaiwanSecuritiesOnly(state:AppState,security:Pick<Holding,"market"|"currency"|"account">){
 const key=(security.account?.trim()||"預設帳戶").toLowerCase();
 return security.market==="TW"&&security.currency==="TWD"&&!state.holdings.some(h=>h.type==="cash"&&h.currency==="TWD"&&(h.account?.trim()||"預設帳戶").toLowerCase()===key);
}
export function securitiesOnlyFlowTwd(a:PortfolioActivity){
 return a.settlement?.status==="untracked"?-a.settlement.deltaTwd:0;
}
