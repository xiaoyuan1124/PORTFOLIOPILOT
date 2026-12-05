import {describe,expect,it} from "vitest";
import fixture from "./__fixtures__/global-etf-00412a-20261202.json";
import {previewAdditionalEtfExposure} from "./global-etf-exposure-preview";
import {calculatePortfolioRisk} from "./portfolio-risk";
import {buildPortfolioReport,portfolioReportToCsv,portfolioReportToMarkdown} from "./portfolio-report";
import {emptyState} from "./demo-data";
import type {AppState,Holding} from "./types";
type Inputs=Parameters<typeof previewAdditionalEtfExposure>;
const snapshot=fixture.snapshot as Inputs[1][number];
const source=fixture.source as Inputs[2][number];
const quotes=fixture.identities as Inputs[3];
const fund:Holding={id:"archive-etf",symbol:"00412A",name:snapshot.name,market:"TW",currency:"TWD",type:"etf",sector:"未分類",quantity:100,price:100,averageCost:100};
const direct:Holding={id:"archive-nvda",symbol:"NVDA",name:"NVIDIA",market:"US",currency:"USD",type:"stock",sector:"未分類",quantity:1,price:100,averageCost:100};
const state:AppState={...emptyState,usdTwd:32,holdings:[fund,direct],etfCompositions:[]};
const estimate=(today="2026-12-05",s=snapshot,src=source)=>previewAdditionalEtfExposure(state,[s],[src],quotes,today);
describe("actual archived 00412A public disclosure regression",()=>{
 it("reproduces 53-stock issuer archive and 39 matched estimate rows without inventing weight",()=>{
  expect(fixture.provenance.commit).toBe("870df4372958ad6e08ce1aa16d87ae4defcfdec6");
  expect(snapshot.holdings).toHaveLength(53);
  expect(snapshot.stockWeightPct).toBeCloseTo(89.19);
  const original=JSON.stringify(state),p=estimate();
  expect(p.supplemental[0]?.constituents).toHaveLength(39);
  expect(p.funds[0]?.twWeightPct).toBeCloseTo(53.69);
  expect(p.funds[0]?.reviewedUsWeightPct).toBeCloseTo(12.69);
  expect(p.funds[0]?.weightPct).toBeCloseTo(66.38);
  expect(p.after.coveredEtfValueTwd).toBeCloseTo(6638);
  const market=p.marketEstimates[0]!;
  expect(market.valueTwd).toBe(10000);
  expect(market.rows.reduce((sum,r)=>sum+r.valueTwd,0)).toBeCloseTo(10000);
  expect(market.rows.find(r=>r.market==="JP")?.valueTwd).toBeCloseTo(1364);
  expect(market.rows.find(r=>r.market==="KR")?.valueTwd).toBeCloseTo(464);
  expect(market.rows.find(r=>r.market==="HK")?.valueTwd).toBeCloseTo(174);
  expect(market.rows.find(r=>r.market==="unknown")?.valueTwd).toBeCloseTo(279);
  expect(market.rows.find(r=>r.market==="not_disclosed")?.valueTwd).toBeCloseTo(1081);
  expect(p.after.unresolvedEtfValueTwd).toBeCloseTo(3362);
  expect(p.after.portfolioValueTwd).toBe(13200);
  const nvda=p.after.exposures.find(row=>row.market==="US"&&row.symbol==="NVDA");
  expect(nvda?.directValueTwd).toBe(3200);
  expect(nvda?.implicitValueTwd).toBeCloseTo(155);
  expect(nvda?.totalValueTwd).toBeCloseTo(3355);
  expect(JSON.stringify(state)).toBe(original);
 });
 it("drops expired supplemental assets at the date boundary, keeps the real direct holding",()=>{
  expect(estimate("2026-12-09").funds[0]?.weightPct).toBeCloseTo(66.38);
  const p=estimate("2026-12-10");
  expect(p.supplemental).toHaveLength(0);
  expect(p.marketEstimates).toHaveLength(0);
  expect(p.after.unresolvedEtfValueTwd).toBe(10000);
  expect(p.after.exposures.find(r=>r.symbol==="NVDA")?.totalValueTwd).toBe(3200);
  expect(p.skipped[0]?.reason).toContain("超過七天");
 });
 it("never silently uses a newer source status to bless an older snapshot or carries review forward",()=>{
  expect(estimate("2026-12-05",snapshot,{...source,asOf:"2026-12-03"}).supplemental).toHaveLength(0);
  const p=estimate("2026-12-05",{...snapshot,asOf:"2026-12-03"},{...source,asOf:"2026-12-03"});
  expect(p.funds[0]?.weightPct).toBeCloseTo(53.69);
  expect(p.funds[0]?.reviewedUsWeightPct).toBe(0);
 });
 it("exports the same risk inputs, dated issuer provenance and estimated-not-historical boundary",()=>{
  const p=estimate(),effective={...state,etfCompositions:p.supplemental};
  const risk=calculatePortfolioRisk(state.holdings,p.supplemental,state.usdTwd);
  const report=buildPortfolioReport(effective,"2026-12-05");
  expect(report.risk.riskCoveragePct).toBeCloseTo(risk.riskCoveragePct);
  expect(report.risk.compositionSources?.[0]).toMatchObject({symbol:"00412A",asOf:"2026-12-02",sourceUrl:snapshot.url});
  for(const out of [portfolioReportToCsv(report),portfolioReportToMarkdown(report)]){
   expect(out).toContain("00412A");expect(out).toContain("2026-12-02");expect(out).toContain("SEC");expect(out).toContain(snapshot.url);expect(out).toContain("非歷史淨值");
  }
 });
});
