import {describe,it,expect} from "vitest";
import {buildPersonalMarketTrend,alignPersonalSectorContext,sectorContextSchema,type SectorContextCache,type SectorContextRow} from "./personal-market-context";
import type {BenchmarkSeries} from "./benchmark";
const dates=Array.from({length:121},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)),asOf=dates.at(-1)!,today="2026-06-01",generation="2026-05-01T00:00:00Z";
const series=(prices:number[]):BenchmarkSeries=>({id:"TWSE:TAIEX-PRICE",symbol:"TAIEX",name:"加權",market:"TW",currency:"TWD",returnType:"price_return",provider:"TWSE",sourceName:"TWSE",sourceUrl:"https://www.twse.com.tw/",sourceUrlTemplate:"",asOf,fetchedAt:generation,points:dates.map((date,i)=>({date,value:prices[i]!}))});
const bullish=series(dates.map((_,i)=>100+i));
const trend=buildPersonalMarketTrend(bullish,asOf,dates,today);
if(trend.status!=="available")throw Error("fixture trend");
const row=(industry="半導體業"):SectorContextRow=>({industry,universe:10,sample:8,return5:4,return20:trend.return20+3,relative20:3,momentum:2,quadrant:"leading",flow5:{sample:6,foreignPct:.5,trustPct:-.1},flow20:{sample:8,foreignPct:1,trustPct:.2}});
const cache:SectorContextCache={version:1,asOf,historyGeneration:generation,classificationPeriod:"2026-04",benchmark5:trend.return5,benchmark20:trend.return20,archiveAsOf:asOf,rows:[row()]};
const periods={TWSE:"2026-04",TPEx:"2026-04"};
describe("common-cutoff market trend and rotation",()=>{
 it("uses 121 exact sessions, distinguishes up/down/mixed, computes independently matched returns",()=>{
  expect(trend).toMatchObject({regime:"bullish",close:220,ma20:210.5,ma60:190.5,ma120:160.5,drawdown120:0});
  expect(trend.return20).toBeCloseTo(10);
  expect(buildPersonalMarketTrend(series(dates.map((_,i)=>220-i)),asOf,dates,today)).toMatchObject({status:"available",regime:"bearish"});
  expect(buildPersonalMarketTrend(series(dates.map(()=>100)),asOf,dates,today)).toMatchObject({status:"available",regime:"mixed"});
 });
 it("uses the common historical cutoff, never a later benchmark close",()=>{
  const later={...bullish,asOf:"2026-05-02",points:[...bullish.points,{date:"2026-05-02",value:9999}]};
  expect(buildPersonalMarketTrend(later,asOf,[...dates,"2026-05-02"],today)).toMatchObject({status:"available",close:220});
 });
 it("blocks gaps, duplicate dates, mismatched index kind and future data",()=>{
  const variants=[{...bullish,points:bullish.points.slice(1)},{...bullish,points:[...bullish.points,bullish.points[50]!]},{...bullish,returnType:"total_return" as const},{...bullish,asOf:"2026-06-30"}];
  for(const b of variants)expect(buildPersonalMarketTrend(b,asOf,dates,today).status).toBe("unavailable");
  expect(buildPersonalMarketTrend(bullish,asOf,dates.filter(d=>d!==dates[60]),today).status).toBe("unavailable");
  expect(buildPersonalMarketTrend(bullish,asOf,[...dates,dates[50]!],today).status).toBe("unavailable");
 });
 it("aligns exact generation, classification period and benchmark returns",()=>{
  expect(alignPersonalSectorContext(sectorContextSchema.parse(cache),trend,generation,periods,today)).toMatchObject({status:"available",rows:[{industry:"半導體業",quadrant:"leading"}],excludedRows:0});
  for(const c of [{...cache,asOf:"2026-04-30"},{...cache,historyGeneration:"2026-05-01T01:00:00Z"},{...cache,classificationPeriod:"2026-05"},{...cache,benchmark20:99}])expect(alignPersonalSectorContext(c,trend,generation,periods,today).status).toBe("unavailable");
  expect(alignPersonalSectorContext(cache,trend,generation,{...periods,TPEx:"2026-03"},today).status).toBe("unavailable");
 });
 it("excludes insufficient, ambiguous or inconsistent sectors; independently suppresses invalid flow values",()=>{
  const invalid=[{...row("low coverage"),sample:5,universe:10},{...row("oversample"),sample:11},{...row("bad relative"),relative20:99},{...row("wrong quadrant"),quadrant:"improving" as const},row("dup"),row("dup")];
  const r=alignPersonalSectorContext({...cache,rows:[...invalid,{...row(),flow5:{sample:5,foreignPct:8,trustPct:1},flow20:{sample:9,foreignPct:1,trustPct:.2}}]},trend,generation,periods,today);
  expect(r).toMatchObject({status:"available",excludedRows:6,rows:[{flow5:{foreignPct:null,trustPct:null},flow20:{sample:0,foreignPct:null,trustPct:null}}]});
  expect(alignPersonalSectorContext({...cache,archiveAsOf:"2026-04-30"},trend,generation,periods,today)).toMatchObject({status:"available",archiveAsOf:null,rows:[{flow5:{foreignPct:null,trustPct:null}}]});
 });
});
