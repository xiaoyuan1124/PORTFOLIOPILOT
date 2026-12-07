import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {localDateKey,makeSnapshot,portfolioStateSummary,withTodaySnapshot} from "./calc";
import {appStateSchema,snapshotSchema} from "./schema";
import {correctLatestTrade} from "./trade-correction";
import {netExternalContributions,portfolioXirr,modifiedDietzReturn,exactTimeWeightedReturn} from "./performance";
import {reverseInventoryAtClose} from "./historical-nav-preview";
import {applyQuickTrade} from "./quick-trade";
import {applyOpeningBuy,applyManagedTrade,revertManagedTrade,realizedManagedTradePnlTwd} from "./trade-inventory";
import {pendingTaiwanSettlement,settlementAdjustedSummary,confirmTaiwanSettlement,revertTaiwanSettlement} from "./tw-trade-settlement";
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
 it("quick buy needs neither funding nor a cash account and rejects attached deposit",()=>{
  const next=applyQuickTrade({...emptyState,holdings:[]},{...input,type:"buy",position:h,funding:0,fundingConfirmed:false});
  expect(next.holdings).toHaveLength(1);expect(next.activities.map(a=>a.type)).toEqual(["buy"]);
  expect(next.activities[0]?.settlement?.deltaTwd).toBe(-1300);
  expect(()=>applyQuickTrade(state,{...input,type:"buy",holdingId:h.id,funding:1300,fundingConfirmed:true})).toThrow(/不可附加入金/);
 });
 it("does not mix pending amounts across brokers, or alter other account balances",()=>{
  const other={...h,id:"other",account:"B"};
  const initial={...state,holdings:[h,cash,other]};
  const buy=applyManagedTrade(initial,{...input,type:"buy",holdingId:h.id});
  const sell=applyManagedTrade(buy,{...input,id:"sale",type:"sell",holdingId:other.id});
  const pending=pendingTaiwanSettlement(sell.activities);
  expect(pending).toMatchObject({payable:1300,receivable:1300,net:0,accounts:[{account:"A",payable:1300,receivable:0,net:-1300},{account:"B",payable:0,receivable:1300,net:1300}]});
  expect(sell.holdings.find(x=>x.id==="c")).toEqual(cash);
 });
 it("keeps signed NAV snapshots valid without fabricated deposits or cash",()=>{
  const next=applyOpeningBuy({...emptyState,holdings:[]},{...input,price:15,position:h});
  const snapshot=makeSnapshot(next);
  expect(snapshot).toMatchObject({total:-100,cost:0,gain:-100,pendingSettlementTwd:-1500});
  expect(snapshotSchema.safeParse(snapshot).success).toBe(true);
  const {pendingSettlementTwd:_,...withoutEvidence}=snapshot;void _;
  expect(snapshotSchema.safeParse(withoutEvidence).success).toBe(false);
  expect(appStateSchema.safeParse(withTodaySnapshot(next)).success).toBe(true);
 });
 it("corrects pending quantity and amount without changing real cash",()=>{
  const next=applyManagedTrade(state,{...input,type:"buy",holdingId:h.id});
  const corrected=correctLatestTrade(next,next.activities[0]!,{quantity:50,price:13,fee:0,tax:0,fxRate:1,note:""});
  expect(corrected.activities).toHaveLength(1);
  expect(corrected.activities[0]?.settlement?.deltaTwd).toBe(-650);
  expect(corrected.holdings.find(x=>x.id==="c")).toEqual(cash);
  expect(portfolioStateSummary(corrected)).toMatchObject({total:1550,cost:1300,gain:250});
 });
 it("does not assume settlement has occurred after the trade date",()=>{
  const next=applyManagedTrade(state,{...input,type:"buy",holdingId:h.id});
  expect(pendingTaiwanSettlement(next.activities,"2099-01-01").net).toBe(-1300);
 });
});

describe("confirmed Taiwan settlement batches",()=>{
 const now=localDateKey(),prior="2025-01-02";
 const funded={...state,holdings:[h,{...cash,price:3000,averageCost:3000}]};
 function executed(){const s=applyManagedTrade(funded,{...input,type:"buy",holdingId:h.id});return {...s,activities:s.activities.map(a=>({...a,date:prior}))};}
 const confirmation={id:"settled",date:now,tradeIds:["trade"],cashHoldingId:"c"};
 it("clears payable without changing NAV or creating external cash flow",()=>{
  const s=executed(),next=confirmTaiwanSettlement(s,confirmation);
  expect(next.holdings.find(h=>h.id==="c")?.price).toBe(1700);
  expect(next.activities.map(a=>a.type)).toEqual(["buy","settlement"]);
  expect(pendingTaiwanSettlement(next.activities).net).toBe(0);
  expect(pendingTaiwanSettlement(next.activities,prior).net).toBe(-1300);
  expect(portfolioStateSummary(next).total).toBe(portfolioStateSummary(s).total);
  expect(appStateSchema.safeParse(next).success).toBe(true);
  expect(()=>confirmTaiwanSettlement(next,{...confirmation,id:"again"})).toThrow();
  expect(()=>revertManagedTrade(next,"trade")).toThrow(/已核銷/);
  expect(revertTaiwanSettlement(next,"settled")).toEqual(s);
  expect(reverseInventoryAtClose(next,prior,now).holdings).toEqual(expect.arrayContaining(s.holdings));
 });
 it("rejects wrong account, missing cash and same-day execution",()=>{
  const s=executed();
  expect(()=>confirmTaiwanSettlement(s,{...confirmation,cashHoldingId:undefined})).toThrow();
  expect(()=>confirmTaiwanSettlement({...s,holdings:s.holdings.map(h=>h.id==="c"?{...h,account:"B"}:h)},confirmation)).toThrow();
  expect(()=>confirmTaiwanSettlement({...s,activities:s.activities.map(a=>({...a,date:now}))},confirmation)).toThrow();
 });
 it("permits net-zero settlement without creating a cash position",()=>{
  const s=applyManagedTrade({...state,holdings:[h]},{...input,type:"buy",holdingId:"s"});
  const sold=applyManagedTrade(s,{...input,id:"sale",type:"sell",holdingId:"s"});
  const previous={...sold,activities:sold.activities.map(a=>({...a,date:prior}))};
  const next=confirmTaiwanSettlement(previous,{id:"net",date:now,tradeIds:["trade","sale"]});
  expect(next.holdings).toEqual(previous.holdings);
  expect(next.activities.at(-1)?.settlementBatch).toEqual({tradeIds:["trade","sale"],netTwd:0});
  expect(appStateSchema.safeParse(next).success).toBe(true);
 });
 it("rejects forged or duplicate settlement links during backup restore",()=>{
  const next=confirmTaiwanSettlement(executed(),confirmation);
  const event=next.activities.at(-1)!;
  expect(appStateSchema.safeParse({...next,activities:[...next.activities,{...event,id:"dup"}]}).success).toBe(false);
  expect(appStateSchema.safeParse({...next,activities:[next.activities[0],{...event,settlementBatch:{...event.settlementBatch,tradeIds:["unknown"]}}]}).success).toBe(false);
 });
});

describe("securities-only accounting",()=>{
 it("keeps share value and cost visible without a permanent bank liability",()=>{
  const initial={...emptyState,holdings:[h]};
  const next=applyManagedTrade(initial,{...input,type:"buy",holdingId:h.id,securitiesOnly:true});
  expect(next.activities[0]?.settlement?.status).toBe("untracked");
  expect(pendingTaiwanSettlement(next.activities).net).toBe(0);
  expect(portfolioStateSummary(next)).toMatchObject({total:2800,cost:2500,gain:300});
  expect(appStateSchema.safeParse(next).success).toBe(true);
  expect(revertManagedTrade(next,"trade")).toEqual(initial);
  const corrected=correctLatestTrade(next,next.activities[0]!,{quantity:50,price:13,fee:0,tax:0,fxRate:1,note:""});
  expect(corrected.activities[0]?.settlement?.status).toBe("untracked");
 });
 it("fully sells without fictitious cash or permanent receivable",()=>{
  const next=applyManagedTrade({...emptyState,holdings:[h]},{...input,type:"sell",holdingId:h.id,securitiesOnly:true});
  expect(next.holdings).toEqual([]);
  expect(portfolioStateSummary(next).total).toBe(0);
  expect(realizedManagedTradePnlTwd(next.activities)).toBe(100);
  expect(withTodaySnapshot(next).snapshots.at(-1)?.total).toBe(0);
  expect(pendingTaiwanSettlement(next.activities).receivable).toBe(0);
 });
});

it("treats stock-only execution as a portfolio boundary, never as bank deposit",()=>{
 const next=applyManagedTrade({...emptyState,holdings:[h]},{...input,type:"buy",holdingId:h.id,securitiesOnly:true,price:14});
 const prior="2025-01-01",today="2025-01-02";
 const s={...next,activities:next.activities.map(a=>({...a,date:today})),snapshots:[{date:prior,total:1400,cost:1200,gain:200,usdTwd:32},{date:today,total:2800,cost:2600,gain:200,usdTwd:32}]};
 expect(netExternalContributions(s.activities)).toBe(0);
 expect(modifiedDietzReturn(s,today)).toBeCloseTo(0);
 expect(portfolioXirr(s,today)).toBeCloseTo(0,5);
 expect(exactTimeWeightedReturn(s,today).status).toBe("insufficient");
 expect(portfolioXirr({...s,snapshots:[]},today)).toBeNull();
});
