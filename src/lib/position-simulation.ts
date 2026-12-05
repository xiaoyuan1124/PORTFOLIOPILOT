import type {AppState,EtfComposition} from "./types";
import {localDateKey} from "./calc";
import {applyQuickTrade} from "./quick-trade";
import {calculatePortfolioRisk} from "./portfolio-risk";
export type ScenarioTrade={holdingId:string;type:"buy"|"sell";quantity:number;price:number;fee:number;tax:number;funding:number};
/** Ordered hypothetical trades. No storage, callbacks, or mutation of the input. */
export function simulatePositions(state:AppState,inputs:readonly ScenarioTrade[],compositions:EtfComposition[]=state.etfCompositions){
 if(!inputs.length||inputs.length>20)throw Error("請輸入 1 至 20 筆模擬交易。");
 let working=state;
 const changes:{holdingId:string;quantityBefore:number;quantityAfter:number}[]=[];
 for(const [index,input] of inputs.entries()){
  const holding=working.holdings.find(h=>h.id===input.holdingId&&h.type!=="cash");
  if(!holding)throw Error("第 "+(index+1)+" 筆：找不到既有部位。");
  let id="scenario-preview-"+index;while(working.activities.some(a=>a.id===id||a.id===id+"-fund")||working.holdings.some(h=>h.id===id+"-cash"))id+="-";
  try{working=applyQuickTrade(working,{...input,id,date:localDateKey(),fxRate:holding.currency==="USD"?state.usdTwd:1,fundingConfirmed:true,note:"試算（不儲存）"});}
  catch(e){throw Error("第 "+(index+1)+" 筆："+(e instanceof Error?e.message:"試算失敗"));}
  changes.push({holdingId:holding.id,quantityBefore:holding.quantity,quantityAfter:working.holdings.find(h=>h.id===holding.id)?.quantity??0});
 }
 return {before:calculatePortfolioRisk(state.holdings,compositions,state.usdTwd),after:calculatePortfolioRisk(working.holdings,compositions,state.usdTwd),changes};
}
export function simulatePosition(state:AppState,input:ScenarioTrade){
 const r=simulatePositions(state,[input]);return {...r,quantityBefore:r.changes[0]!.quantityBefore,quantityAfter:r.changes[0]!.quantityAfter};
}
