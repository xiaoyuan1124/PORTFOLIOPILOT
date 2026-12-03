import { describe, expect, it } from "vitest";
import type { TwPriceHistorySeries } from "./price-history-data";
import { buildAdjustedResearchHistory, type AdjustmentCoverage, type AdjustmentEvent } from "./reference-adjusted-history";

const raw: TwPriceHistorySeries = {
  market:"TWSE", symbol:"2330", name:"Synthetic fixture", generatedAt:"2026-12-03",
  startDate:"2026-11-30", endDate:"2026-12-03",
  tradingDates:["2026-11-30","2026-12-01","2026-12-02","2026-12-03"],
  points:[["2026-11-30",100],["2026-12-01",95],["2026-12-02",50],["2026-12-03",51]],
  candles:[["2026-11-30",99,102,98,100,1000],["2026-12-02",48,52,47,50,2000]]
};
const identity = {market:"TWSE",symbol:"2330"} as const;
const dividend: AdjustmentEvent = {...identity,effectiveDate:"2026-12-01",kind:"exchange_reference",previousClose:100,referencePrice:95,sourceUrl:"https://www.twse.com.tw/zh/announcement/ex-right/twt49u.html"};
const split: AdjustmentEvent = {...identity,effectiveDate:"2026-12-02",kind:"split",shareRatio:2,sourceUrl:"https://mops.twse.com.tw/"};
const coverage: AdjustmentCoverage = {...identity,from:"2026-11-30",through:"2026-12-03",verifiedComplete:true,events:[dividend,split]};
describe("separate reference-adjusted research history",()=>{
 it("compounds reference and split factors before effective date, never mutates original or volume",()=>{
  const before=JSON.stringify(raw);
  const result=buildAdjustedResearchHistory(raw,coverage,"2026-12-03");
  expect(result.points).toEqual([["2026-11-30",47.5],["2026-12-01",47.5],["2026-12-02",50],["2026-12-03",51]]);
  expect(result.candles[0]).toEqual(["2026-11-30",99*.475,102*.475,98*.475,47.5]);
  expect(result.candles[1]).toEqual(["2026-12-02",48,52,47,50]);
  expect(JSON.stringify(raw)).toBe(before);
  expect(result.raw.candles?.[0][5]).toBe(1000);
 });
 it("does not apply future split in earlier as-of calculation",()=>{
  const result=buildAdjustedResearchHistory(raw,coverage,"2026-12-01");
  expect(result.points).toEqual([["2026-11-30",95],["2026-12-01",95]]);
  expect(result.appliedEvents).toEqual([dividend]);
 });
 it("rejects incomplete coverage, stale coverage and incorrect identity",()=>{
  for(const c of [{...coverage,verifiedComplete:false},{...coverage,through:"2026-12-02"},{...coverage,symbol:"2317"}]){
   expect(()=>buildAdjustedResearchHistory(raw,c,"2026-12-03")).toThrow(/覆蓋不足/);
  }
 });
 it("rejects conflicting source price and duplicate event dates",()=>{
  expect(()=>buildAdjustedResearchHistory(raw,{...coverage,events:[{...dividend,previousClose:99}] as AdjustmentEvent[]},"2026-12-03")).toThrow(/收盤價/);
  expect(()=>buildAdjustedResearchHistory(raw,{...coverage,events:[dividend,dividend]},"2026-12-03")).toThrow(/同日/);
 });
 it("rejects non-official domains, invalid ratios, and missing preceding session",()=>{
  expect(()=>buildAdjustedResearchHistory(raw,{...coverage,events:[{...split,sourceUrl:"https://twse.com.tw.example.org"}]},"2026-12-03")).toThrow(/來源/);
  expect(()=>buildAdjustedResearchHistory(raw,{...coverage,events:[{...split,shareRatio:0} as AdjustmentEvent]},"2026-12-03")).toThrow(/比例/);
  const gap={...raw,points:raw.points.filter(p=>p[0]!=="2026-12-01")};
  expect(()=>buildAdjustedResearchHistory(gap,{...coverage,events:[split]},"2026-12-03")).toThrow(/缺少/);
 });
});
