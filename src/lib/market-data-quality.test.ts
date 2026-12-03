import {describe,it,expect} from "vitest";
import {summarizeMarketDataQuality} from "./market-data-quality";
import type {TwQuoteCache} from "./market-data";
import type {TwPriceHistoryIndex} from "./price-history-data";
const today="2026-12-03";
const quotes:TwQuoteCache={generatedAt:today,sources:[],quotes:[
  {market:"TWSE",code:"2330",name:"fixture",close:100,date:today},
  {market:"TWSE",code:"2330",name:"fixture",close:100,date:today},
  {market:"TPEx",code:"1234",name:"fixture",close:10,date:"2026-12-02"},
  {market:"TPEx",code:"5678",name:"fixture",close:20,date:"2026-12-04"}
]};
const history:TwPriceHistoryIndex={version:1,generatedAt:today,calendarDays:700,startDate:"2025-06-18",endDate:"2026-12-02",targetEndDate:"2026-12-02",markets:{TWSE:{symbols:1,points:100,buckets:1,candles:99},TPEx:{symbols:1,points:50,buckets:1,candles:40}},failed:[]};
describe("public market data quality",()=>{
 it("weights completeness by observed closes and reports asynchronous market dates",()=>{
  const q=summarizeMarketDataQuality(quotes,history,today);
  expect(q.rate).toBeCloseTo(139/150);
  expect(q.missing).toBe(11);
  expect(q.venues[0]).toMatchObject({date:today,quoteCount:1,newerThanHistory:true});
  expect(q.venues[1]).toMatchObject({date:"2026-12-02",quoteCount:1,newerThanHistory:false});
  expect(q.issues).toContain("上市與上櫃行情日期不同");
  expect(q.issues).toContain("最新收盤行情尚未全部進入歷史庫");
 });
 it("keeps partial source success and never converts absent OHLCV to zero",()=>{
  const h={...history,markets:{...history.markets,TPEx:{...history.markets.TPEx,candles:undefined}}};
  const q=summarizeMarketDataQuality(null,h,today);
  expect(q.points).toBe(150);
  expect(q.rate).toBeNull();
  expect(q.missing).toBeNull();
  expect(q.venues[0].rate).toBe(.99);
  expect(q.issues).toContain("無法讀取收盤行情");
  const noHistory=summarizeMarketDataQuality(quotes,null,today);
  expect(noHistory.failed).toBeNull();
  expect(noHistory.venues[0].date).toBe(today);
 });
 it("rejects impossible counts and dates, marks offline fallback and request errors",()=>{
  const h={...history,offlineFallback:true,endDate:"2026-02-30",markets:{...history.markets,TWSE:{...history.markets.TWSE,candles:101}},failed:[{market:"TWSE" as const,date:today,message:"timeout"}]};
  const q=summarizeMarketDataQuality({...quotes,offlineFallback:true},h,today);
  expect(q.end).toBeNull();
  expect(q.rate).toBeNull();
  expect(q.issues).toContain("收盤行情來自離線備援，非最新確認");
  expect(q.issues).toContain("歷史行情來自離線備援，非最新確認");
  expect(q.failed?.[0].message).toBe("timeout");
 });
});
