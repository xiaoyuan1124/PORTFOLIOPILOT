import {describe,it,expect} from "vitest";
import {runPersonalPriceStudy} from "./personal-price-study";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
import type {TwPriceHistorySeries} from "./price-history-data";
const dates=Array.from({length:200},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const last=dates.at(-1)!;
const history:TwPriceHistorySeries={market:"TWSE",symbol:"0050",name:"測試",startDate:dates[0]!,endDate:last,generatedAt:last,points:dates.map((d,i)=>[d,100+i])};
const bench=new Map(dates.map(d=>[d,100]));
const s={...DEFAULT_PERSONAL_STRATEGY,drawdownDays:20 as const,relativeStrength:"none" as const,requireMa20:true,minDrawdownPct:0,maxDrawdownPct:100};
const costs={feeBps:0,slippageBps:0,sellTaxBps:0};
describe("personal price-only study",()=>{
 it("uses next close, independent chronological windows, and honest price benchmark",()=>{
  const r=runPersonalPriceStudy(history,s,dates,bench,last,10,costs);
  expect(r.all.returnPct).toBeGreaterThan(0);
  expect(r.all.benchmarkPct).toBe(0);
  expect(r.all.trades.length).toBeGreaterThan(5);
  expect(r.all.trades[0]).toMatchObject({signalDate:dates[19],entryDate:dates[20],exitDate:dates[30],entryPrice:120,exitPrice:130});
  expect(r.late.start).toBe(r.splitDate);
  expect(r.late.equity[0]!.strategy).toBe(100000);
  expect(r.early.trades.every(t=>t.exitDate<r.splitDate)).toBe(true);
  expect(r.late.trades.every(t=>t.signalDate>=r.splitDate)).toBe(true);
 });
 it("never uses today's fundamental limits on historical dates or future prices",()=>{
  const a=runPersonalPriceStudy(history,s,dates,bench,last,10,costs);
  const b=runPersonalPriceStudy({...history,points:[...history.points,["2027-01-01",1000000]]},{...s,maxPe:1,minRevenueYoy:1000,industryQuery:"不可能"},dates,bench,last,10,costs);
  expect(a).toEqual(b);
  const changed={...history,points:history.points.map(([d,v]):[string,number]=>[d,d>=a.splitDate?v*1.1:v])};
  expect(runPersonalPriceStudy(changed,s,dates,bench,last,10,costs).early).toEqual(a.early);
 });
 it("deducts cost and reports zero trades distinctly",()=>{
  const gross=runPersonalPriceStudy(history,s,dates,bench,last,10,costs);
  const net=runPersonalPriceStudy(history,s,dates,bench,last,10,{feeBps:14.25,slippageBps:5,sellTaxBps:30});
  expect(net.all.returnPct).toBeLessThan(gross.all.returnPct);
  const no=runPersonalPriceStudy(history,{...s,minDrawdownPct:40},dates,bench,last,10,costs);
  expect(no.all).toMatchObject({returnPct:0,winRatePct:null,trades:[]});
 });
 it("rejects missing and conflicting sessions instead of fabricating data",()=>{
  expect(()=>runPersonalPriceStudy({...history,points:history.points.filter(p=>p[0]!==dates[80])},s,dates,bench,last,10,costs)).toThrow(/缺日/);
  expect(()=>runPersonalPriceStudy(history,s,dates,bench,last,10,costs,[dates[90]!])).toThrow(/缺日/);
  expect(()=>runPersonalPriceStudy(history,s,dates.slice(-30),bench,last,10,costs)).toThrow(/太短/);
  expect(()=>runPersonalPriceStudy({...history,points:history.points.map(([d,v],i)=>[d,i>=100?v/4:v])},s,dates,bench,last,10,costs)).toThrow(/斷層/);
 });
});
