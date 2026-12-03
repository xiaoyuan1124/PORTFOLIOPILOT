import {describe,it,expect} from "vitest";
import type {AppState,Holding} from "./types";
import {emptyState} from "./demo-data";
import {DEFAULT_STRATEGY_LAB} from "./strategy-lab";
import {calculatePortfolioRisk} from "./portfolio-risk";
import {calculatePortfolioStress,STRESS_PRESETS} from "./portfolio-stress";
import {dailyPriorityTasks} from "./daily-priority";
import type {TwQuoteCache} from "./market-data";
const stock:Holding={id:"tw",market:"TW",currency:"TWD",type:"stock",symbol:"2330",name:"台積電",sector:"半導體",quantity:100,price:100,averageCost:90,priceSource:"TWSE",priceAsOf:"2026-12-03"};
const us:Holding={...stock,id:"us",market:"US",currency:"USD",type:"etf",symbol:"VOO",name:"VOO",quantity:2,price:100,averageCost:90,priceSource:undefined,priceAsOf:undefined};
const twCash:Holding={...stock,id:"tc",type:"cash",symbol:"CASH-TWD",quantity:1,price:2000,averageCost:2000,priceSource:undefined,priceAsOf:undefined};
const usdCash:Holding={...twCash,id:"uc",market:"US",currency:"USD",symbol:"CASH-USD",price:100,averageCost:100};
const holdings=[stock,us,twCash,usdCash];
const now=new Date("2026-12-03T08:00:00Z");
const state:AppState={...emptyState,holdings,usdTwd:32};
const quotes:TwQuoteCache={generatedAt:"2026-12-03T07:00:00Z",sources:[],quotes:[{market:"TWSE",code:"2317",name:"鴻海",date:"2026-12-03",close:200}]};
const tasks=(s:AppState,q:TwQuoteCache|null=quotes)=>dailyPriorityTasks(s,calculatePortfolioRisk(s.holdings,s.etfCompositions,s.usdTwd),q,now);
describe("portfolio stress scenarios",()=>{
 it("applies market and FX shocks multiplicatively, only FX to dollar cash, and preserves Taiwan cash",()=>{
  const before=JSON.stringify(holdings);
  const result=calculatePortfolioStress(holdings,32,{twPct:-20,usPct:-10,fxPct:-5});
  expect(result.before).toBe(21600);
  expect(result.after).toBeCloseTo(18512);
  expect(result.rows.find(r=>r.key==="TWD")?.after).toBe(2000);
  expect(result.rows.find(r=>r.key==="USD")?.after).toBe(3040);
  expect(JSON.stringify(holdings)).toBe(before);
 });
 it("zero shocks reproduce current NAV and empty portfolios have no percentage",()=>{
  expect(calculatePortfolioStress(holdings,32,{twPct:0,usPct:0,fxPct:0}).delta).toBe(0);
  expect(calculatePortfolioStress([],32,{twPct:0,usPct:0,fxPct:0}).pct).toBeNull();
 });
 it("does not double count ETF components and rejects invalid input",()=>{
  expect(calculatePortfolioStress([us],32,{twPct:-50,usPct:-10,fxPct:0}).after).toBe(5760);
  expect(()=>calculatePortfolioStress(holdings,0,{twPct:0,usPct:0,fxPct:0})).toThrow();
  expect(()=>calculatePortfolioStress(holdings,32,{twPct:-101,usPct:0,fxPct:0})).toThrow();
 });
});
describe("daily priority grouping",()=>{
 it("groups existing integrity and risk warnings with actionable destinations",()=>{
  const result=tasks(state);
  expect(result.find(t=>t.id==="integrity")?.target).toBe("integrity");
  expect(result.find(t=>t.id==="risk")?.target).toBe("risk");
  expect(new Set(result.map(t=>t.id)).size).toBe(result.length);
  expect(tasks({...state,holdings:[{...stock,priceSource:"manual",priceAsOf:undefined}]}).some(t=>t.id==="quotes")).toBe(true);
 });
 it("uses only persisted observation configuration, not implicit defaults, and never trusts offline or ambiguous quotes",()=>{
  expect(tasks(state).some(t=>t.id==="watch")).toBe(false);
  const configured={...state,strategyLab:{...DEFAULT_STRATEGY_LAB,targets:[DEFAULT_STRATEGY_LAB.targets[0]!]}};
  expect(tasks(configured).find(t=>t.id==="watch")).toMatchObject({count:1,target:"lab"});
  expect(tasks(configured,{...quotes,offlineFallback:true}).some(t=>t.id==="watch")).toBe(false);
  expect(tasks(configured,{...quotes,quotes:[...quotes.quotes,...quotes.quotes]}).some(t=>t.id==="watch")).toBe(false);
  expect(tasks(configured,{...quotes,generatedAt:"2026-12-02T07:00:00Z",quotes:[{...quotes.quotes[0]!,date:"2026-12-02"}]}).some(t=>t.id==="watch")).toBe(false);
 });
 it("does not show investment-risk alerts for cash-only or empty portfolios",()=>{
  expect(tasks({...emptyState,holdings:[twCash]}).some(t=>t.id==="risk")).toBe(false);
  expect(tasks(emptyState)).toEqual([]);
 });
});

it("accepts the actual labeled scenario presets used by the UI",()=>{
 for(const preset of STRESS_PRESETS)expect(Number.isFinite(calculatePortfolioStress(holdings,32,preset).after)).toBe(true);
 expect(calculatePortfolioStress(holdings,32,STRESS_PRESETS[0]).after).toBeCloseTo(19960);
});
