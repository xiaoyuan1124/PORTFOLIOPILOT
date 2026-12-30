import {describe,it,expect} from "vitest";
import {buildWidgetMarket} from "./widget-market";
import type {BenchmarkSeries} from "./benchmark";
const today="2026-12-29";
const benchmark={id:"TWSE:TAIEX-PRICE",returnType:"price_return",asOf:today,points:[{date:"2026-12-28",value:100},{date:today,value:102}]} as BenchmarkSeries;
const daily={version:1,asOf:today,points:[{date:"2026-12-28",contract:"202701",close:101},{date:today,contract:"202701",close:103}]};
describe("widget market data",()=>{
 it("publishes dated verified index and near-month daily observations, never relabels daily as night",()=>{
  const result=buildWidgetMarket(benchmark,daily,null,today);
  expect(result.taiex).toMatchObject({date:today,close:102,values:[100,102]});
  expect(result.txDay).toMatchObject({date:today,close:103,contract:"202701",kind:"daily",values:[101,103]});
  expect(result.txNight).toBeNull();
 });
 it("rejects future, duplicate or invalid series instead of drawing fabricated values",()=>{
  const result=buildWidgetMarket({...benchmark,asOf:"2027-01-01"}, {...daily,points:[...daily.points,{date:today,contract:"202701",close:999}]},null,today);
  expect(result.taiex).toBeNull();expect(result.txDay).toBeNull();expect(result.txNight).toBeNull();
 });
});
