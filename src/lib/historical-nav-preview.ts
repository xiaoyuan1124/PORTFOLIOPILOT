import type {AppState,Holding,PortfolioActivity} from "./types";
import {validDate} from "./stock-decision";
import {unsettledTaiwanTrades} from "./settlement-links";
import type {TwPriceHistoryIndex,TwPriceHistorySeries} from "./price-history-data";
type Patch={id:string;before:Holding|null;after:Holding|null};
type Identity={market:"TWSE"|"TPEx";code:string};
function match(a:Holding|null,b:Holding|null){
 if(!a||!b)return a===b;
 return a.id===b.id&&a.market===b.market&&a.symbol===b.symbol&&a.type===b.type&&a.currency===b.currency&&(a.account??"")===(b.account??"")&&a.quantity===b.quantity&&(a.type==="cash"?a.price===b.price:a.averageCost===b.averageCost);
}
function patches(a:PortfolioActivity):Patch[]{
 if(a.type==="settlement"){const cash=a.settlementBatch?.cash;if(!a.settlementBatch)throw Error("交割核銷缺紀錄："+a.date);return cash?[{id:cash.cashHoldingId,before:cash.before,after:cash.after}]:[];}
 if(a.historicalTrade)throw Error("存在僅記帳的歷史交易："+a.date);
 if(a.type==="buy"||a.type==="sell"){
  if(a.inventoryImpact?.kind!=="trade"||(!a.cashImpact&&!a.settlement))throw Error("交易缺庫存或現金／交割異動紀錄："+a.date);
  return [{id:a.inventoryImpact.holdingId,before:a.inventoryImpact.before,after:a.inventoryImpact.after},...(a.cashImpact?[{id:a.cashImpact.cashHoldingId,before:a.cashImpact.before,after:a.cashImpact.after}]:[])];
 }
 if(a.type==="corporate_action"){
  const i=a.inventoryImpact;
  if(i?.kind!=="corporate_action")throw Error("公司行動缺異動紀錄："+a.date);
  return [{id:i.holdingId,before:i.before,after:i.after}];
 }
 if(a.type==="position_transfer"){
  const i=a.positionTransferImpact;
  if(!i)throw Error("股票轉帳缺紀錄："+a.date);
  return [{id:i.sourceHoldingId,before:i.sourceBefore,after:i.sourceAfter},{id:i.destinationHoldingId,before:i.destinationBefore,after:i.destinationAfter}];
 }
 if(a.type==="transfer"||a.type==="fx_conversion"){
  const i=a.type==="transfer"?a.cashTransferImpact:a.cashFxImpact;
  if(!i)throw Error("現金轉移缺紀錄："+a.date);
  return [{id:i.fromCashHoldingId,before:i.fromBefore,after:i.fromAfter},{id:i.toCashHoldingId,before:i.toBefore,after:i.toAfter}];
 }
 const i=a.cashImpact;
 if(!i)throw Error("現金流缺餘額異動紀錄："+a.date);
 return [{id:i.cashHoldingId,before:i.before,after:i.after}];
}
// Current inventory is an anchor, not proof of complete history. Caller must
// attest all changes after the requested day are recorded and no manual edits.
export function reverseInventoryAtClose(state:AppState,date:string,today:string){
 if(!validDate(date)||!validDate(today)||date>=today)throw Error("請選擇有效的過去日期。");
 const evidence=[...state.activities.map(a=>a.date),...state.snapshots.map(s=>s.date)].filter(d=>validDate(d)&&d<=today).sort();
 if(!evidence.length||date<evidence[0]!)throw Error("所選日期早於本機紀錄可支持的範圍。");
 if(state.activities.some(a=>!validDate(a.date)||a.date>today))throw Error("存在未來或無效日期的交易，請先核對。");
 const inventory=new Map(state.holdings.map(h=>[h.id,h]));
 if(inventory.size!==state.holdings.length)throw Error("持股識別重複。");
 const later=state.activities.map((a,i)=>({a,i})).filter(({a})=>a.date>date).sort((x,y)=>y.a.date.localeCompare(x.a.date)||y.i-x.i);
 for(const {a} of later){
  const changes=patches(a);
  if(new Set(changes.map(p=>p.id)).size!==changes.length)throw Error("同一異動包含重複帳戶："+a.date);
  for(const p of changes){
   if((p.before&&p.before.id!==p.id)||(p.after&&p.after.id!==p.id)||!match(inventory.get(p.id)??null,p.after))throw Error("庫存／現金異動鏈與目前資料不符："+a.date+"；可能有手動修改或缺漏交易。");
  }
  for(const p of changes){if(p.before)inventory.set(p.id,p.before);else inventory.delete(p.id);}
 }
 return {holdings:[...inventory.values()],reversed:later.length,pendingSettlementTwd:unsettledTaiwanTrades(state.activities,date).reduce((sum,a)=>sum+a.settlement!.deltaTwd,0)};
}
export function historicalIdentities(holdings:readonly Holding[]):Identity[]{
 const ids=new Map<string,Identity>();
 for(const h of holdings){
  if(h.currency!=="TWD"||h.market!=="TW")throw Error("此版本僅支援台幣資產；缺少美股及歷史匯率來源，不產生部分淨值。");
  if(h.type==="cash")continue;
  if(h.priceSource!=="TWSE"&&h.priceSource!=="TPEx")throw Error(h.symbol+" 缺少可辨識的官方市場。");
  const code=h.symbol.trim().toUpperCase();
  ids.set(h.priceSource+":"+code,{market:h.priceSource,code});
 }
 return [...ids.values()];
}
export function valueHistoricalInventory(holdings:readonly Holding[],date:string,index:Pick<TwPriceHistoryIndex,"generatedAt"|"failed">,series:ReadonlyMap<string,TwPriceHistorySeries>,pendingSettlementTwd=0){
 historicalIdentities(holdings);
 let total=0,cost=0;
 const lines:{symbol:string;quantity:number;close:number;value:number}[]=[];
 for(const h of holdings){
  let close=h.price;
  if(h.type!=="cash"){
   const key=h.priceSource+":"+h.symbol.trim().toUpperCase(),s=series.get(key);
   if(!s||s.generatedAt!==index.generatedAt||s.market!==h.priceSource||s.symbol!==h.symbol.trim().toUpperCase()||index.failed.some(f=>f.market===s.market&&f.date===date))throw Error(h.symbol+" 官方歷史資料版本或交易日不完整。");
   const prices=[...new Set(s.points.filter(p=>p[0]===date).map(p=>p[1]))];
   if(prices.length!==1||!Number.isFinite(prices[0])||prices[0]!<=0)throw Error(h.symbol+" 沒有所選日期唯一可用的官方收盤價。");
   close=prices[0]!;
  }
  const value=h.quantity*close;
  total+=value;cost+=h.type==="cash"?value:h.quantity*h.averageCost;
  lines.push({symbol:h.symbol,quantity:h.quantity,close,value});
 }
 if(!Number.isFinite(total)||!Number.isFinite(cost)||total<0||cost<0)throw Error("估值無效。");
 if(!Number.isFinite(pendingSettlementTwd)||!Number.isFinite(total+pendingSettlementTwd)||!Number.isFinite(cost+pendingSettlementTwd))throw Error("歷史交割估值無效。");
 total+=pendingSettlementTwd;cost+=pendingSettlementTwd;
 if(pendingSettlementTwd!==0)lines.push({symbol:"待交割淨額",quantity:1,close:pendingSettlementTwd,value:pendingSettlementTwd});
 return {date,total,cost,gain:total-cost,lines,generation:index.generatedAt};
}
