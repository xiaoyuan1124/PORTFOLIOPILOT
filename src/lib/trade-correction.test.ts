import {describe,it,expect} from "vitest";
import type {AppState,Holding} from "./types";
import {localDateKey} from "./calc";
import {applyManagedTrade,applyOpeningBuy,realizedManagedTradePnlTwd} from "./trade-inventory";
import {correctLatestTrade,canOfferTradeCorrection} from "./trade-correction";
const holding:Holding={id:"h",symbol:"2330",name:"fixture",market:"TW",type:"stock",quantity:10,price:120,averageCost:100,currency:"TWD",sector:"fixture",account:"A",priceSource:"TWSE"};
const cash:Holding={id:"c",symbol:"CASH-TWD",name:"cash",market:"TW",type:"cash",quantity:1,price:10000,averageCost:10000,currency:"TWD",sector:"cash",account:"A"};
const base:AppState={holdings:[holding,cash],etfCompositions:[],journal:[],activities:[],snapshots:[],usdTwd:32};
const common={id:"trade",date:localDateKey(),holdingId:"h",cashHoldingId:"c",quantity:5,price:120,fee:5,tax:3,fxRate:1,note:""};
const patch={quantity:4,price:90,fee:5,tax:3,fxRate:1,note:"corrected"};
describe("safe latest trade correction",()=>{
 it("replaces realized gain with loss and reconciles remaining inventory and cash",()=>{
  const state=applyManagedTrade(base,{...common,type:"sell"});
  const before=JSON.stringify(state);
  const result=correctLatestTrade(state,state.activities[0],patch);
  expect(result.activities).toHaveLength(1);
  expect(result.activities[0]).toMatchObject({id:"trade",quantity:4,amount:352,note:"corrected"});
  expect(result.holdings.find(h=>h.id==="h")?.quantity).toBe(6);
  expect(result.holdings.find(h=>h.id==="c")?.price).toBe(10352);
  expect(realizedManagedTradePnlTwd(result.activities)).toBe(-48);
  expect(JSON.stringify(state)).toBe(before);
 });
 it("recomputes buy average cost and rejects insufficient funds atomically",()=>{
  const state=applyManagedTrade(base,{...common,type:"buy"});
  const next=correctLatestTrade(state,state.activities[0],patch);
  expect(next.holdings.find(h=>h.id==="h")?.averageCost).toBeCloseTo(1368/14);
  const before=JSON.stringify(state);
  expect(()=>correctLatestTrade(state,state.activities[0],{...patch,quantity:10000})).toThrow();
  expect(JSON.stringify(state)).toBe(before);
 });
 it("restores a fully sold position when corrected to partial sell",()=>{
  const state=applyManagedTrade(base,{...common,type:"sell",quantity:10});
  expect(state.holdings.some(h=>h.id==="h")).toBe(false);
  const next=correctLatestTrade(state,state.activities[0],patch);
  expect(next.holdings.find(h=>h.id==="h")?.quantity).toBe(6);
 });
 it("corrects opening buy without creating a duplicate position",()=>{
  const state=applyOpeningBuy({...base,holdings:[cash]},{...common,position:holding});
  const next=correctLatestTrade(state,state.activities[0],patch);
  expect(next.holdings.find(h=>h.id==="h")).toMatchObject({quantity:4,averageCost:92,price:120});
 });
 it("rejects stale expected records, later events and manually edited inventory",()=>{
  const state=applyManagedTrade(base,{...common,type:"sell"});
  const a=state.activities[0];
  expect(()=>correctLatestTrade(state,{...a,note:"old"},patch)).toThrow(/變動/);
  const later={...state,activities:[...state.activities,{...a,id:"later",type:"dividend" as const}]};
  expect(canOfferTradeCorrection(later,a)).toBe(false);
  expect(()=>correctLatestTrade(later,a,patch)).toThrow(/後續/);
  expect(()=>correctLatestTrade({...state,holdings:state.holdings.map(h=>h.id==="h"?{...h,quantity:99}:h)},a,patch)).toThrow(/修改/);
 });
 it("rejects non-integer Taiwan shares and invalid net proceeds",()=>{
  const state=applyManagedTrade(base,{...common,type:"sell"});
  expect(()=>correctLatestTrade(state,state.activities[0],{...patch,quantity:1.5})).toThrow(/股數/);
  expect(()=>correctLatestTrade(state,state.activities[0],{...patch,fee:1000})).toThrow(/淨額/);
 });
});
