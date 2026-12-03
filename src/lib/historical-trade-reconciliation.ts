import type {AppState,Market,PortfolioActivity} from "./types";
import {accountName} from "./local-data";
export type HistoryTradeGroup={market:Market;symbol:string;account:string;key:string};
const norm=(s:string)=>s.trim().toUpperCase();
const keyOf=(market:Market,symbol:string,account:string)=>JSON.stringify([market,norm(symbol),accountName(account).toLowerCase()]);
const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function historicalTradeGroups(state:AppState):HistoryTradeGroup[]{
 const groups=new Map<string,HistoryTradeGroup>();
 for(const a of state.activities){
  if(a.historicalTrade?.mode!=="ledger_only")continue;
  const market=a.historicalTrade.market,symbol=norm(a.symbol),account=accountName(a.account),key=keyOf(market,symbol,account);
  groups.set(key,{market,symbol,account,key});
 }
 return [...groups.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
const near=(a:number,b:number,tolerance:number)=>Math.abs(a-b)<=tolerance;
export function previewHistoricalTradeReconciliation(state:AppState,key:string,confirmedComplete:boolean,today:string){
 if(!confirmedComplete)throw Error("請確認從零持股起的所有成交及公司行動皆已核對。");
 const group=historicalTradeGroups(state).find(g=>g.key===key);
 if(!group||!validDate(today))throw Error("請選擇有效歷史交易標的。");
 const currency=group.market==="TW"?"TWD":"USD";
 const rows:PortfolioActivity[]=[];
 for(const a of state.activities){
  if(norm(a.symbol)!==group.symbol)continue;
  if(a.type==="corporate_action"||a.type==="position_transfer")throw Error("此標的有股數調整或移轉，暫不支援重建。");
  if(a.type!=="buy"&&a.type!=="sell")continue;
  // Ambiguous legacy trades or mixed managed trades must never be double counted.
  if(accountName(a.account).toLowerCase()!==group.account.toLowerCase())continue;
  if(a.historicalTrade?.market===group.market&&a.currency!==currency)throw Error("歷史成交市場與幣別不一致。");
  if(a.currency!==currency)continue;
  if(a.historicalTrade?.mode!=="ledger_only"||a.historicalTrade.market!==group.market||a.inventoryImpact||a.cashImpact)throw Error("此標的混有持股連動或不明來源交易，暫不重建。");
  rows.push(a);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date));
 const ids=new Set<string>(),fingerprints=new Set<string>(),daily=new Map<string,string>();
 let quantity=0,basis=0,realized=0,realizedTwd=0;
 const sales:{id:string;date:string;realized:number;realizedTwd:number}[]=[];
 for(const a of rows){
  if(!validDate(a.date)||a.date>=today||ids.has(a.id))throw Error("歷史成交日期或識別無效。");
  ids.add(a.id);
  if(daily.has(a.date)&&daily.get(a.date)!==a.type)throw Error("同日有買賣且缺少成交順序，暫不推算。");
  daily.set(a.date,a.type);
  const h=a.historicalTrade!;
  if(h.importFingerprint){if(fingerprints.has(h.importFingerprint))throw Error("歷史成交來源重複。");fingerprints.add(h.importFingerprint);}
  if(![a.quantity,a.price,a.amount,a.fxRate,h.fee,h.tax].every(Number.isFinite)||a.quantity<=0||a.price<=0||a.amount<=0||a.fxRate<=0||h.fee<0||h.tax<0||(currency==="TWD"&&(a.fxRate!==1||!Number.isSafeInteger(a.quantity))))throw Error("歷史成交數值無效。");
  const gross=a.quantity*a.price,amount=a.type==="buy"?gross+h.fee+h.tax:gross-h.fee-h.tax;
  if(!near(amount,a.amount,1e-6))throw Error("成交淨額與費稅不一致。");
  if(a.type==="buy"){quantity+=a.quantity;basis+=amount;}
  else{
   if(quantity<=0||a.quantity>quantity+1e-9)throw Error("歷史賣出超過已知持股；可能缺少起始庫存或成交。");
   const soldBasis=a.quantity*basis/quantity,pnl=amount-soldBasis,twd=pnl*a.fxRate;
   quantity-=a.quantity;basis-=soldBasis;realized+=pnl;realizedTwd+=twd;
   sales.push({id:a.id,date:a.date,realized:pnl,realizedTwd:twd});
   if(quantity<=1e-9){quantity=0;basis=0;}
  }
  if(![quantity,basis,realized,realizedTwd].every(Number.isFinite))throw Error("歷史成本重建數值溢位。");
 }
 const current=state.holdings.filter(h=>h.type!=="cash"&&h.market===group.market&&norm(h.symbol)===group.symbol&&accountName(h.account).toLowerCase()===group.account.toLowerCase());
 if(current.length>1||current.some(h=>h.currency!==currency||!Number.isFinite(h.quantity)||!Number.isFinite(h.averageCost)||h.quantity<0||h.averageCost<0))throw Error("目前持股識別或成本不一致。");
 const actualQuantity=current[0]?.quantity??0,actualBasis=actualQuantity*(current[0]?.averageCost??0);
 if(!Number.isFinite(actualBasis))throw Error("目前持股成本數值溢位。");
 return {group,currency,rows:rows.length,quantity,basis,averageCost:quantity>0?basis/quantity:null,realized,realizedTwd,sales,actualQuantity,actualBasis,reconciled:near(quantity,actualQuantity,1e-8)&&near(basis,actualBasis,.01)};
}
