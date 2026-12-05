import {describe,expect,it} from "vitest";
import type {AppState,Holding,EtfComposition} from "./types";
import {previewAdditionalEtfExposure} from "./global-etf-exposure-preview";
import {calculatePortfolioRisk} from "./portfolio-risk";
const holding=(id:string,symbol:string,type:Holding["type"],price:number,extra:Partial<Holding>={}):Holding=>({id,symbol,name:symbol,type,price,quantity:1,averageCost:price,market:"TW",currency:"TWD",sector:"未分類",...extra});
const state:AppState={holdings:[holding("a","00412A","etf",10000),holding("b","00412A","etf",5000),holding("c","2330","stock",2000),holding("d","cash","cash",3000)],etfCompositions:[],journal:[],activities:[],snapshots:[],usdTwd:32};
const row=(code:string,weightPct:number)=>({code,name:code,weightPct,shares:100});
const snapshot={symbol:"00412A",name:"fund",issuer:"issuer",url:"https://example.com",asOf:"2026-12-02",kind:"assets" as const,holdings:[row("2330",9.33),row("6857 JP",4.39),row("002463 C2",2.79)],stockWeightPct:16.51};
const quotes=[{code:"2330",market:"TWSE" as const}];
const sources=[{symbol:"00412A",status:"ok" as const}];
const today="2026-12-05";
describe("read-only ETF exposure supplement",()=>{
 it("combines same fund accounts and direct holdings without adding assets twice",()=>{
  const initial=JSON.stringify(state);
  const p=previewAdditionalEtfExposure(state,[snapshot],sources,quotes,today);
  expect(p.before.portfolioValueTwd).toBe(20000);
  expect(p.after.portfolioValueTwd).toBe(20000);
  expect(p.after.etfValueTwd).toBe(15000);
  expect(p.funds).toHaveLength(1);
  expect(p.funds[0]?.coveredValueTwd).toBeCloseTo(1399.5);
  expect(p.after.unresolvedEtfValueTwd).toBeCloseTo(13600.5);
  expect(p.rows[0]?.directValueTwd).toBe(2000);
  expect(p.rows[0]?.additionalValueTwd).toBeCloseTo(1399.5);
  expect(p.rows[0]?.totalValueTwd).toBeCloseTo(3399.5);
  expect(p.rows[0]?.portfolioPct).toBeCloseTo(16.9975);
  expect(p.rows).toHaveLength(1);
  expect(JSON.stringify(state)).toBe(initial);
 });
 it("uses the same supplemental composition in risk and look-through without changing original state",()=>{
  const p=previewAdditionalEtfExposure(state,[snapshot],sources,quotes,today);
  const effective=[...state.etfCompositions,...p.supplemental];
  const risk=calculatePortfolioRisk(state.holdings,effective,state.usdTwd);
  expect(risk.companyExposures).toEqual(p.after.exposures);
  expect(risk.unresolvedEtfValueTwd).toEqual(p.after.unresolvedEtfValueTwd);
  expect(risk.portfolioValueTwd).toBe(p.before.portfolioValueTwd);
  expect(state.etfCompositions).toEqual([]);
 });
 it("never replaces existing local composition or adds the same fund twice",()=>{
  const composition:EtfComposition={id:"local",etfMarket:"TW",etfSymbol:"00412A",etfName:"fund",asOf:"2026-11-01",sourceName:"local",sourceUrl:"https://example.com",sourceType:"user_import",constituents:[{market:"TW",symbol:"2330",name:"TSMC",sector:"chip",weightPct:20}]};
  const p=previewAdditionalEtfExposure({...state,etfCompositions:[composition]},[snapshot],sources,quotes,today);
  expect(p.funds).toHaveLength(0);
  expect(p.after).toBe(p.before);
  expect(p.after.coveredEtfValueTwd).toBeCloseTo(3000);
 });
 it("does not promote PCF, future or ambiguous dates, failed sources or unresolved securities",()=>{
  for(const p of [
   previewAdditionalEtfExposure(state,[{...snapshot,kind:"pcf"}],sources,quotes,today),
   previewAdditionalEtfExposure(state,[{...snapshot,asOf:"2026-12-06"}],sources,quotes,today),
   previewAdditionalEtfExposure(state,[snapshot,snapshot],sources,quotes,today),
   previewAdditionalEtfExposure(state,[snapshot],[{symbol:"00412A",status:"stale"}],quotes,today),
   previewAdditionalEtfExposure(state,[snapshot],sources,[],today)
  ]){expect(p.funds).toHaveLength(0);expect(p.rows).toHaveLength(0);expect(p.after.unresolvedEtfValueTwd).toBe(15000);expect(p.skipped).toHaveLength(1);}
 });
 it("uses the latest eligible date, not the highest weight or input order",()=>{
  const newest={...snapshot,asOf:"2026-12-04",holdings:[row("2330",5)],stockWeightPct:5};
  const p=previewAdditionalEtfExposure(state,[newest,snapshot],sources,quotes,today);
  expect(p.funds[0]?.asOf).toBe(newest.asOf);
  expect(p.funds[0]?.coveredValueTwd).toBeCloseTo(750);
 });
});
