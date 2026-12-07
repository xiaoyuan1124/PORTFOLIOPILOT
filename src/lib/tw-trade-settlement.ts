import type {AppState,PortfolioActivity} from "./types";
import {portfolioSummary} from "./calc";
import {accountName} from "./local-data";

/** A pending trade stays pending until actual settlement is confirmed.
 * Calendar time alone never proves that the bank has debited or credited cash.
 */
export function pendingTaiwanSettlement(activities:readonly PortfolioActivity[],through?:string){
 const accounts=new Map<string,{account:string;payable:number;receivable:number;net:number}>();
 let payable=0,receivable=0;
 for(const a of activities){
  if(a.settlement?.status!=="pending"||(through&&a.date>through))continue;
  const delta=a.settlement.deltaTwd;
  if(!Number.isFinite(delta))throw Error("待交割金額無效");
  const account=accountName(a.account),key=account.toLowerCase();
  const row=accounts.get(key)??{account,payable:0,receivable:0,net:0};
  if(delta<0){payable-=delta;row.payable-=delta;}else{receivable+=delta;row.receivable+=delta;}
  row.net=row.receivable-row.payable;accounts.set(key,row);
 }
 const net=receivable-payable;
 if(![payable,receivable,net].every(Number.isFinite))throw Error("待交割合計超出安全範圍");
 return {payable,receivable,net,accounts:[...accounts.values()]};
}
/** Opt-in accounting boundary. Settlement offsets both NAV and cost, not investment gain. */
export function settlementAdjustedSummary(state:AppState){
 const raw=portfolioSummary(state.holdings,state.usdTwd);
 const pending=pendingTaiwanSettlement(state.activities);
 const total=raw.total+pending.net,cost=raw.cost+pending.net;
 return {...raw,total,cost,gain:raw.gain,gainPct:cost>0?raw.gain/cost*100:0,pending};
}
