import type {AppState} from "./types";
import {localDateKey} from "./calc";
import {applyQuickTrade} from "./quick-trade";
import {calculatePortfolioRisk} from "./portfolio-risk";
/** Read-only scenario; the transient transaction state is never returned or saved. */
export function simulatePosition(state:AppState,input:{holdingId:string;type:"buy"|"sell";quantity:number;price:number;fee:number;tax:number;funding:number}){
 const holding=state.holdings.find(h=>h.id===input.holdingId&&h.type!=="cash");
 if(!holding)throw Error("請選擇既有部位。");
 let id="scenario-preview";while(state.activities.some(a=>a.id===id||a.id===id+"-fund")||state.holdings.some(h=>h.id===id+"-cash"))id+="-";
 const temporary=applyQuickTrade(state,{...input,id,date:localDateKey(),fxRate:holding.currency==="USD"?state.usdTwd:1,fundingConfirmed:true,note:"試算（不儲存）"});
 const before=calculatePortfolioRisk(state.holdings,state.etfCompositions,state.usdTwd);
 const after=calculatePortfolioRisk(temporary.holdings,state.etfCompositions,state.usdTwd);
 return {before,after,quantityBefore:holding.quantity,quantityAfter:temporary.holdings.find(h=>h.id===holding.id)?.quantity??0};
}
