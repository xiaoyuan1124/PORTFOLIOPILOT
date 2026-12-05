import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {simulatePosition,simulatePositions} from "./position-simulation";
import type {Holding,AppState,EtfComposition} from "./types";
const holding:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"A",quantity:10,price:110,averageCost:100,priceSource:"TWSE"};
const state:AppState={...emptyState,holdings:[holding]};
const input={holdingId:"h",type:"buy" as const,quantity:4,price:120,fee:2,tax:1,funding:500};
describe("read-only position scenario",()=>{
 it("compares real cash and inventory effects without touching the source",()=>{const original=JSON.stringify(state);const r=simulatePosition(state,input);expect(r.quantityBefore).toBe(10);expect(r.quantityAfter).toBe(14);expect(r.before.portfolioValueTwd).toBe(1100);expect(r.after.portfolioValueTwd).toBe(1557);expect(r.after.cashValueTwd).toBe(17);expect(JSON.stringify(state)).toBe(original);});
 it("uses ephemeral ETF weights for both scenario boundaries without persisting them",()=>{
  const etf:Holding={...holding,id:"fund",symbol:"00412A",name:"fund",type:"etf",quantity:10,price:100,averageCost:100};
  const base:AppState={...emptyState,holdings:[etf]};
  const supplemental:EtfComposition={id:"preview:TW:00412A",etfMarket:"TW",etfSymbol:"00412A",etfName:"fund",asOf:"2026-12-02",sourceName:"issuer",sourceUrl:"https://example.com",sourceType:"official_issuer",constituents:[{market:"TW",symbol:"2330",name:"TSMC",sector:"未分類",weightPct:9.33}]};
  const original=JSON.stringify(base);
  const r=simulatePositions(base,[{holdingId:"fund",type:"sell",quantity:4,price:100,fee:0,tax:0,funding:0}],[supplemental]);
  expect(r.before.portfolioValueTwd).toBe(1000);
  expect(r.after.portfolioValueTwd).toBe(1000);
  expect(r.before.companyExposures[0]?.totalValueTwd).toBeCloseTo(93.3);
  expect(r.after.companyExposures[0]?.totalValueTwd).toBeCloseTo(55.98);
  expect(r.after.unresolvedEtfValueTwd).toBeCloseTo(544.02);
  expect(JSON.stringify(base)).toBe(original);
  expect(base.etfCompositions).toEqual([]);
 });
 it("rejects cash shortfalls and overselling",()=>{expect(()=>simulatePosition(state,{...input,funding:0})).toThrow(/現金不足/);expect(()=>simulatePosition(state,{...input,type:"sell",funding:0,quantity:11})).toThrow();});
 it("chains sell then buy using simulated account cash",()=>{const original=JSON.stringify(state);const r=simulatePositions(state,[{...input,type:"sell",funding:0},{...input,quantity:3,funding:0}]);expect(r.changes.map(x=>x.quantityAfter)).toEqual([6,9]);expect(r.after.cashValueTwd).toBe(114);expect(JSON.stringify(state)).toBe(original);});
 it("models sale without changing recorded holdings",()=>{const r=simulatePosition(state,{...input,type:"sell",funding:0});expect(r.quantityAfter).toBe(6);expect(r.after.cashValueTwd).toBe(477);expect(state.activities).toHaveLength(0);});
});
