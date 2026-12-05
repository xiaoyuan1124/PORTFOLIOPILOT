import {describe,expect,it} from "vitest";
import {parseNportArchive} from "./overseas-etf-archive";
import {overseasEtfSources} from "./overseas-etf-nport";
const source=overseasEtfSources.find(s=>s.key==="US:VOO")!.filing!;
const row={name:"Fixture",title:"Common",isin:"",cusip:"",ticker:"TEST",country:"US",weightPct:10,valueUsd:100,shares:2};
const raw={version:1,fundKey:"US:VOO",sourceUrl:source.xmlUrl,fetchedAt:"2026-12-05T00:00:00Z",sha256:"a".repeat(64),research:{asOf:source.asOf,series:source.series,netAssets:1000,rows:[row],excluded:4,totalPositions:5,stockWeightPct:10}};
const now=Date.parse("2026-12-05T01:00:00Z");
describe("pinned historical fund archive",()=>{
 it("preserves historical weights and original identifiers",()=>{
  expect(parseNportArchive(raw,"US:VOO",now).research).toEqual(raw.research);
 });
 it("rejects wrong fund, source, date and future retrieval time",()=>{
  for(const x of [{...raw,fundKey:"US:QQQM"},{...raw,sourceUrl:"https://example.com"},{...raw,research:{...raw.research,asOf:"2026-10-31"}},{...raw,fetchedAt:"2026-12-06T00:00:00Z"}])expect(()=>parseNportArchive(x,"US:VOO",now)).toThrow();
 });
 it("rejects incorrect value, counts and totals",()=>{
  for(const research of [{...raw.research,totalPositions:6},{...raw.research,stockWeightPct:11},{...raw.research,rows:[{...row,valueUsd:200}]}])expect(()=>parseNportArchive({...raw,research},"US:VOO",now)).toThrow();
 });
});
