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
 it("accepts discovered reports with exact fund class and official archive path",()=>{
  const next={...raw,version:2,registrantCik:source.cik,classId:source.classId,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1832433/000003640526000658/primary_doc.xml",research:{...raw.research,asOf:"2026-10-31"}};
  expect(parseNportArchive(next,"US:VOO",now).research.asOf).toBe("2026-10-31");
  for(const x of [{...next,classId:"C000000001"},{...next,registrantCik:"123"},{...next,sourceUrl:"https://www.sec.gov.evil.example/Archives/edgar/data/1832433/000003640526000658/primary_doc.xml"},{...next,research:{...next.research,asOf:"2026-02-30"}}])expect(()=>parseNportArchive(x,"US:VOO",now)).toThrow();
 });
 it("rejects incorrect value, counts and totals",()=>{
  for(const research of [{...raw.research,totalPositions:6},{...raw.research,stockWeightPct:11},{...raw.research,rows:[{...row,valueUsd:200}]}])expect(()=>parseNportArchive({...raw,research},"US:VOO",now)).toThrow();
 });
});
