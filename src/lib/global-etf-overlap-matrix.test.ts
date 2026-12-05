import {describe,expect,it} from "vitest";
import {taiwanIdentityIndex,type ResearchDisclosure} from "./global-etf-identity";
import {buildEtfOverlapMatrix,sameDateMatrixCandidates,MAX_MATRIX_FUNDS} from "./global-etf-overlap-matrix";
const index=taiwanIdentityIndex([{code:"2330",market:"TWSE"},{code:"2317",market:"TWSE"},{code:"5274",market:"TPEx"}]);
const fund=(symbol:string,weights:Record<string,number>,asOf="2026-12-02"):ResearchDisclosure=>({symbol,name:symbol,issuer:"fixture",asOf,kind:"assets",stockWeightPct:Object.values(weights).reduce((a,b)=>a+b,0),holdings:Object.entries(weights).map(([code,weightPct])=>({code,name:code,weightPct,shares:100}))});
const a=fund("A",{"2330":20,"2317":5,"2330 JP":10});
const b=fund("B",{"2330":12,"2317":10,"2330 JP":15});
const c=fund("C",{"5274":15});
describe("same-date verified ETF overlap matrix",()=>{
 it("calculates unique pairs and symmetric cells with null self comparisons",()=>{
  const result=buildEtfOverlapMatrix([a,b,c],index)!;
  expect(result.cells[0]?.[0]).toBeNull();
  expect(result.cells[0]?.[1]?.overlapWeightPct).toBe(17);
  expect(result.cells[1]?.[0]).toEqual(result.cells[0]?.[1]);
  expect(result.cells[0]?.[2]?.overlapWeightPct).toBe(0);
  expect(result.pairs).toHaveLength(3);
  expect(result.pairs[0]).toMatchObject({left:"A",right:"B",overlapWeightPct:17});
  expect(result.pairs[0]?.shared).toHaveLength(2);
  expect(result.funds[0]?.verifiedWeightPct).toBe(25);
 });
 it("does not convert unavailable identities to zero overlap",()=>{
  expect(buildEtfOverlapMatrix([a,fund("D",{"NVDA US":10})],index)).toBeNull();
  expect(buildEtfOverlapMatrix([a,b],new Map())).toBeNull();
 });
 it("rejects mixed dates, PCF, duplicate fund identities and over-limit selections",()=>{
  expect(buildEtfOverlapMatrix([a,{...b,asOf:"2026-12-03"}],index)).toBeNull();
  expect(buildEtfOverlapMatrix([a,{...b,kind:"pcf"}],index)).toBeNull();
  expect(buildEtfOverlapMatrix([a,{...b,symbol:" a "}],index)).toBeNull();
  expect(buildEtfOverlapMatrix(Array.from({length:MAX_MATRIX_FUNDS+1},(_,i)=>fund("F"+i,{"2330":10})),index)).toBeNull();
 });
 it("selects only unique same-date verified asset snapshots, rejecting conflicts across source kinds",()=>{
  const d=fund("D",{"2330":10});
  const e=fund("E",{"2330":10},"2026-12-03");
  expect(sameDateMatrixCandidates([a,b,c,d,{...d,kind:"pcf"},e,fund("F",{"NVDA US":8})],a.asOf,index).map(x=>x.symbol)).toEqual(["A","B","C"]);
 });
});
