import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {afterEach,describe,expect,it,vi} from "vitest";
import {scanPersonalStrategy} from "./personal-strategy-scan";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe("personal strategy scan from checked-in official datasets",()=>{
 it("uses the common close and counts each candidate once; reports incomplete data",async()=>{
  const index=JSON.parse(await readFile(resolve("public/data/tw-price-history/index.json"),"utf8"));
  // Use the existing generation's own date so tests do not depend on wall time.
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date(index.generatedAt));
  vi.stubGlobal("fetch",vi.fn(async (input:string|URL)=>{
   const pathname=new URL(String(input),"https://app.example").pathname;
   try{return new Response(await readFile(resolve("public"+pathname),"utf8"),{status:200});}
   catch{return new Response("missing",{status:404});}
  }));
  const progress:Array<[number,number]>=[];
  const result=await scanPersonalStrategy({...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"],objective:"value",industryQuery:"半導體",maxPe:25,relativeStrength:"none",requireMa20:false,minRevenueYoy:null,maxDrawdownPct:100},new AbortController().signal,(done,total)=>progress.push([done,total]));
  expect(result.asOf<=index.endDate).toBe(true);
  expect(result.universe).toBeGreaterThan(1000);
  expect(result.rows.length).toBe(result.universe);
  expect(new Set(result.rows.map(r=>r.market+":"+r.code)).size).toBe(result.universe);
  expect(progress.at(-1)).toEqual([result.universe,result.universe]);
  const matches=result.rows.filter(r=>r.status==="match");
  expect(matches.length).toBeGreaterThan(0);
  const context=result.context;
  expect(context.market.asOf).toBe(result.asOf);
  expect(context.sectors.asOf).toBe(result.asOf);
  // The checked-in cache may advance independently of the price history on later
  // maintenance runs. Do not require a stale cache to be treated as current.
  const rotation=JSON.parse(await readFile(resolve("public/data/tw-sector-rotation.json"),"utf8"));
  if(rotation.asOf!==result.asOf||rotation.historyGeneration!==index.generatedAt)expect(context.sectors.status).toBe("unavailable");
  else if(context.market.status==="available"&&rotation.classificationPeriod===result.latestPeriod.TWSE&&rotation.classificationPeriod===result.latestPeriod.TPEx){
   expect(context.sectors.status).toBe("available");
   if(context.sectors.status==="available"){
    expect(context.sectors.rows.length).toBeGreaterThan(5);
    expect(context.sectors.rows.every(r=>r.sample>=5&&r.sample/r.universe>=.6)).toBe(true);
   }
  }
  console.log("Market context:",JSON.stringify({market:context.market,sectors:context.sectors.status==="available"?{status:context.sectors.status,count:context.sectors.rows.length,asOf:context.sectors.asOf}:context.sectors}));

  expect(matches.every(r=>r.pe!==null&&r.pe>0&&r.pe<=25&&r.industry.includes("半導體")&&r.close!==null&&r.drawdownPct!==null)).toBe(true);
  console.log("Personal scan",result.asOf,"universe",result.universe,"match",matches.length,"missing",result.rows.filter(r=>r.status==="missing").length);
 },30000);
 it("cancels before any results can be published",async()=>{
  const abort=new AbortController();abort.abort();
  // Cached data loaders may be invoked before the early check; no result is published.
  vi.stubGlobal("fetch",vi.fn(async ()=>new Response("missing",{status:404})));
  const progress=vi.fn();
  await expect(scanPersonalStrategy(DEFAULT_PERSONAL_STRATEGY,abort.signal,progress)).rejects.toBeDefined();
  expect(progress).not.toHaveBeenCalled();
 });
});
