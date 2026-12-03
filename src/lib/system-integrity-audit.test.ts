import {describe,it,expect} from "vitest";
import type {AppState,Holding} from "./types";
import {emptyState} from "./demo-data";
import {localDateKey} from "./calc";
import {applyOpeningBuy,applyManagedTrade} from "./trade-inventory";
import {nextCashSnapshot} from "./cash-account";
import {parseHoldingsCsv,holdingsToCsv} from "./local-data";
import {recordHistoricalTrade} from "./historical-trade";
import {historicalTradeGroups,previewHistoricalTradeReconciliation} from "./historical-trade-reconciliation";

const stock:Holding={id:"s",symbol:"2330",name:"fixture",market:"TW",type:"stock",quantity:10,price:100,averageCost:90,currency:"TWD",sector:"fixture",account:"A"};
const cash:Holding={id:"c",symbol:"CASH-TWD",name:"cash",market:"TW",type:"cash",quantity:1,price:10000,averageCost:10000,currency:"TWD",sector:"cash",account:"A"};
const state:AppState={...emptyState,holdings:[stock,cash]};
const common=()=>({id:"trade",date:localDateKey(),cashHoldingId:"c",quantity:1,price:100,fee:0,tax:0,fxRate:1,note:""});
const newPosition={...stock,id:"new",symbol:"2454"};
const csvHeader="symbol,name,market,type,quantity,price,averageCost,currency,sector,account";
const csv=(quantity:string,price:string,cost:string)=>csvHeader+"\nCASH-TWD,cash,TW,cash,"+quantity+","+price+","+cost+",TWD,cash,A";
describe("system integrity regression",()=>{
 it("rejects new position ID collision with a security or cash before any write",()=>{
  const before=JSON.stringify(state);
  for(const id of ["s","c",""])expect(()=>applyOpeningBuy(state,{...common(),position:{...newPosition,id}})).toThrow(/識別/);
  expect(JSON.stringify(state)).toBe(before);
 });
 it("rejects duplicate transaction ID at both shared engine entries",()=>{
  const first=applyManagedTrade(state,{...common(),type:"buy",holdingId:"s"});
  const before=JSON.stringify(first);
  expect(()=>applyManagedTrade(first,{...common(),type:"sell",holdingId:"s"})).toThrow(/識別/);
  expect(()=>applyOpeningBuy(first,{...common(),position:newPosition})).toThrow(/識別/);
  expect(JSON.stringify(first)).toBe(before);
 });
 it("rejects fractional or unsafe Taiwan shares in every trading entry while keeping US fractions",()=>{
  for(const quantity of [0.5,Number.MAX_SAFE_INTEGER+1]){
   expect(()=>applyManagedTrade(state,{...common(),quantity,type:"buy",holdingId:"s"})).toThrow(/安全整數/);
   expect(()=>applyOpeningBuy(state,{...common(),quantity,position:newPosition})).toThrow(/安全整數/);
   expect(()=>recordHistoricalTrade(state,{...common(),date:"2020-01-02",market:"TW",symbol:"2330",account:"A",type:"buy",quantity})).toThrow(/安全整數/);
  }
  const us:AppState={...state,holdings:[{...stock,market:"US",currency:"USD",symbol:"VOO"},{...cash,market:"US",currency:"USD",symbol:"CASH-USD"}]};
  expect(applyManagedTrade(us,{...common(),type:"buy",holdingId:"s",quantity:.5,fxRate:32}).holdings[0]?.quantity).toBe(10.5);
 });
 it("rejects nonfinite resulting cash balance, transaction value or accumulated share count",()=>{
  expect(()=>nextCashSnapshot({...cash,price:Number.MAX_VALUE},Number.MAX_VALUE)).toThrow(/安全計算/);
  expect(()=>applyOpeningBuy(state,{...common(),position:newPosition,quantity:2,price:Number.MAX_VALUE})).toThrow(/淨額/);
  expect(()=>applyManagedTrade({...state,holdings:[{...stock,quantity:Number.MAX_SAFE_INTEGER},cash]},{...common(),type:"buy",holdingId:"s"})).toThrow(/安全計算/);
 });
 it("rejects empty numeric cells, ambiguous duplicate columns and empty files, preserves explicit zero",()=>{
  for(const row of [csv("1","","0"),csv("1","0",""),csv("1"," ","0")])expect(()=>parseHoldingsCsv(row)).toThrow(/不可空白/);
  expect(()=>parseHoldingsCsv(csvHeader+",price\nCASH-TWD,cash,TW,cash,1,100,100,TWD,cash,A,0")).toThrow(/重複欄位/);
  expect(()=>parseHoldingsCsv(csvHeader)).toThrow(/沒有可匯入/);
  expect(parseHoldingsCsv(csv("1","0","0"))[0]).toMatchObject({price:0,averageCost:0});
  expect(()=>parseHoldingsCsv(csv("1","0x10","0"))).toThrow(/數字格式/);
  const tiny={...stock,market:"US" as const,currency:"USD" as const,symbol:"VOO",quantity:1e-8};
  expect(parseHoldingsCsv(holdingsToCsv([tiny]))[0]?.quantity).toBe(1e-8);
 });
 it("refuses inconsistent historical currency or overflowing current basis instead of hiding it",()=>{
  const historical=recordHistoricalTrade(state,{...common(),date:"2020-01-02",market:"TW",symbol:"2330",account:"A",type:"buy",quantity:10,price:90});
  const key=historicalTradeGroups(historical)[0]!.key;
  const preview=(s:AppState)=>previewHistoricalTradeReconciliation(s,key,true,"2026-12-03");
  expect(preview(historical).reconciled).toBe(true);
  expect(()=>preview({...historical,activities:[{...historical.activities[0]!,currency:"USD"}]})).toThrow(/幣別/);
  expect(()=>preview({...historical,holdings:[{...stock,quantity:Number.MAX_VALUE,averageCost:Number.MAX_VALUE},cash]})).toThrow(/溢位/);
 });
});
