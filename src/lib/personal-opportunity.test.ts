import {describe,it,expect} from "vitest";
import {personalOpportunities} from "./personal-opportunity";
import {DEFAULT_PERSONAL_STRATEGY,personalStrategySchema,type PersonalStrategy} from "./personal-strategy-schema";
import {emptyState} from "./demo-data";
import type {Holding,AppState} from "./types";
import type {CoachResult} from "./personal-strategy";
import type {PersonalMarketContext,SectorContextRow,SectorQuadrant} from "./personal-market-context";
import {serializeStoredState,parseStoredStateRaw} from "./storage";
import {savePersonalStrategyRevision} from "./personal-strategy-revision";
import {parseBackup,serializeBackup} from "./local-data";

const date="2026-12-28",period="2026-11";
const strategy:PersonalStrategy={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"],coreTargetPct:60,satelliteMaxPct:30,positionMaxPct:15,sectorMaxPct:20};
const h=(symbol:string,value:number,type:Holding["type"]="stock",sector="半導體業"):Holding=>({id:symbol,symbol,name:symbol,market:"TW",type,quantity:1,price:value,averageCost:value,currency:"TWD",sector});
const base:AppState={...emptyState,holdings:[h("0050",60000,"etf"),h("CASH-TWD",30000,"cash","現金"),h("2330",10000)]};
const stock=(code:string,industry="半導體業",other:Partial<CoachResult>={}):CoachResult=>({code,industry,market:"TWSE",name:code,asOf:date,latestQuoteDate:date,quoteClose:100,pe:20,revenueYoy:15,revenuePeriod:period,status:"match",reasons:["pass"],close:100,drawdownPct:20,ma20:90,rs20:5,rs60:7,rs120:10,...other});
const rotation=(industry:string,quadrant:SectorQuadrant):SectorContextRow=>({industry,universe:10,sample:10,return5:3,return20:4,relative20:quadrant==="leading"||quadrant==="weakening"?2:-2,momentum:quadrant==="leading"||quadrant==="improving"?3:-3,quadrant,flow5:{sample:10,foreignPct:.5,trustPct:0},flow20:{sample:10,foreignPct:1,trustPct:0}});
const market={status:"available" as const,asOf:date,regime:"mixed" as const,sourceUrl:"https://www.twse.com.tw/",close:100,ma20:100,ma60:100,ma120:100,return5:0,return20:0,return60:0,drawdown120:0};
const context:PersonalMarketContext={market,sectors:{status:"available",asOf:date,classificationPeriod:period,archiveAsOf:date,rows:[rotation("半導體業","improving"),rotation("航運業","leading"),rotation("食品工業","lagging")],excludedRows:0}};
const run=(rows:CoachResult[],s=strategy,state=base,c=context,order:"context"|"objective"="context")=>personalOpportunities(rows,s,state,c,undefined,order);
describe("personal opportunity research priority",()=>{
 it("uses objective-specific sector preferences only among hard-gate matches; preserves original order on demand",()=>{
  const rows=[stock("1111","航運業",{drawdownPct:30}),stock("2222","食品工業",{drawdownPct:40}),stock("3333","半導體業",{drawdownPct:20}),stock("4444","航運業",{status:"miss",drawdownPct:99})];
  const s={...strategy,objective:"rebound" as const};
  const ranked=run(rows,s);
  expect(ranked.map(o=>[o.candidate.code,o.status])).toEqual([["3333","priority"],["1111","priority"],["2222","watch"],["4444","unmatched"]]);
  expect(run(rows,s,base,context,"objective").map(o=>o.candidate.code)).toEqual(["2222","1111","3333","4444"]);
  expect(run(rows,{...s,objective:"growth"})[0]?.candidate.code).toBe("1111");
 });
 it("blocks selected market and sector conditions without changing the original stock-gate result",()=>{
  const a=stock("2330");
  expect(run([a],{...strategy,marketTrendRule:"bullish"})[0]).toMatchObject({status:"hold",candidate:{status:"match"}});
  expect(run([a],{...strategy,sectorTrendRule:"leading"})[0]?.status).toBe("hold");
  expect(run([a],{...strategy,sectorTrendRule:"improving"})[0]?.status).toBe("priority");
  const bearish={...context,market:{...market,regime:"bearish" as const}};
  expect(run([a],{...strategy,marketTrendRule:"not-bearish"},base,bearish)[0]?.status).toBe("hold");
  expect(run([a],strategy,base,bearish)[0]?.status).toBe("watch");
 });
 it("uses current aggregate room, never proposes new satellites at allocation caps or with a low core",()=>{
  expect(run([stock("2330")])[0]).toMatchObject({status:"priority",roomPct:5});
  expect(run([stock("1234")])[0]).toMatchObject({status:"priority",roomPct:10});
  expect(run([stock("2330")],{...strategy,positionMaxPct:10})[0]).toMatchObject({status:"hold",roomPct:0});
  expect(run([stock("1234")],{...strategy,coreTargetPct:65})[0]?.status).toBe("hold");
  expect(run([stock("1234")],{...strategy,sectorMaxPct:10})[0]?.status).toBe("hold");
  expect(run([stock("1234")],{...strategy,satelliteMaxPct:10,positionMaxPct:10,sectorMaxPct:10})[0]?.status).toBe("hold");
 });
 it("fails safely on missing prices, unmatched classifications, unknown ETF exposure and ambiguous identity",()=>{
  expect(run([stock("1234")],strategy,{...base,holdings:[]})[0]?.status).toBe("unknown");
  expect(run([stock("1234")],strategy,{...base,holdings:base.holdings.map(h=>h.symbol==="2330"?{...h,type:"etf"}:h)})[0]?.status).toBe("unknown");
  expect(run([stock("2330","航運業")])[0]).toMatchObject({status:"unknown",roomPct:null});
  expect(run([stock("1234","不存在")])[0]?.status).toBe("unknown");
  expect(run([stock("1234","半導體業",{revenuePeriod:"2026-10"})])[0]?.sector).toBeNull();
  const noMarket:PersonalMarketContext={...context,market:{status:"unavailable",asOf:date,reason:"missing"}};
  expect(run([stock("1234")],{...strategy,marketTrendRule:"not-bearish"},base,noMarket)[0]?.status).toBe("unknown");
  expect(run([stock("1234"),stock("1234","航運業",{market:"TPEx"})]).every(o=>o.status==="unknown")).toBe(true);
 });
 it("does not apply satellite rules to configured core candidates or modify ledger/strategy",()=>{
  const s={...strategy,coreSymbols:["TW:0050","TW:2330"],sectorTrendRule:"leading" as const},before=JSON.stringify(base);
  expect(run([stock("2330")],s)[0]?.status).toBe("core");
  expect(JSON.stringify(base)).toBe(before);
 });
 it("preserves newly selected optional rule settings, revisions and old backups",()=>{
  const selected={...strategy,marketTrendRule:"bullish" as const,sectorTrendRule:"positive-momentum" as const};
  const saved=savePersonalStrategyRevision(base,selected,"2026-12-28T01:00:00.000Z","new rules");
  expect(parseStoredStateRaw(serializeStoredState(saved)).personalStrategy).toEqual(selected);
  expect(parseBackup(serializeBackup(saved)).personalStrategyRevisions?.[0]?.profile).toEqual(selected);
  expect(parseBackup(JSON.stringify({version:19,exportedAt:"2026-12-28T01:00:00Z",state:{...base,personalStrategy:strategy}})).personalStrategy?.marketTrendRule).toBeUndefined();
  expect(personalStrategySchema.safeParse({...strategy,sectorTrendRule:"invented"}).success).toBe(false);
 });
});
