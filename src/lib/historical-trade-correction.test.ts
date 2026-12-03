import {describe,it,expect} from "vitest";
import type {AppState} from "./types";
import {emptyState} from "./demo-data";
import {recordHistoricalTrade} from "./historical-trade";
import {correctManualHistory,canCorrectManualHistory} from "./historical-trade-correction";
const input={id:"historical",date:"2020-01-02",type:"buy" as const,market:"TW" as const,symbol:"2330",account:"A",quantity:10,price:100,fee:2,tax:0,fxRate:1,note:"original"};
const update={quantity:12,price:110,fee:3,tax:0,fxRate:1,note:"corrected"};
const state=recordHistoricalTrade(emptyState,input),original=state.activities[0]!;
describe("manual historical trade correction",()=>{
 it("replaces only original ledger row, recomputes net and preserves all balances and history",()=>{
  const s=recordHistoricalTrade(state,{...input,id:"later",date:"2020-01-03"});
  const before=JSON.stringify(s),next=correctManualHistory(s,original,update);
  expect(next.activities[0]).toMatchObject({id:original.id,date:original.date,account:original.account,type:"buy",symbol:"2330",quantity:12,amount:1323,historicalTrade:{fee:3}});
  expect(next.activities[1]).toBe(s.activities[1]);expect(next.holdings).toBe(s.holdings);expect(next.snapshots).toBe(s.snapshots);expect(JSON.stringify(s)).toBe(before);
 });
 it("rejects stale, duplicate and imported source records",()=>{
  const next=correctManualHistory(state,original,update);
  expect(()=>correctManualHistory(next,original,update)).toThrow(/資料已變動/);
  const csv=recordHistoricalTrade(emptyState,{...input,importFingerprint:"csv-id-x",importBatchId:"batch",importFileName:"file.csv"});
  expect(canCorrectManualHistory(csv,csv.activities[0]!)).toBe(false);
  expect(()=>correctManualHistory(csv,csv.activities[0]!,update)).toThrow();
  expect(()=>correctManualHistory({...state,activities:[original,original]},original,update)).toThrow();
 });
 it("preserves verified reconstructed snapshots by blocking numeric edits; permits notes",()=>{
  const s:AppState={...state,snapshots:[{date:"2020-01-03",total:100,cost:90,gain:10,usdTwd:32,origin:"reconstructed"}]};
  expect(()=>correctManualHistory(s,original,update)).toThrow(/回推淨值/);
  expect(correctManualHistory(s,original,{...input,note:"new note"}).activities[0]?.note).toBe("new note");
 });
 it("rejects invalid numbers and potential overlapping trades",()=>{
  expect(()=>correctManualHistory(state,original,{...update,quantity:1.5})).toThrow(/整數/);
  const s=recordHistoricalTrade(state,{...input,id:"other",...update});
  expect(()=>correctManualHistory(s,original,update)).toThrow(/重複/);
 });
});
