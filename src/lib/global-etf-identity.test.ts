import {describe,expect,it} from "vitest";
import {analyzeGlobalDisclosure,compareVerifiedDisclosure,resolveDisclosureIdentity,taiwanIdentityIndex,type ResearchDisclosure} from "./global-etf-identity";
const index=taiwanIdentityIndex([{code:"2330",market:"TWSE"},{code:"3443",market:"TWSE"},{code:"5274",market:"TPEx"}]);
const row=(code:string,weightPct:number)=>({code,name:code,shares:100,weightPct});
const snapshot=(symbol:string,holdings:ResearchDisclosure["holdings"],extra:Partial<ResearchDisclosure>={}):ResearchDisclosure=>({symbol,name:symbol,issuer:"fixture",asOf:"2026-12-02",kind:"assets",holdings,stockWeightPct:holdings.reduce((n,r)=>n+r.weightPct,0),...extra});
describe("research-only ETF market identities",()=>{
 it("preserves foreign leading zeros and never uses foreign suffix as verified Taiwan identity",()=>{
  expect(resolveDisclosureIdentity("2330",index)).toMatchObject({market:"TW",key:"TWSE:2330"});
  expect(resolveDisclosureIdentity("2330 JP",index)).toMatchObject({market:"JP",key:null});
  expect(resolveDisclosureIdentity("000660 KS",index)).toMatchObject({market:"KR",symbol:"000660",key:null});
  expect(resolveDisclosureIdentity("002463 C2",index)).toMatchObject({market:"unknown",key:null});
  expect(resolveDisclosureIdentity("NVDA US",index)).toMatchObject({market:"US",basis:"issuer_tag"});
  expect(resolveDisclosureIdentity("1347 HK",index)).toMatchObject({market:"HK"});
 });
 it("refuses absent or ambiguous Taiwan matches",()=>{
  expect(resolveDisclosureIdentity("8888",index).key).toBeNull();
  const ambiguous=taiwanIdentityIndex([{code:"2330",market:"TWSE"},{code:"2330",market:"TPEx"}]);
  expect(resolveDisclosureIdentity("2330 TT",ambiguous).key).toBeNull();
 });
 it("preserves original disclosed weights and leaves unknown remainder unallocated",()=>{
  const a=analyzeGlobalDisclosure(snapshot("00412A",[row("2330",9.33),row("6857 JP",4.39),row("002463 C2",2.79)]),index)!;
  expect(a.disclosedWeightPct).toBeCloseTo(16.51);
  expect(a.verifiedWeightPct).toBeCloseTo(9.33);
  expect(a.unreportedWeightPct).toBeCloseTo(83.49);
  expect(a.marketWeights.find(x=>x.market==="unknown")?.weightPct).toBeCloseTo(2.79);
 });
 it("rejects PCF, index weights, duplicated normalized Taiwan identities, invalid totals and mismatched coverage",()=>{
  const h=[row("2330",10)];
  for(const s of [snapshot("A",h,{kind:"pcf"}),snapshot("A",h,{weightBasis:"issuer_table"}),snapshot("A",[row("2330",10),row("2330 TW",10)]),snapshot("A",[row("2330",101)]),snapshot("A",h,{stockWeightPct:11})])expect(analyzeGlobalDisclosure(s,index)).toBeNull();
 });
 it("compares only same-date verified identities, not same-code foreign securities or PCF",()=>{
  const a=snapshot("A",[row("2330",9.33),row("3443",3.82),row("2330 JP",4)]);
  const b=snapshot("B",[row("2330",10.156),row("3443",1.439),row("2330 JP",8)]);
  const x=compareVerifiedDisclosure(a,b,index)!;
  expect(x.shared.map(v=>v.symbol)).toEqual(["2330","3443"]);
  expect(x.overlapWeightPct).toBeCloseTo(10.769);
  expect(compareVerifiedDisclosure(a,{...b,asOf:"2026-12-03"},index)).toBeNull();
  expect(compareVerifiedDisclosure(a,{...b,kind:"pcf"},index)).toBeNull();
  expect(compareVerifiedDisclosure(a,a,index)).toBeNull();
  expect(compareVerifiedDisclosure(a,snapshot("C",[row("NVDA US",8)]),index)).toBeNull();
 });
});
