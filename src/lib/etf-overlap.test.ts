import {describe,it,expect} from "vitest";
import type {EtfComposition,Holding} from "./types";
import {heldEtfOverlap,compareEtfOverlap} from "./etf-overlap";
const h:Holding={id:"a",market:"TW",currency:"TWD",type:"etf",symbol:"0050",name:"A",sector:"ETF",price:100,quantity:1,averageCost:90};
const a:EtfComposition={id:"a",etfMarket:"TW",etfSymbol:"0050",etfName:"A",asOf:"2026-12-01",sourceName:"fixture",sourceUrl:"https://example.com",sourceType:"official_issuer",constituents:[{market:"TW",symbol:"2330",name:"台積電",weightPct:60,sector:"半導體"},{market:"TW",symbol:"2317",name:"鴻海",weightPct:40,sector:"電子"}]};
const b:EtfComposition={...a,id:"b",etfSymbol:"0051",etfName:"B",constituents:[{...a.constituents[0]!,weightPct:30},{market:"US",symbol:"2317",name:"different market",weightPct:20,sector:"電子"}]};
const date="2026-12-03",compare=(cs:EtfComposition[])=>compareEtfOverlap({key:"TW:0050"},{key:"TW:0051"},cs,date);
describe("ETF pair overlap",()=>{
 it("computes a lower bound using min weights and market identity without renormalizing partial data",()=>{
  const r=compare([a,b]);expect(r).toMatchObject({lower:30,coverageA:100,coverageB:50,complete:false});
  expect(r?.common.map(x=>x.key)).toEqual(["TW:2330"]);
 });
 it("deduplicates holdings across accounts and returns null when disclosure is absent",()=>{
  expect(heldEtfOverlap([h,{...h,id:"other",account:"B"},{...h,id:"b",symbol:"0051"}],[a,b],date)).toHaveLength(2);
  expect(compare([a])).toBeNull();
 });
 it("uses latest nonfuture composition, combines duplicate component weights, rejects overallocated data",()=>{
  const newer={...b,asOf:date,constituents:[{...a.constituents[0]!,weightPct:25},{...a.constituents[0]!,weightPct:35},{...a.constituents[1]!,weightPct:40}]};
  expect(compare([a,newer,b,{...b,asOf:"2026-12-04"}])).toMatchObject({lower:100,complete:true});
  expect(compare([a,{...b,constituents:[{...a.constituents[0]!,weightPct:100},{...a.constituents[1]!,weightPct:20}]}])).toBeNull();
 });
});
