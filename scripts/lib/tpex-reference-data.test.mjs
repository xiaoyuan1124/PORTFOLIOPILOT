import { describe,it,expect } from "vitest";
import { parseTpexReferenceCsv } from "./tpex-reference-data.mjs";
const header="除權息日期,代號,名稱,除權息前收盤價,除權息參考價";
describe("TPEx open-data reference adapter",()=>{
  it("preserves leading zero symbol, normalizes ROC date and quoted thousands",()=>{
    const p=parseTpexReferenceCsv(header+'\n115/12/03,00679B,fixture,"1,200.50",1190');
    expect(p.events[0]).toMatchObject({symbol:"00679B",effectiveDate:"2026-12-03",previousClose:1200.5,referencePrice:1190,market:"TPEx"});
    expect(p.verifiedComplete).toBe(false);
  });
  it("does not turn empty daily snapshots into verified historical coverage",()=>{
    expect(parseTpexReferenceCsv(header)).toMatchObject({events:[],verifiedComplete:false});
  });
  it("rejects wrong headers, malformed dates and missing or invalid prices",()=>{
    for(const s of ["<html>error</html>",header+"\n115/02/30,1234,a,20,19",header+"\n115/12/03,1234,a,20,--",header+"\n115/12/03,1234,a,20",header+"\n115/12/03,1234,a,20,0"]){
      expect(()=>parseTpexReferenceCsv(s)).toThrow();
    }
  });
  it("deduplicates identical events but rejects conflicting official rows",()=>{
    const row="115/12/03,1234,a,20,19";
    expect(parseTpexReferenceCsv(header+"\n"+row+"\n"+row).events).toHaveLength(1);
    expect(()=>parseTpexReferenceCsv(header+"\n"+row+"\n115/12/03,1234,a,20,18")).toThrow(/Conflicting/);
  });
});
