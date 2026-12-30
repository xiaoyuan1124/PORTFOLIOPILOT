import {describe,it,expect} from "vitest";
import {publicDataHealth} from "./public-data-health";
import type {TwQuoteCache} from "./market-data";
import type {BenchmarkCache} from "./benchmark";
import type {TwPriceHistoryIndex} from "./price-history-data";
const now=new Date("2026-11-30T14:00:00Z"),date="2026-11-30";
const quote:TwQuoteCache={generatedAt:now.toISOString(),sources:[],quotes:[{market:"TWSE",code:"2330",name:"測試",close:100,date},{market:"TPEx",code:"1234",name:"測試",close:100,date}]};
const benchmark=(day=date):BenchmarkCache=>({generatedAt:now.toISOString(),requests:[],benchmarks:[["TWSE:TAIEX-PRICE","price_return"],["TWSE:TAIEX-TR","total_return"]].map(([id,returnType])=>({id,symbol:id,name:id,market:"TW",currency:"TWD",returnType:returnType as "price_return"|"total_return",provider:"TWSE",sourceName:"TWSE",sourceUrl:"https://www.twse.com.tw",sourceUrlTemplate:"test",fetchedAt:now.toISOString(),asOf:day,points:[{date:"2026-11-26",value:100},{date:day,value:101}]}))});
const history:TwPriceHistoryIndex={version:1,generatedAt:now.toISOString(),calendarDays:30,startDate:"2026-11-01",endDate:date,targetEndDate:date,markets:{TWSE:{symbols:1,points:10,buckets:1},TPEx:{symbols:1,points:10,buckets:1}},failed:[]};
describe("public data alignment",()=>{
 it("uses newer independently confirmed index session instead of treating an old quote cache as the reference",()=>{
  const older={...quote,quotes:quote.quotes.map(q=>({...q,date:"2026-11-27"}))};
  const result=publicDataHealth(older,benchmark(),history,now);
  expect(result.reference).toBe(date);
  expect(result.rows.slice(0,2).map(r=>r.state)).toEqual(["behind","behind"]);
  expect(result.rows[0]?.detail).toContain("至少落後 1 個已確認交易日");
  expect(result.rows[2]?.state).toBe("aligned");
  expect(result.aligned).toBe(false);
 });
 it("aligns only when all independent dates match",()=>{expect(publicDataHealth(quote,benchmark(),history,now).aligned).toBe(true);});
 it("flags older indices even when generated today",()=>{const result=publicDataHealth(quote,benchmark("2026-11-27"),history,now);expect(result.aligned).toBe(false);expect(result.rows.filter(r=>r.state==="behind")).toHaveLength(2);});
 it("does not infer freshness from offline or missing sources",()=>{expect(publicDataHealth({...quote,offlineFallback:true},benchmark(),history,now).aligned).toBe(false);expect(publicDataHealth(null,benchmark(),history,now).aligned).toBe(false);});
 it("flags failed target history and invalid index dates",()=>{expect(publicDataHealth(quote,benchmark(),{...history,failed:[{market:"TWSE",date,message:"failed"}]},now).rows.at(-1)?.state).toBe("behind");expect(publicDataHealth(quote,benchmark("2026-12-01"),history,now).rows[2].state).toBe("unknown");});
 it("does not mistake a holiday for a required calendar-date update",()=>{const weekend=new Date("2026-12-05T14:00:00Z");expect(publicDataHealth(quote,benchmark(),history,weekend).aligned).toBe(true);});
});

it("warns about calendar age separately even if all sources share an old close",()=>{
 const stale=publicDataHealth(quote,benchmark(),history,new Date("2026-12-08T00:00:00Z"));
 expect(stale.aligned).toBe(true);
 expect(stale.calendarAgeDays).toBe(8);
 expect(stale.freshness).toBe("review");
});
it("does not mark an ordinary weekend as stale or claim an exact number of missing sessions",()=>{
 const health=publicDataHealth(quote,benchmark(),history,new Date("2026-12-02T00:00:00Z"));
 expect(health.calendarAgeDays).toBe(2);
 expect(health.freshness).toBe("recent");
});
