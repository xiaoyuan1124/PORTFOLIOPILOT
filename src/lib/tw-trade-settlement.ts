import type {AppState,PortfolioActivity} from "./types";
import {localDateKey,portfolioStateSummary} from "./calc";
import {unsettledTaiwanTrades} from "./settlement-links";
import {nextCashSnapshot,replaceHoldingSnapshot,holdingSnapshotEqual,activityTouchesCashHolding} from "./cash-account";
import {hasLaterRecordedActivity} from "./activity-order";
import {accountName} from "./local-data";

/** A pending trade stays pending until actual settlement is confirmed.
 * Calendar time alone never proves that the bank has debited or credited cash.
 */
export function pendingTaiwanSettlement(activities:readonly PortfolioActivity[],through?:string){
 const accounts=new Map<string,{account:string;payable:number;receivable:number;net:number}>();
 let payable=0,receivable=0;
 for(const a of unsettledTaiwanTrades(activities,through)){
  const delta=a.settlement!.deltaTwd;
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
 return {...portfolioStateSummary(state),pending:pendingTaiwanSettlement(state.activities)};
}

/** Optional reconciliation of a confirmed bank settlement. No deposits are created.
 * Nonzero settlement requires an existing matching tracked cash account; zero-net
 * batches require no cash account. Never guess bank movements or settlement dates.
 */
export function confirmTaiwanSettlement(state:AppState,input:{id:string;date:string;tradeIds:string[];cashHoldingId?:string}):AppState{
 if(input.date!==localDateKey()||!input.id.trim()||state.activities.some(a=>a.id===input.id))throw Error("交割確認須為今日實際入扣款，識別不可重複。");
 const ids=new Set(input.tradeIds);
 if(!ids.size||ids.size!==input.tradeIds.length)throw Error("請選擇不重複的待交割交易。");
 const rows=unsettledTaiwanTrades(state.activities,input.date).filter(a=>ids.has(a.id));
 if(rows.length!==ids.size||rows.some(a=>a.date>=input.date))throw Error("交易不存在、已核銷，或成交日尚未結束。");
 const account=accountName(rows[0]!.account);
 if(rows.some(a=>accountName(a.account).toLowerCase()!==account.toLowerCase()))throw Error("不可跨券商核銷。");
 if(new Set(rows.map(a=>a.date)).size!==1)throw Error("僅可合併同一成交日的交割款項。");
 const net=rows.reduce((sum,a)=>sum+a.settlement!.deltaTwd,0);
 if(!Number.isFinite(net))throw Error("交割金額無效。");
 let cash:NonNullable<PortfolioActivity["settlementBatch"]>["cash"];
 if(net!==0){
  const matches=state.holdings.filter(h=>h.id===input.cashHoldingId&&h.type==="cash"&&h.currency==="TWD"&&accountName(h.account).toLowerCase()===account.toLowerCase());
  if(matches.length!==1)throw Error("僅可核銷已追蹤的同券商台幣現金；不建立入金。");
  const before=matches[0]!,after=nextCashSnapshot(before,net);
  cash={cashHoldingId:before.id,before:{...before},after};
 }else if(input.cashHoldingId)throw Error("零淨額交割不需要現金帳戶。");
 const event:PortfolioActivity={id:input.id,date:input.date,type:"settlement",symbol:"",amount:Math.abs(net),currency:"TWD",fxRate:1,quantity:0,price:0,note:"已確認實際交割",account,settlementBatch:{tradeIds:rows.map(a=>a.id),netTwd:net,...(cash?{cash}:{})}};
 return {...state,holdings:cash?replaceHoldingSnapshot(state.holdings,cash.cashHoldingId,cash.after):state.holdings,activities:[...state.activities,event]};
}
export function revertTaiwanSettlement(state:AppState,id:string):AppState{
 const event=state.activities.find(a=>a.id===id&&a.type==="settlement"),batch=event?.settlementBatch;
 if(!event||!batch)throw Error("找不到交割紀錄。");
 if(state.activities.at(-1)?.id!==id)throw Error("僅可撤銷最後一筆交割，避免影響後續現金流及 TWR。");
 const cash=batch.cash;
 if(cash&&(hasLaterRecordedActivity(state.activities,event,a=>activityTouchesCashHolding(a,cash.cashHoldingId))||!holdingSnapshotEqual(state.holdings.find(h=>h.id===cash.cashHoldingId),cash.after)))throw Error("現金餘額已變更，無法安全撤銷交割。");
 return {...state,holdings:cash?replaceHoldingSnapshot(state.holdings,cash.cashHoldingId,cash.before):state.holdings,activities:state.activities.filter(a=>a.id!==id)};
}
