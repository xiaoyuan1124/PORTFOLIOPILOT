import {describe,it,expect} from "vitest";
import {assessTradePlan,buildTradePlanJournal,type TradePlanInput} from "./personal-trade-plan";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
import {emptyState} from "./demo-data";
import type {Holding} from "./types";
const strategy={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"],coreTargetPct:80,satelliteMaxPct:10,positionMaxPct:5,sectorMaxPct:8,maxTradeLossTwd:1000,plannedStopPct:10};
const h=(id:string,symbol:string,value:number,type:Holding["type"]="stock",sector="半導體"):Holding=>({id,symbol,name:symbol,market:"TW",type,sector,quantity:1,price:value,averageCost:value,currency:"TWD"});
const state={...emptyState,holdings:[h("c","0050",80000,"etf"),h("s","2330",2000),h("cash","CASH-TWD",18000,"cash","現金")]};
const input:TradePlanInput={security:{symbol:"2330",name:"2330",type:"stock",market:"TW",sector:"半導體"},referencePrice:100,quantity:30,addedCapitalTwd:0,stopLossPct:10,feeBps:0,slippageBps:0,sellTaxBps:0};
describe("personal trade preflight",()=>{
 it("combines existing and proposed shares and limits to the most restrictive gate",()=>{
  const before=JSON.stringify(state),r=assessTradePlan(state,strategy,input);
  expect(r).toMatchObject({status:"within",verifiedShares:30,positionAfterPct:5,satelliteAfterPct:5,coreAfterPct:80,cashAfterTwd:15000,plannedLossTwd:300,stressLossTwd:600});
  expect(r.limits[0]?.label).toBe("衛星單檔 TW:2330");
  expect(assessTradePlan(state,strategy,{...input,quantity:31}).status).toBe("over");
  expect(JSON.stringify(state)).toBe(before);
 });
 it("accounts for fees, slippage and potential gaps; fees reduce the portfolio denominator",()=>{
  const r=assessTradePlan(state,strategy,{...input,quantity:30,feeBps:14.25,slippageBps:5,sellTaxBps:30});
  expect(r.totalAfter).toBeLessThan(100000);
  expect(r.plannedLossTwd).toBeGreaterThan(300);
  expect(r.stressLossTwd).toBeGreaterThan(r.plannedLossTwd!);
  expect(r.verifiedShares).toBe(29);
  expect(r.status).toBe("over");
 });
 it("requires defined loss and stop assumptions for satellite and flags unknown ETF exposure",()=>{
  expect(assessTradePlan(state,{...strategy,maxTradeLossTwd:0},input)).toMatchObject({status:"unknown",verifiedShares:null,riskMissing:true});
  const e=assessTradePlan(state,strategy,{...input,quantity:1,security:{...input.security,symbol:"00999",type:"etf"}});
  expect(e).toMatchObject({unknown:true,status:"unknown",verifiedShares:null});
 });
 it("merges common official and holding-sector aliases under the same limit",()=>{
  const aliasState={...state,holdings:[...state.holdings,h("other","2345",5000,"stock","半導體業")]};
  const r=assessTradePlan(aliasState,{...strategy,satelliteMaxPct:20,sectorMaxPct:6}, {...input,security:{...input.security,sector:"半導體業"},quantity:1});
  expect(r.breaches.some(x=>x.label==="衛星產業 半導體")).toBe(true);
  expect(()=>assessTradePlan(state,strategy,{...input,security:{...input.security,sector:"航運"}})).toThrow(/產業/);
 });
 it("models external capital without falsely spending the same money twice",()=>{
  const r=assessTradePlan(state,strategy,{...input,addedCapitalTwd:20000});
  expect(r.totalAfter).toBe(120000);
  expect(r.positionAfterPct).toBeCloseTo(4.1666667);
  expect(r.cashAfterTwd).toBe(35000);
  expect(r.coreBelow).toBe(true);
 });
 it("never uses cash recorded in another currency automatically",()=>{
  const r=assessTradePlan({...state,holdings:[...state.holdings.filter(x=>x.type!=="cash"),{...h("us","USD",10000,"cash"),market:"US",currency:"USD"}]},strategy,{...input,quantity:1});
  expect(r.status).toBe("over");expect(r.verifiedShares).toBe(0);
 });
 it("does not certify a different stop from the saved strategy",()=>{
  const r=assessTradePlan(state,strategy,{...input,quantity:1,stopLossPct:5});
  expect(r).toMatchObject({status:"unknown",stopMismatch:true,verifiedShares:null});
 });
 it("saves a local plan hypothesis without changing holdings or the transaction ledger",()=>{
  const r=assessTradePlan(state,strategy,input);
  const next=buildTradePlanJournal(state,strategy,input,r,"plan-1","2026-12-29","估值與回撤符合研究計畫","2026-12-29T07:00:00.000Z");
  expect(next.holdings).toEqual(state.holdings);
  expect(next.activities).toEqual(state.activities);
  expect(next.journal[0]).toMatchObject({id:"plan-1",date:"2026-12-29",symbol:"2330",title:"[策略交易計畫] TW:2330"});
  expect(next.journal[0]?.thesis).toContain("未下單、未記帳");
  expect(next.journal[0]?.thesis).toContain("規則快照");
  expect(()=>buildTradePlanJournal(next,strategy,input,r,"plan-1","2026-12-29","重複","2026-12-29T07:00:00.000Z")).toThrow();
 });
 it("core purchases do not apply satellite stop-loss gates",()=>{
  const r=assessTradePlan(state,{...strategy,maxTradeLossTwd:0},{...input,security:{...input.security,symbol:"0050",type:"etf"},stopLossPct:0});
  expect(r).toMatchObject({status:"within",core:true,riskMissing:false,plannedLossTwd:null,coreAfterPct:83});
 });
});
