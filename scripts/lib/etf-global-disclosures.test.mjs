import {describe,it,expect} from "vitest";import {SOURCES,validatedDisclosure,fromFuhhwa,fromAllianz,fromPresident,mergeDisclosures,presidentFundList,reconcileDomesticCompositionSources} from "./etf-global-disclosures.mjs";
const date="2026-11-27",today="2026-11-30",rows=["2330 TT","6857 JP","005930 KS","NVDA US","ASML NA"].map((code,i)=>({code,name:"Stock "+i,shares:"1,000",weight:"15%"}));
describe("international official disclosures",()=>{
 it("preserves raw exchange suffixes and refuses future dates and duplicate identities",()=>{const d=validatedDisclosure(SOURCES[1],date,rows,today);expect(d.holdings.map(r=>r.code)).toContain("6857 JP");expect(d.stockWeightPct).toBe(75);expect(()=>validatedDisclosure(SOURCES[1],"2026-12-01",rows,today)).toThrow();expect(()=>validatedDisclosure(SOURCES[1],date,[...rows,rows[0]],today)).toThrow();});
 it("parses assets and PCF without conflating data kinds",()=>{expect(fromFuhhwa(SOURCES[0],{result:[{dDate:date,detail:rows.map(r=>({ftype:"股票",stockid:r.code,stockname:r.name,qshare:r.shares,prate_addaccint:r.weight}))}]},today).holdings).toHaveLength(5);expect(fromAllianz(SOURCES[1],{Entries:{CNavDt:date,DynamicTableData:[{TableTitle:"股票",Rows:rows.map((r,i)=>[i,r.code,r.name,r.shares,r.weight])}]}},today).holdings).toHaveLength(5);expect(fromPresident(SOURCES[2],{pcf:[{TranDate:date}],asset:[{AssetCode:"ST",Details:rows.map(r=>({DetailCode:r.code,DetailName:r.name,Share:r.shares,NavRate:r.weight}))}]},today).kind).toBe("pcf");});
 it("keeps a dated archive, not synthetic days",()=>{const d=validatedDisclosure(SOURCES[1],date,rows,today);expect(mergeDisclosures([d],[d])).toHaveLength(1);expect(mergeDisclosures([d],[{...d,asOf:today}],1)[0].asOf).toBe(today);});
});

it("parses official HTML fund directory without double decoding nested entities",()=>{const html='<div data-content="[{&quot;sStockNo&quot;:&quot;00411A&quot;,&quot;sFundCode&quot;:&quot;XYZ&quot;,&quot;name&quot;:&quot;A &amp;quot; B &gt; C&quot;}]" id="DataFundList"></div>';expect(presidentFundList(html)[0]).toMatchObject({sStockNo:"00411A",sFundCode:"XYZ",name:"A &quot; B > C"});expect(()=>presidentFundList('<div id="DataFundList" data-content="bad"></div>')).toThrow(/JSON invalid/);});


describe("domestic composition refresh diagnostics",()=>{
 const fubon=SOURCES.find(s=>s.symbol==="0052");
 const original={symbol:fubon.symbol,name:fubon.name,sourceName:fubon.issuer,sourceUrl:fubon.url,fetchedAt:"2026-12-29T00:00:00Z",status:"ok"};
 const cache={generatedAt:"previous",sources:[original],compositions:[{etfMarket:"TW",etfSymbol:"0052",asOf:"2026-12-29",constituents:[{symbol:"2330",weightPct:70}]}],history:[]};
 it("preserves the cached holdings and marks the matching source stale when the current fetch fails",()=>{
  const result=reconcileDomesticCompositionSources(cache,[{...fubon,status:"stale",error:"timeout"}],new Set());
  expect(result.sources[0]).toEqual({...original,status:"stale",error:"timeout"});
  expect(result.compositions).toBe(cache.compositions);expect(result.history).toBe(cache.history);expect(cache.sources[0].status).toBe("ok");
 });
 it("does not call an unintegrated official disclosure a successful composition refresh",()=>{
  const result=reconcileDomesticCompositionSources(cache,[{...fubon,status:"ok",asOf:"2026-12-30"}],new Set());
  expect(result.sources[0]).toMatchObject({status:"stale",fetchedAt:original.fetchedAt});expect(result.sources[0].error).toBeTruthy();
 });
 it("does not relabel a different source, an unrequested source, or a successfully integrated source",()=>{
  const run={...fubon,status:"stale",error:"timeout"};
  expect(reconcileDomesticCompositionSources(cache,[run],new Set([fubon.symbol]))).toBe(cache);
  expect(reconcileDomesticCompositionSources(cache,[],new Set())).toBe(cache);
  expect(reconcileDomesticCompositionSources(cache,[{...run,url:"https://example.org/other"}],new Set())).toBe(cache);
 });
});

import {publicIssuerSession} from "./etf-global-disclosures.mjs";
describe("public issuer transient response retries",()=>{
 const origin="https://issuer.example",url=origin+"/assets";
 const create=(statuses,options={})=>{
  let count=0;
  const request=publicIssuerSession(origin,{fetchFn:async()=>new Response("",{status:statuses[count++],headers:options.headers}),sleep:async()=>{}});
  return {request,count:()=>count};
 };
 it("retries one transient GET 503 and returns the real successful response",async()=>{
  const x=create([503,200]);expect((await x.request(url)).status).toBe(200);expect(x.count()).toBe(2);
 });
 it("never repeats a rejected authentication or rate-limited request",async()=>{
  for(const code of [401,403,429]){const x=create([code,200]);await expect(x.request(url)).rejects.toThrow("HTTP "+code);expect(x.count()).toBe(1);}
 });
 it("honors explicit retry-after and does not retry HTTP POST or endlessly repeat 503",async()=>{
  const x=create([503,200],{headers:{"Retry-After":"120"}});await expect(x.request(url)).rejects.toThrow("HTTP 503");expect(x.count()).toBe(1);
  const post=create([503,200]);await expect(post.request(url,{json:{}})).rejects.toThrow("HTTP 503");expect(post.count()).toBe(1);
  const failed=create([503,503,200]);await expect(failed.request(url)).rejects.toThrow("HTTP 503");expect(failed.count()).toBe(2);
 });
});
