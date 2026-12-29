import {describe,it,expect} from "vitest";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
import {assessTradePlan,buildTradePlanJournal,type TradePlanInput} from "./personal-trade-plan";
import {confirmPlanTrade,eligiblePlanTrades,reviewPlanTrade,unlinkPlanTrade} from "./personal-discipline";
import {emptyState} from "./demo-data";
import {applyQuickTrade} from "./quick-trade";
import {localDateKey} from "./calc";
import {parseStoredStateRaw,serializeStoredState} from "./storage";
import {parseBackup,serializeBackup} from "./local-data";
import {prepareBackupRestore} from "./backup-restore-preview";
import type {AppState,Holding,PortfolioActivity} from "./types";
const profile={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"],coreTargetPct:60,satelliteMaxPct:30,positionMaxPct:20,sectorMaxPct:30,plannedStopPct:10,maxTradeLossTwd:1000};
const h:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",currency:"TWD",sector:"半導體",type:"stock",quantity:1,price:100,averageCost:100};
const cash:Holding={...h,id:"cash",symbol:"CASH-TWD",name:"現金",type:"cash",sector:"現金",price:10000,averageCost:10000};
const base:AppState={...emptyState,holdings:[h,cash],personalStrategy:profile};
const savedAt="2026-12-28T01:00:15.000Z",now="2026-12-30T06:00:00.000Z";
const input:TradePlanInput={security:h,referencePrice:100,quantity:10,addedCapitalTwd:0,stopLossPct:10,feeBps:0,slippageBps:0,sellTaxBps:0};
const saved=buildTradePlanJournal(base,profile,input,assessTradePlan(base,profile,input),"p","2026-12-28","測試策略",savedAt);
const plan=saved.personalTradePlans![0]!;
function buy(price=98,qty=10,fee=0):PortfolioActivity{
 const next=applyQuickTrade(base,{id:"b",date:localDateKey(),time:"09:05",type:"buy",holdingId:"h",quantity:qty,price,fee,tax:0,fxRate:1,funding:0,fundingConfirmed:false,note:""});
 return {...next.activities.at(-1)!,date:"2026-12-28"};
}
function stateWith(...activities:PortfolioActivity[]){return {...saved,activities};}
describe("personal trade plan execution review",()=>{
 it("keeps a linked structured plan and actual execution time through local and backup round trips",()=>{
  const s=confirmPlanTrade(stateWith(buy()),"p","b",now);
  const round=parseStoredStateRaw(serializeStoredState(s)),backup=parseBackup(serializeBackup(s));
  expect(round.personalTradePlans).toEqual(s.personalTradePlans);
  expect(backup.activities[0]?.time).toBe("09:05");
  expect(reviewPlanTrade(round,round.personalTradePlans![0]!,now)).toMatchObject({status:"within",outlay:980,stopLoss:80});
  expect(prepareBackupRestore(saved,serializeBackup(s),"test.json").rows.find(r=>r.label==="交易前計畫與成交配對")).toMatchObject({changed:1});
  expect(s.holdings).toEqual(saved.holdings);
 });
 it("shows cost, price, quantity and hypothetical stop loss deviations, not retroactive strategy changes",()=>{
  const s=confirmPlanTrade(stateWith(buy(105,11,3)),"p","b",now);
  const r=reviewPlanTrade({...s,personalStrategy:{...profile,maxTradeLossTwd:1}},s.personalTradePlans![0]!,now);
  expect(r).toMatchObject({status:"deviation",outlay:1158,fees:3,stopLoss:168,deviations:expect.arrayContaining(["成交價超過計畫上限","股數超過計畫上限","記帳成本超過預估","假設停損損失超過原試算"])});
 });
 it("rejects same-minute/time-free same-day records, earlier, future, mismatched, duplicate and ledger-only trades",()=>{
  const a=buy();
  const variants=[{...a,time:"09:00"},{...a,time:undefined},{...a,date:"2026-12-27"},{...a,date:"2026-12-31"},{...a,symbol:"2317"},{...a,inventoryImpact:undefined}];
  for(const v of variants)expect(eligiblePlanTrades(stateWith(v),plan,now)).toHaveLength(0);
  expect(eligiblePlanTrades(stateWith(a,a),plan,now)).toHaveLength(0);
  expect(eligiblePlanTrades(stateWith({...a,date:"2026-12-29",time:undefined}),plan,now)).toHaveLength(1);
 });
 it("requires a deliberate unique link and fails closed after record modification or removal",()=>{
  const a=buy(),s=confirmPlanTrade(stateWith(a),"p","b",now);
  expect(()=>confirmPlanTrade(s,"p","b",now)).toThrow();
  const other={...plan,id:"p2"};
  const double={...s,personalTradePlans:[...s.personalTradePlans!,other]};
  expect(()=>confirmPlanTrade(double,"p2","b",now)).toThrow();
  const linked=s.personalTradePlans![0]!;
  expect(reviewPlanTrade({...s,activities:[]} ,linked,now).status).toBe("changed");
  expect(reviewPlanTrade({...s,activities:[{...a,price:100}]},linked,now).status).toBe("changed");
  const unlinked=unlinkPlanTrade(s,"p");
  expect(reviewPlanTrade(unlinked,unlinked.personalTradePlans![0]!,now).status).toBe("unpaired");
  expect(unlinked.activities).toEqual(s.activities);
 });
 it("does not reconstruct structured plans out of old journal text",()=>{
  const legacy=parseStoredStateRaw(JSON.stringify({...saved,personalTradePlans:undefined}));
  expect(legacy.journal).toHaveLength(1);expect(legacy.personalTradePlans).toBeUndefined();
 });
});
