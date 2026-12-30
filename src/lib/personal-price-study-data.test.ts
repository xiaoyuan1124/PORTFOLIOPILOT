import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {afterEach,describe,expect,it,vi} from "vitest";
import {loadPersonalPriceStudy} from "./personal-price-study-data";
import {DEFAULT_PERSONAL_STRATEGY} from "./personal-strategy-schema";
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe("personal price study using bundled official files",()=>{
 it("researches a verified stock, on aligned official price and benchmark dates",async()=>{
   const index=JSON.parse(await readFile(resolve("public/data/tw-price-history/index.json"),"utf8"));
   vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date(index.generatedAt));
   vi.stubGlobal("fetch",vi.fn(async (input:string|URL)=>{
     const path=new URL(String(input),"https://app.example").pathname;
     try{return new Response(await readFile(resolve("public"+path),"utf8"),{status:200});}catch{return new Response("missing",{status:404});}
   }));
   const r=await loadPersonalPriceStudy("TWSE","2330",{...DEFAULT_PERSONAL_STRATEGY,drawdownDays:60,relativeStrength:"none",requireMa20:true,minDrawdownPct:0,maxDrawdownPct:35},20,{feeBps:14.25,slippageBps:5,sellTaxBps:30},new AbortController().signal);
   expect(r.symbol).toBe("2330");expect(r.asOf<=index.endDate).toBe(true);
   expect(r.all.trades.length).toBeGreaterThan(0);
   expect(r.all.trades.every(t=>t.entryDate>t.signalDate&&t.exitDate>t.entryDate)).toBe(true);
   expect(Number.isFinite(r.all.returnPct)).toBe(true);expect(Number.isFinite(r.late.benchmarkPct)).toBe(true);
 },30000);
});
