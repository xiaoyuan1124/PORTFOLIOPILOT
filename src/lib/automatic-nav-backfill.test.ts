import {describe,it,expect,vi} from "vitest";
import {emptyState} from "./demo-data";
import {inventoryKey,missingNavDates,planNavBackfill,reconstructDailyNav,appendReconstructedNav,withInventoryCheckpoint,syncCurrentTaiwanCloses} from "./automatic-nav-backfill";
import {appStateSchema} from "./schema";
import type {Holding,AppState} from "./types";
const h:Holding={id:"s",symbol:"2330",name:"台積電",type:"stock",market:"TW",currency:"TWD",quantity:2,price:999,averageCost:100,sector:"半導體",priceSource:"TWSE",priceAsOf:"2026-12-01"};
const c:Holding={id:"c",symbol:"CASH",name:"現金",type:"cash",market:"TW",currency:"TWD",quantity:1,price:300,averageCost:300,sector:"現金"};
const holdings=[h,c],today="2026-12-03",date="2026-12-02";
const old={date:"2026-12-01",total:500,cost:500,gain:0,usdTwd:32,inventoryKey:inventoryKey(holdings)};
const state:AppState={...emptyState,holdings,snapshots:[old]};
const data={quotes:[{market:"TWSE" as const,code:"2330",name:"台積電",date,close:120}],index:null,series:new Map()};
describe("automatic daily NAV backfill",()=>{
 it("fills yesterday without opening the app that day",()=>{const p=planNavBackfill(state,today);expect(p.jobs.map(j=>j.date)).toEqual([date]);const row=reconstructDailyNav(p.jobs[0]!,data);expect(row).toMatchObject({date,total:540,cost:500,gain:40,origin:"reconstructed",priceDate:date});const saved=appendReconstructedNav(state,[row],today);expect(saved.snapshots).toHaveLength(2);expect(saved.holdings).toBe(state.holdings);expect(appendReconstructedNav(saved,[row],today)).toBe(saved);});
 it("replaces only a marked provisional close and retains its original observed figures",()=>{const provisional={...old,date,provisional:true as const,total:999,gain:499};const s={...state,snapshots:[old,provisional]};expect(planNavBackfill(s,today).jobs.map(j=>j.date)).toEqual([date]);const row=reconstructDailyNav(planNavBackfill(s,today).jobs[0]!,data);const fixed=appendReconstructedNav(s,[row],today);expect(fixed.snapshots[1]).toMatchObject({total:540,origin:"reconstructed",observed:{total:999,cost:500,gain:499,usdTwd:32}});expect(fixed.snapshots[1]?.provisional).toBeUndefined();expect(appendReconstructedNav({...s,snapshots:[old,{...provisional,provisional:undefined}]},[row],today).snapshots[1]?.total).toBe(999);});
 it("legacy dates require confirmation",()=>{const legacy={...state,snapshots:[{...old,inventoryKey:undefined}]};expect(planNavBackfill(legacy,today).legacy).toEqual([date]);expect(planNavBackfill(legacy,today,true).jobs).toHaveLength(1);});
 it("blocks unrecorded manual quantity and cash changes even with confirmation",()=>{expect(planNavBackfill({...state,holdings:[{...h,quantity:3},c]},today,true).blocked).toHaveLength(1);expect(planNavBackfill({...state,holdings:[h,{...c,price:600}]},today).blocked).toHaveLength(1);});
 it("quote-only price changes do not invalidate inventory evidence",()=>expect(planNavBackfill({...state,holdings:[{...h,price:130},c]},today).jobs).toHaveLength(1));
 it("never uses a current quote as a missing weekday close",()=>expect(()=>reconstructDailyNav(planNavBackfill(state,today).jobs[0]!,{...data,quotes:[{...data.quotes[0]!,date:today}]})).toThrow(/缺/));
 it("weekend uses only preceding verified Friday and labels the price date",()=>{const job={date:"2026-11-29",holdings,usdTwd:32};expect(reconstructDailyNav(job,{...data,quotes:[{...data.quotes[0]!,date:"2026-11-27"}]})).toMatchObject({date:"2026-11-29",priceDate:"2026-11-27",total:540});expect(()=>reconstructDailyNav(job,data)).toThrow();});
 it("retains evidence through serialization and does not change original historical snapshot",()=>{const prepared=withInventoryCheckpoint(state,new Date(2026,11,3,12));const parsed=appStateSchema.parse(prepared);expect(parsed.snapshots[0]).toEqual(old);expect(parsed.snapshots.at(-1)?.inventoryKey).toBe(inventoryKey(holdings));});
 it("blocks foreign currency, skips demo and never creates future dates",()=>{const us={...h,currency:"USD" as const,market:"US" as const};const s={...state,holdings:[us],snapshots:[{...old,inventoryKey:inventoryKey([us])}]};expect(planNavBackfill(s,today).blocked).toHaveLength(1);expect(missingNavDates({...state,dataMode:"demo"},today)).toEqual([]);});
});

it("treats zero cash account creation as economically neutral for inventory evidence",()=>{const zero={...c,price:0,averageCost:0};expect(inventoryKey([h,zero])).toBe(inventoryKey([h]));const before={...state,holdings:[h,zero],snapshots:[{...old,inventoryKey:JSON.stringify([["s","TW","2330","stock","TWD","",2,100],["c","TW","CASH","cash","TWD","",1,0]].sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))}]};expect(planNavBackfill(before,today).jobs).toHaveLength(1);});

describe("foreground official closing mark",()=>{
 const cache={generatedAt:"2026-12-02T06:30:00Z",sources:[],quotes:[{market:"TWSE" as const,code:"2330",name:"台積電",date:"2026-12-02",close:120}]};
 const morning=new Date("2026-12-03T02:00:00Z");
 it("updates only official mark and date, retains quantity/cost/ledger/history",()=>{const r=syncCurrentTaiwanCloses(state,cache,morning);expect(r.updated).toBe(1);expect(r.state.holdings[0]).toMatchObject({price:120,priceAsOf:"2026-12-02",quantity:2,averageCost:100});expect(r.state.activities).toBe(state.activities);expect(r.state.snapshots).toBe(state.snapshots);expect(r.state.holdings[1]).toBe(c);expect(syncCurrentTaiwanCloses(r.state,cache,morning).state).toBe(r.state);});
 it("does not overwrite explicit manual marks or offline/stale/future prices",()=>{const manual={...state,holdings:[{...h,priceSource:"manual" as const,priceAsOf:undefined},c]};expect(syncCurrentTaiwanCloses(manual,cache,morning).state).toBe(manual);expect(syncCurrentTaiwanCloses(state,{...cache,offlineFallback:true},morning).state).toBe(state);expect(syncCurrentTaiwanCloses(state,cache,new Date("2026-12-03T08:00:00Z")).state).toBe(state);const future={...cache,quotes:[{...cache.quotes[0]!,date:"2026-12-04"}]};expect(syncCurrentTaiwanCloses(state,future,morning).state).toBe(state);});
});

it("shares quote and history index requests with foreground research without weakening same-day validation",async()=>{
 const requests:string[]=[];
 const generation="nav-shared-test";
 const quoteCache={generatedAt:"2026-12-02T06:30:00Z",sources:[],quotes:data.quotes};
 const index={version:1,generatedAt:generation,calendarDays:400,startDate:date,endDate:date,targetEndDate:date,markets:{TWSE:{symbols:1,points:1,buckets:1},TPEx:{symbols:0,points:0,buckets:0}},failed:[]};
 vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
  const url=String(input);requests.push(url);
  const payload=url.includes("tw-quotes.json")?quoteCache:url.includes("/index.json")?index:{version:1,generatedAt:generation,market:"TWSE",prefix:"23",startDate:date,endDate:date,securities:{"2330":{name:"台積電",points:[[date,120]]}}};
  return {ok:true,headers:new Headers(),json:async()=>payload} as Response;
 }));
 try{
  const {researchQuotes,researchHistoryIndex}=await import("./research-data");
  const {fetchDailyNavBackfill}=await import("./automatic-nav-backfill");
  const [result]=await Promise.all([fetchDailyNavBackfill(state,today,false,new AbortController().signal),researchQuotes(true),researchHistoryIndex(true)]);
  expect(result.rows[0]).toMatchObject({date,total:540,cost:500});
  expect(requests.filter(x=>x.includes("tw-quotes.json"))).toHaveLength(1);
  expect(requests.filter(x=>x.includes("/index.json"))).toHaveLength(1);
  expect(requests.filter(x=>x.includes("twse-23.json"))).toHaveLength(1);
 }finally{vi.unstubAllGlobals();}
});
