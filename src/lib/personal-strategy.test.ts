import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {DEFAULT_PERSONAL_STRATEGY,personalStrategySchema,objectivePreset} from "./personal-strategy-schema";
import {assessPersonalPortfolio,evaluateCoachCandidate,rankCoachCandidates,type CoachCandidate} from "./personal-strategy";
import {serializeStoredState,parseStoredStateRaw} from "./storage";
import {serializeBackup,parseBackup} from "./local-data";
import {prepareBackupRestore} from "./backup-restore-preview";
import {dailyPriorityTasks} from "./daily-priority";
import {calculatePortfolioRisk} from "./portfolio-risk";
import type {Holding} from "./types";
import type {TwPriceHistorySeries} from "./price-history-data";

const strategy={...DEFAULT_PERSONAL_STRATEGY,coreSymbols:["TW:0050"]};
const holding=(id:string,symbol:string,price:number,type:Holding["type"]="stock",overrides:Partial<Holding>={}):Holding=>({id,symbol,name:symbol,market:"TW",type,quantity:1,price,averageCost:price,currency:"TWD",sector:"半導體",...overrides});
const dates=Array.from({length:121},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const series:TwPriceHistorySeries={market:"TWSE",symbol:"2330",name:"測試",generatedAt:"2026-05-01",startDate:dates[0]!,endDate:dates.at(-1)!,points:dates.map((d,i)=>[d,i===80?200:i===79||i===81?170:100+i/2])};
const candidate:CoachCandidate={market:"TWSE",code:"2330",name:"測試",industry:"半導體",asOf:dates.at(-1)!,latestQuoteDate:dates.at(-1)!,quoteClose:160,pe:18,revenueYoy:8,revenuePeriod:"2026-03"};
const benchmark=new Map(dates.map(d=>[d,100]));
const rebound={...strategy,drawdownDays:60 as const,minDrawdownPct:15,maxDrawdownPct:25,requireMa20:true,relativeStrength:"20" as const};

describe("personal strategy profile and portfolio",()=>{
 it("validates percentages, core designation and bounds",()=>{
  expect(personalStrategySchema.safeParse(strategy).success).toBe(true);
  for(const p of [{coreSymbols:[]},{coreSymbols:["TW:0050","tw:0050"]},{satelliteMaxPct:20},{positionMaxPct:6},{minDrawdownPct:50},{maxPe:NaN}]) expect(personalStrategySchema.safeParse({...strategy,...p}).success).toBe(false);
  expect(objectivePreset("rebound")).toMatchObject({minDrawdownPct:15,requireMa20:true});
 });
 it("aggregates positions across brokers, cash, and currency without mutating state",()=>{
  const state={...emptyState,usdTwd:30,holdings:[holding("a","0050",80000,"etf"),holding("b","2330",4000),holding("c","2330",3000,"stock",{account:"second"}),holding("u","QQQ",100,"etf",{market:"US",currency:"USD"}),holding("d","CASH",10000,"cash")]};
  const original=JSON.stringify(state);
  const a=assessPersonalPortfolio(state,strategy);
  expect(a).toMatchObject({total:100000,corePct:80,satellitePct:10,cashPct:10,coreGap:10000,satelliteExcess:5000,direction:"reduce",unknownSectorPct:3});
  expect(a.rows.find(r=>r.key==="TW:2330")).toMatchObject({valueTwd:7000,overLimit:true});
  expect(a.rows.find(r=>r.key==="TW:2330")?.pct).toBeCloseTo(7);
  expect(a.sectors.find(r=>r.label==="半導體")).toMatchObject({overLimit:true});
  expect(a.sectors.find(r=>r.label==="半導體")?.pct).toBeCloseTo(7);
  expect(JSON.stringify(state)).toBe(original);
  expect(dailyPriorityTasks({...state,personalStrategy:strategy},calculatePortfolioRisk(state.holdings,[],30),null).some(t=>t.id==="personal-strategy")).toBe(true);
 });
 it("does not guess missing valuation or ETF exposures",()=>{
  expect(assessPersonalPortfolio(emptyState,strategy).direction).toBe("empty");
  const state={...emptyState,holdings:[holding("a","0050",95,"etf"),holding("b","00999",2,"etf"),holding("c","2330",0),holding("d","CASH",3,"cash")]};
  expect(assessPersonalPortfolio(state,strategy)).toMatchObject({missingPrice:true,unknownSectorPct:2,direction:"verify"});
  const clean={...state,holdings:state.holdings.filter(h=>h.price>0)};
  expect(assessPersonalPortfolio(clean,strategy).direction).toBe("verify");
 });
 it("persists and restores profile; older portfolios remain valid",()=>{
  const state={...emptyState,personalStrategy:strategy};
  expect(parseStoredStateRaw(serializeStoredState(state)).personalStrategy).toEqual(strategy);
  expect(parseBackup(serializeBackup(state)).personalStrategy).toEqual(strategy);
  expect(prepareBackupRestore(emptyState,serializeBackup(state),"strategy.json").rows.some(r=>r.label==="個人投資策略"&&r.added===1)).toBe(true);
  expect(parseStoredStateRaw(serializeStoredState(emptyState)).personalStrategy).toBeUndefined();
 });
});
describe("personal strategy stock screening",()=>{
 it("calculates positive high-close drawdown and benchmark-relative returns",()=>{
  const row=evaluateCoachCandidate(candidate,rebound,series,dates,benchmark);
  expect(row.status).toBe("match");
  expect(row.drawdownPct).toBeCloseTo(20);
  expect(row.rs20).toBeCloseTo((160/150-1)*100);
  expect(row.rs60).toBeCloseTo((160/130-1)*100);
  expect(row.rs120).toBeCloseTo(60);
 });
 it("rejects expensive, negative momentum and industry mismatch",()=>{
  expect(evaluateCoachCandidate({...candidate,pe:90},rebound,null,[],benchmark).status).toBe("miss");
  expect(evaluateCoachCandidate(candidate,{...rebound,industryQuery:"航運"},null,[],benchmark).status).toBe("miss");
  const strongBenchmark=new Map(dates.map((d,i)=>[d,100+i]));
  expect(evaluateCoachCandidate(candidate,rebound,series,dates,strongBenchmark).status).toBe("miss");
 });
 it("does not treat missing PE, failed sessions, or conflicting prices as matches",()=>{
  expect(evaluateCoachCandidate({...candidate,pe:null},rebound,series,dates,benchmark).status).toBe("missing");
  expect(evaluateCoachCandidate({...candidate,quoteClose:159},rebound,series,dates,benchmark).status).toBe("missing");
  expect(evaluateCoachCandidate(candidate,rebound,{...series,points:series.points.filter(p=>p[0]!==dates[100])},dates,benchmark).status).toBe("missing");
  expect(evaluateCoachCandidate(candidate,rebound,series,dates,benchmark,[dates[100]!]).status).toBe("missing");
  expect(evaluateCoachCandidate(candidate,rebound,{...series,points:[...series.points,[dates[100]!,500]]},dates,benchmark).status).toBe("missing");
  expect(evaluateCoachCandidate(candidate,rebound,series,dates,new Map()).status).toBe("missing");
  expect(evaluateCoachCandidate(candidate,rebound,{...series,points:series.points.map(([d,v],i)=>[d,i===100?v*2:v])},dates,benchmark).reasons[0]).toContain("斷層");
 });
 it("sorts matching candidates by the selected objective before nonmatches",()=>{
  const r=evaluateCoachCandidate(candidate,rebound,series,dates,benchmark);
  const cheap={...r,code:"1234",pe:10,drawdownPct:16,revenueYoy:20};
  const deep={...r,code:"4321",pe:25,drawdownPct:40,revenueYoy:1};
  const missing={...r,code:"1111",pe:1,status:"missing" as const};
  expect(rankCoachCandidates([deep,missing,cheap],"value").map(r=>r.code)).toEqual(["1234","4321","1111"]);
  expect(rankCoachCandidates([deep,cheap],"rebound")[0]?.code).toBe("4321");
  expect(rankCoachCandidates([deep,cheap],"growth")[0]?.code).toBe("1234");
 });
});
