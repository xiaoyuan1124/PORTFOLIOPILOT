import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {localDateKey} from "./calc";
import {appStateSchema} from "./schema";
import {applyOpeningBuy,applyManagedTrade,revertManagedTrade,realizedManagedTradePnlTwd} from "./trade-inventory";
import {pendingTaiwanSettlement,settlementAdjustedSummary} from "./tw-trade-settlement";
import type {AppState,Holding} from "./types";
const h:Holding={id:"s",symbol:"009816",name:"ETF",market:"TW",type:"etf",currency:"TWD",sector:"ETF",account:"A",quantity:100,price:14,averageCost:12};
const cash:Holding={id:"c",symbol:"CASH-TWD",name:"現金",market:"TW",type:"cash",currency:"TWD",sector:"現金",account:"A",quantity:1,price:100,averageCost:100};
const input={id:"trade",date:localDateKey(),cashHoldingId:"",deferTaiwanSettlement:true,quantity:100,price:13,fee:0,tax:0,fxRate:1,note:""};
const state:AppState={...emptyState,holdings:[h,cash]};
describe("Taiwan execution before settlement",()=>{
 it("records an unfunded buy without creating deposits or changing actual cash",()=>{
  const next=applyManagedTrade(state,{...input,type:"buy",holdingId:h.id});
  expect(next.holdings.find(x=>x.id===cash.id)).toEqual(cash);
  expect(next.holdings.find(x=>x.id===h.id)).toMatchObject({quantity:200,averageCost:12.5});
  expect(next.activities.map(a=>a.type)).toEqual(["buy"]);
  expect(next.activities[0]?.cashImpact).toBeUndefined();
  expect(next.activities[0]?.settlement).toEqual({status:"pending",market:"TW",deltaTwd:-1300});
  expect(settlementAdjustedSummary(next)).toMatchObject({total:1600,cost:1300,gain:300});
  expect(appStateSchema.parse(next).activities[0]?.settlement).toEqual(next.activities[0]?.settlement);
  expect(revertManagedTrade(next,"trade")).toEqual(state);
 });
 it("opens a new security without a cash account",()=>{
  const next=applyOpeningBuy({...emptyState,holdings:[]},{...input,position:h});
  expect(next.holdings).toHaveLength(1);expect(next.activities.map(a=>a.type)).toEqual(["buy"]);
  expect(settlementAdjustedSummary(next)).toMatchObject({total:100,cost:0,gain:100});
  expect(appStateSchema.safeParse(next).success).toBe(true);
 });
 it("records sale receivable rather than cash and retains realized gain after full sale",()=>{
  const next=applyManagedTrade(state,{...input,type:"sell",holdingId:h.id,fee:2,tax:1});
  expect(next.holdings).toEqual([cash]);expect(realizedManagedTradePnlTwd(next.activities)).toBe(97);
  expect(pendingTaiwanSettlement(next.activities)).toMatchObject({payable:0,receivable:1297,net:1297});
  expect(settlementAdjustedSummary(next).total).toBe(1397);
  expect(revertManagedTrade(next,"trade").holdings).toEqual(expect.arrayContaining(state.holdings));expect(revertManagedTrade(next,"trade").holdings).toHaveLength(state.holdings.length);
 });
 it("rejects forged amounts and simultaneous cash linkage during restore",()=>{
  const next=applyManagedTrade(state,{...input,type:"buy",holdingId:h.id});
  const a=next.activities[0]!;
  expect(appStateSchema.safeParse({...next,activities:[{...a,settlement:{...a.settlement,deltaTwd:1300}}]}).success).toBe(false);
  const legacy=applyManagedTrade({...state,holdings:[h,{...cash,price:2000,averageCost:2000}]},{...input,deferTaiwanSettlement:false,cashHoldingId:cash.id,type:"buy",holdingId:h.id});
  expect(appStateSchema.safeParse({...next,activities:[{...a,cashImpact:legacy.activities[0]?.cashImpact}]}).success).toBe(false);
 });
 it("does not assume settlement has occurred after the trade date",()=>{
  const next=applyManagedTrade(state,{...input,type:"buy",holdingId:h.id});
  expect(pendingTaiwanSettlement(next.activities,"2099-01-01").net).toBe(-1300);
 });
});
