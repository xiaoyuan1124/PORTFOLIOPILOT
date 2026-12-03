import type {AppState,PortfolioActivity} from "./types";
import {recordHistoricalTrade} from "./historical-trade";
import {localDateKey} from "./calc";
import {accountName} from "./local-data";
import {activitySchema} from "./schema";
export type HistoricalCorrection={quantity:number;price:number;fee:number;tax:number;fxRate:number;note:string};
export function canCorrectManualHistory(state:AppState,a:PortfolioActivity){
 const h=a.historicalTrade;
 return Boolean(h?.mode==="ledger_only"&&!h.importSource&&!h.importFingerprint&&!h.importBatchId&&!h.importFileName&&(a.type==="buy"||a.type==="sell")&&a.date<localDateKey()&&a.currency===(h.market==="TW"?"TWD":"USD")&&!a.inventoryImpact&&!a.cashImpact&&!a.cashFxImpact&&!a.cashTransferImpact&&!a.positionTransferImpact&&a.preFlowValueTwd===undefined&&!a.preFlowValueSource&&state.activities.filter(x=>x.id===a.id).length===1);
}
export function correctManualHistory(state:AppState,expected:PortfolioActivity,input:HistoricalCorrection):AppState{
 const original=state.activities.find(a=>a.id===expected.id);
 if(!original||JSON.stringify(original)!==JSON.stringify(expected)||!canCorrectManualHistory(state,original))throw Error("只能更正手動補登且未連動的歷史成交；資料已變動或來源不可修改。");
 const h=original.historicalTrade!;
 // Reconstructed NAV may have been confirmed using a historic inventory
 // assumption. Do not permit economic edits while that evidence is present.
 const economicChanged=input.quantity!==original.quantity||input.price!==original.price||input.fee!==h.fee||input.tax!==h.tax||(original.currency==="USD"&&input.fxRate!==original.fxRate);
 if(economicChanged&&state.snapshots.some(s=>s.date>=original.date&&s.origin==="reconstructed"))throw Error("此日期後已有歷史回推淨值，暫不允許更改成交數值，以免快照與新紀錄不一致。可修改備註。");
 const other=state.activities.filter(a=>a.id!==original.id);
 const candidate=recordHistoricalTrade({...state,activities:other},{...input,id:original.id,date:original.date,type:original.type as "buy"|"sell",market:h.market,symbol:original.symbol,account:accountName(original.account)}).activities.at(-1)!;
 if(economicChanged&&other.some(a=>(a.type==="buy"||a.type==="sell")&&a.type===candidate.type&&a.date===candidate.date&&a.currency===candidate.currency&&a.symbol.trim().toUpperCase()===candidate.symbol&&accountName(a.account).toLowerCase()===accountName(candidate.account).toLowerCase()&&a.quantity===candidate.quantity&&a.price===candidate.price))throw Error("疑似與另一筆成交重複，請核對券商紀錄。");
 const updated=activitySchema.parse({...candidate,...(original.time?{time:original.time}:{})});
 return {...state,activities:state.activities.map(a=>a.id===original.id?updated:a)};
}
