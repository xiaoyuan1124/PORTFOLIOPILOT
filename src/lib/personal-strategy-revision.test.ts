import {describe,it,expect} from "vitest";
import {savePersonalStrategyRevision} from "./personal-strategy-revision";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
import {emptyState} from "./demo-data";
import {parseStoredStateRaw,serializeStoredState} from "./storage";
import {parseBackup,serializeBackup} from "./local-data";
import {prepareBackupRestore} from "./backup-restore-preview";
import {personalContributionPath} from "./personal-strategy";
import type {Holding} from "./types";
const old={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"]};
const time="2026-12-29T00:00:00.000Z",later="2026-12-30T00:00:00.000Z";
describe("versioned investor strategy",()=>{
 it("preserves legacy strategy with unknown start and records actual subsequent edits",()=>{
  const state={...emptyState,personalStrategy:old};
  const next=savePersonalStrategyRevision(state,{...old,maxPe:20},time,"估值收緊");
  expect(next.personalStrategyRevisions.map(r=>[r.revision,r.savedAt,r.profile.maxPe])).toEqual([[1,null,30],[2,time,20]]);
  expect(state.personalStrategy.maxPe).toBe(30);
  expect(savePersonalStrategyRevision(next,next.personalStrategy,later,"未改變").personalStrategyRevisions).toEqual(next.personalStrategyRevisions);
  const third=savePersonalStrategyRevision(next,{...next.personalStrategy,maxPe:25},later,"重新評估");
  expect(third.personalStrategyRevisions.length).toBe(3);
  expect(parseStoredStateRaw(serializeStoredState(third))).toEqual(third);
  expect(parseBackup(serializeBackup(third))).toEqual(third);
  expect(prepareBackupRestore(emptyState,serializeBackup(third),"backup.json").rows.find(r=>r.label==="個人策略版本")?.added).toBe(3);
 });
 it("rejects tampering and timestamps going backward",()=>{
  const a=savePersonalStrategyRevision(emptyState,old,time,"初始");
  expect(()=>savePersonalStrategyRevision(a,{...old,maxPe:10},"2022-01-01T00:00:00.000Z","")).toThrow();
  expect(()=>serializeStoredState({...a,personalStrategy:{...a.personalStrategy,maxPe:1}})).toThrow();
 });
 it("uses the post-contribution denominator and leaves unused budget in reserve",()=>{
  const h=(symbol:string,price:number,type:Holding["type"]):Holding=>({id:symbol,symbol,name:symbol,market:"TW",type,quantity:1,price,averageCost:price,currency:"TWD",sector:"半導體"});
  const state={...emptyState,holdings:[h("0050",80000,"etf"),h("2330",10000,"stock"),h("cash",10000,"cash")]};
  const p=personalContributionPath(state,{...old,monthlyBudgetTwd:10000});
  expect(p?.core).toBe(10000);expect(p?.remainingGap).toBe(9000);expect(p?.allNewCoreCapitalToGoal).toBeCloseTo(100000);
  const q=personalContributionPath(state,{...old,coreTargetPct:70,monthlyBudgetTwd:10000});
  expect(q?.core).toBe(0);expect(q?.reserve).toBe(10000);
 });
});
