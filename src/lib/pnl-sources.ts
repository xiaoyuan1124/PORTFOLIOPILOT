import type {Holding,PortfolioActivity} from "./types";
import {ledgerEconomicsSummary} from "./performance";
import {analyzeUsdFxAttribution} from "./usd-fx-attribution";
import {realizedManagedTradePnlTwd} from "./trade-inventory";
const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function summarizePnlSources(holdings:Holding[],scopedActivities:PortfolioActivity[],allActivities:PortfolioActivity[],fx:number,asOf:string,accountScoped=false){
 const securities=holdings.filter(h=>h.type!=="cash");
 const valuesValid=Number.isFinite(fx)&&fx>0&&securities.every(h=>[h.quantity,h.price,h.averageCost].every(n=>Number.isFinite(n)&&n>=0));
 const priceGain=valuesValid?securities.reduce((s,h)=>s+h.quantity*(h.price-h.averageCost)*(h.currency==="USD"?fx:1),0):null;
 const fxBasis=analyzeUsdFxAttribution(holdings,allActivities,fx,asOf);
 const rows=scopedActivities.filter(a=>validDate(a.date)&&a.date<=asOf);
 const rejectedDateCount=scopedActivities.filter(a=>!validDate(a.date)||a.date>asOf).length;
 const ledger=ledgerEconomicsSummary(rows);
 const sales=rows.filter(a=>a.type==="sell");
 const recognizedSales=sales.filter(a=>a.inventoryImpact?.kind==="trade"&&Number.isFinite(a.inventoryImpact.realizedPnl)&&(a.currency!=="USD"||Number.isFinite(a.fxRate)&&a.fxRate>0));
 const historicalSaleCount=sales.filter(a=>a.historicalTrade?.mode==="ledger_only").length;
 const unknownSaleCount=sales.length-recognizedSales.length;
 const recordedFxGain=fxBasis.explainedCount?fxBasis.fxImpactTwd:null;
 // Trade charges are already embedded in managed cost/proceeds. Never subtract
 // the full ledger charge total again. Historical ledger-only fees may not be
 // represented in imported cost; show them separately, not as an invented P&L.
 const finite=(n:number)=>Number.isFinite(n)?n:null;
 return {
  priceGainTwd:priceGain===null?null:finite(priceGain),
  realizedManagedTwd:finite(realizedManagedTradePnlTwd(recognizedSales)),
  recognizedSaleCount:recognizedSales.length,unknownSaleCount,historicalSaleCount,rejectedDateCount,
  dividendsTwd:finite(ledger.dividendsTwd),standaloneFeesTwd:finite(ledger.standaloneFeesTwd),
  tradeFeesTwd:finite(ledger.tradeFeesTwd),tradeTaxesTwd:finite(ledger.tradeTaxesTwd),
  recordedFxGainTwd:recordedFxGain===null?null:finite(recordedFxGain),
  usdCoveredCount:fxBasis.explainedCount,usdEligibleCount:fxBasis.eligibleCount,
  usdUnverifiedValueTwd:finite(fxBasis.unknownValueTwd),
  // A two-account conversion cannot be allocated to just one account.
  conversionDeltaTwd:accountScoped?null:finite(ledger.fxConversionValuationDeltaTwd),
  // No lifetime total or residual: opening assets, historical sales,
  // realized/cash FX and missing ledger events may not be known.
  totalReturnTwd:null
 };
}
export type PnlSources=ReturnType<typeof summarizePnlSources>;
export function pnlSourceRows(p:PnlSources){
 return [
  {label:"目前持股價格損益",value:p.priceGainTwd,detail:"現價匯率換算成本，包含買進成本費用"},
  {label:"連動交易已實現損益",value:p.realizedManagedTwd,detail:"平均成本法，依賣出記錄匯率換算；已含費稅"},
  {label:"已記錄股息收入",value:p.dividendsTwd,detail:"依紀錄匯率換算"},
  {label:"獨立費用",value:p.standaloneFeesTwd===null?null:-p.standaloneFeesTwd,detail:"不含已計入交易成本的手續費及稅"},
  {label:"美元持股匯率影響（已核對部分）",value:p.recordedFxGainTwd,detail:"交易參考匯率；不是實際換匯收益"},
  {label:"換匯當下估值差額",value:p.conversionDeltaTwd,detail:"全組合參考估值；不是現金累積匯率損益"},
  {label:"交易手續費（成本資訊）",value:p.tradeFeesTwd,detail:"含補登紀錄，勿再次從損益扣除"},
  {label:"交易稅（成本資訊）",value:p.tradeTaxesTwd,detail:"含補登紀錄，勿再次從損益扣除"}
 ];
}
