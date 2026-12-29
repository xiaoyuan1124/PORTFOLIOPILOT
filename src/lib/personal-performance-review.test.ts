import {describe,it,expect} from "vitest";
import {matchedCapitalReview,historicalRoleReview} from "./personal-performance-review";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
import {emptyState} from "./demo-data";
import type {AppState,NetWorthSnapshot,PortfolioActivity,Holding} from "./types";
import type {BenchmarkSeries} from "./benchmark";
import {applyManagedTrade} from "./trade-inventory";
import {localDateKey} from "./calc";
const today="2026-12-30",start="2026-12-21",middle="2026-12-23",end="2026-12-29";
const snapshot=(date:string,total:number):NetWorthSnapshot=>({date,total,cost:total,gain:0,usdTwd:32});
const series:BenchmarkSeries={id:"TWSE:TAIEX-TR",symbol:"TAIEX-TR",name:"報酬指數",market:"TW",currency:"TWD",returnType:"total_return",provider:"TWSE",sourceName:"TWSE",sourceUrl:"https://www.twse.com.tw/",sourceUrlTemplate:"",fetchedAt:today,asOf:end,points:[{date:start,value:100},{date:middle,value:110},{date:end,value:120}]};
const deposit:PortfolioActivity={id:"d",date:middle,type:"deposit",amount:1100,currency:"TWD",fxRate:1,symbol:"",quantity:0,price:0,note:""};
const base:AppState={...emptyState,snapshots:[snapshot(start,10000),snapshot(end,13500)],activities:[deposit]};
describe("capital-matched benchmark scenario",()=>{
 it("compares identical recorded capital at each close and reconciles exact monetary residual",()=>{
  const r=matchedCapitalReview(base,series,today);
  expect(r).toMatchObject({status:"available",start,end,netExternal:1100,netScope:0,benchmarkEnd:13200,actualPnl:2400,benchmarkPnl:2100,residual:300});
  if(r.status==="available")expect(r.actualPnl).toBeCloseTo(r.benchmarkPnl+r.residual);
 });
 it("excludes estimated, provisional, today and nonmatching dates without inventing data",()=>{
  const r=matchedCapitalReview({...base,snapshots:[...base.snapshots,{...snapshot("2026-12-18",1),origin:"reconstructed"},{...snapshot(middle,1),provisional:true},snapshot(today,100000)]},series,today);
  expect(r).toMatchObject({status:"available",matchedSnapshots:2,start,end});
  expect(matchedCapitalReview({...base,snapshots:[snapshot(start,10000),{...snapshot(end,1),origin:"reconstructed"}]},series,today).status).toBe("insufficient");
 });
 it("fails closed for unsupported price index, missing flow date, duplicates and hypothetical borrowing",()=>{
  expect(matchedCapitalReview(base,{...series,returnType:"price_return"},today).status).toBe("insufficient");
  expect(matchedCapitalReview({...base,activities:[{...deposit,date:"2026-12-26"}]},series,today).status).toBe("insufficient");
  expect(matchedCapitalReview({...base,activities:[deposit,deposit]},series,today).status).toBe("insufficient");
  expect(matchedCapitalReview({...base,activities:[{...deposit,type:"withdrawal",amount:20000}]},series,today).status).toBe("insufficient");
 });
 it("separates securities-only flows from bank funding and disallows ledger-only trades",()=>{
  const h:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",currency:"TWD",type:"stock",quantity:10,price:100,averageCost:100,sector:"半導體"};
  const s=applyManagedTrade({...emptyState,holdings:[h]},{id:"sell",date:localDateKey(),type:"sell",holdingId:"h",cashHoldingId:"",deferTaiwanSettlement:true,securitiesOnly:true,quantity:1,price:110,fee:0,tax:0,fxRate:1,note:""});
  const sale={...s.activities.at(-1)!,date:middle};
  expect(matchedCapitalReview({...base,activities:[deposit,sale]},series,today)).toMatchObject({status:"available",netScope:-110,netExternal:1100});
  expect(matchedCapitalReview({...base,activities:[{...sale,inventoryImpact:undefined}]},series,today).status).toBe("insufficient");
 });
});
describe("historical accounting role",()=>{
 it("uses only earlier revision; same-day changes or missing historical rules remain unknown",()=>{
  const h:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",currency:"TWD",type:"stock",quantity:10,price:100,averageCost:100,sector:"半導體"};
  const s=applyManagedTrade({...emptyState,holdings:[h]},{id:"s",date:localDateKey(),type:"sell",holdingId:"h",cashHoldingId:"",deferTaiwanSettlement:true,securitiesOnly:true,quantity:1,price:110,fee:0,tax:0,fxRate:1,note:""});
  const a={...s.activities.at(-1)!,date:middle};
  const profile={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:2330"]},other={...profile,coreSymbols:["TW:0050"]};
  const state={...s,activities:[a],personalStrategy:other,personalStrategyRevisions:[{revision:1,savedAt:"2026-12-20T02:00:00Z",reason:"",profile},{revision:2,savedAt:"2026-12-24T02:00:00Z",reason:"",profile:other}]};
  expect(historicalRoleReview(state,today).groups[0]).toMatchObject({count:1,pnlTwd:10});
  expect(historicalRoleReview({...state,personalStrategyRevisions:[state.personalStrategyRevisions[0]!,{...state.personalStrategyRevisions[1]!,savedAt:"2026-12-22T18:00:00Z"}]},today).groups[2]).toMatchObject({count:1,pnlTwd:10});
  expect(historicalRoleReview({...state,personalStrategyRevisions:[]},today).groups[2]).toMatchObject({count:1,pnlTwd:10});
 });
});
