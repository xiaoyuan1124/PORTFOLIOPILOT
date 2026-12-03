import {describe,it,expect} from "vitest";
import type {AppState,Holding,PortfolioActivity} from "./types";
import {recordHistoricalTrade} from "./historical-trade";
import {historicalTradeGroups,previewHistoricalTradeReconciliation} from "./historical-trade-reconciliation";
const today="2026-12-03";
const holding:Holding={id:"h",symbol:"2330",name:"fixture",market:"TW",type:"stock",quantity:5,price:120,averageCost:101,currency:"TWD",sector:"fixture",account:"A"};
const base:AppState={holdings:[holding],etfCompositions:[],journal:[],activities:[],snapshots:[],usdTwd:32};
function record(state:AppState,id:string,date:string,type:"buy"|"sell",quantity:number,price:number,fee:number=0,tax:number=0){
 return recordHistoricalTrade(state,{id,date,type,market:"TW",symbol:"2330",account:"A",quantity,price,fee,tax,fxRate:1,note:""});
}
function complete(){
 return record(record(base,"buy","2020-01-02","buy",10,100,10),"sell","2020-01-03","sell",5,120,5,3);
}
const preview=(state:AppState,confirmed=true)=>previewHistoricalTradeReconciliation(state,historicalTradeGroups(state)[0].key,confirmed,today);
describe("historical trade reconciliation",()=>{
 it("reconstructs average cost and net realized gains without altering the original state",()=>{
  const state=complete(),before=JSON.stringify(state),r=preview(state);
  expect(r).toMatchObject({quantity:5,basis:505,averageCost:101,realized:87,realizedTwd:87,reconciled:true});
  expect(JSON.stringify(state)).toBe(before);
 });
 it("requires explicit confirmation and detects unmatched current basis",()=>{
  expect(()=>preview(complete(),false)).toThrow(/確認/);
  expect(preview({...complete(),holdings:[{...holding,averageCost:99}]}).reconciled).toBe(false);
 });
 it("rejects oversells and unknown same-day buy/sell order",()=>{
  expect(()=>preview(record(base,"sell","2020-01-03","sell",5,120))).toThrow(/超過/);
  expect(()=>preview(record(record(base,"buy","2020-01-02","buy",10,100),"sell","2020-01-02","sell",5,120))).toThrow(/同日/);
 });
 it("rejects mixed managed or corporate action history",()=>{
  const state=complete();
  const trade=state.activities[0];
  expect(()=>preview({...state,activities:[...state.activities,{...trade,id:"legacy",historicalTrade:undefined}]})).toThrow(/不明來源/);
  expect(()=>preview({...state,activities:[...state.activities,{...trade,id:"split",type:"corporate_action",historicalTrade:undefined} as PortfolioActivity]})).toThrow(/股數調整/);
 });
 it("rejects impossible dates at entry",()=>{
  expect(()=>record(base,"bad","2020-02-30","buy",10,100)).toThrow(/YYYY-MM-DD/);
 });
 it("records realized loss after fees and keeps other accounts separate",()=>{
  const state=record(record(base,"buy","2020-01-02","buy",10,100,10),"sell","2020-01-03","sell",5,90,5,3);
  const other=recordHistoricalTrade(state,{id:"other",date:"2020-01-02",type:"sell",market:"TW",symbol:"2330",account:"Z",quantity:1,price:999,fee:0,tax:0,fxRate:1,note:""});
  expect(preview(other)).toMatchObject({realized:-63,quantity:5,reconciled:true});
 });
});
