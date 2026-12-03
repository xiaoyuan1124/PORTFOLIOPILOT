import {describe,it,expect} from "vitest";
import type {AppState,Holding,PortfolioActivity} from "./types";
import {localDateKey} from "./calc";
import {applyManagedTrade,applyOpeningBuy} from "./trade-inventory";
import {recordHistoricalTrade} from "./historical-trade";
import {summarizePnlSources,pnlSourceRows} from "./pnl-sources";
const today=localDateKey();
const holding:Holding={id:"h",symbol:"2330",name:"fixture",market:"TW",type:"stock",quantity:10,price:120,averageCost:100,currency:"TWD",sector:"fixture",account:"A"};
const cash:Holding={id:"c",symbol:"CASH-TWD",name:"cash",market:"TW",type:"cash",quantity:1,price:10000,averageCost:10000,currency:"TWD",sector:"cash",account:"A"};
const base:AppState={holdings:[holding,cash],etfCompositions:[],journal:[],activities:[],snapshots:[],usdTwd:32};
const activity=(id:string,type:PortfolioActivity["type"],amount:number):PortfolioActivity=>({id,date:today,type,symbol:"",amount,currency:"TWD",fxRate:1,quantity:0,price:0,note:"",account:"A"});
const report=(state:AppState,accountScoped=false)=>summarizePnlSources(state.holdings,state.activities,state.activities,32,today,accountScoped);
describe("P&L source summary",()=>{
 it("keeps fees embedded in realized and average cost rather than deducting twice",()=>{
  const sold=applyManagedTrade(base,{id:"sale",date:today,type:"sell",holdingId:"h",cashHoldingId:"c",quantity:4,price:120,fee:5,tax:3,fxRate:1,note:""});
  const p=report({...sold,activities:[...sold.activities,activity("div","dividend",10),activity("fee","fee",2),activity("deposit","deposit",1000)]});
  expect(p).toMatchObject({priceGainTwd:120,realizedManagedTwd:72,dividendsTwd:10,standaloneFeesTwd:2,tradeFeesTwd:5,tradeTaxesTwd:3,recognizedSaleCount:1,unknownSaleCount:0,totalReturnTwd:null});
  expect(pnlSourceRows(p).find(x=>x.label==="獨立費用")?.value).toBe(-2);
 });
 it("identifies ledger-only historical sales without recognizing fictional realized P&L",()=>{
  const state=recordHistoricalTrade(base,{id:"old",date:"2020-01-01",type:"sell",market:"TW",symbol:"2330",account:"A",quantity:1,price:120,fee:1,tax:2,fxRate:1,note:""});
  expect(report(state)).toMatchObject({historicalSaleCount:1,unknownSaleCount:1,recognizedSaleCount:0,realizedManagedTwd:0,tradeFeesTwd:1,tradeTaxesTwd:2,totalReturnTwd:null});
 });
 it("separates verified USD reference FX from current-rate price P&L",()=>{
  const usdCash:Holding={...cash,market:"US",currency:"USD",symbol:"CASH-USD"};
  const {quantity:unusedQ,averageCost:unusedC,...draft}={...holding,market:"US" as const,currency:"USD" as const,symbol:"VOO"};
  expect(unusedQ+unusedC).toBe(110);
  const state=applyOpeningBuy({...base,holdings:[usdCash]},{id:"open",date:today,cashHoldingId:"c",position:draft,quantity:2,price:100,fee:0,tax:0,fxRate:30,note:""});
  expect(report(state)).toMatchObject({priceGainTwd:1280,recordedFxGainTwd:400,usdCoveredCount:1,usdEligibleCount:1,totalReturnTwd:null});
  expect(report({...state,activities:[]})).toMatchObject({recordedFxGainTwd:null,usdCoveredCount:0,usdUnverifiedValueTwd:7680});
 });
 it("excludes malformed and future dates and withholds cross-account FX delta",()=>{
  const p=report({...base,activities:[{...activity("bad","dividend",500),date:"2020-02-30"},{...activity("future","fee",100),date:"2099-01-01"}]},true);
  expect(p).toMatchObject({dividendsTwd:0,standaloneFeesTwd:0,rejectedDateCount:2,conversionDeltaTwd:null});
 });
});
