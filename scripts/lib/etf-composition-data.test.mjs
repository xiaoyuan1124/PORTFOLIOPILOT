import { describe, expect, it } from "vitest";
import { chooseStockTable, decodeHtmlEntities, normalizeDate, parseIssuerComposition, parseNomuraFundAssetsPayload, validateOfficialEtfAsOf } from "./etf-composition-data.mjs";

const fixture = `
<html><body>
  <table><tr><th>日期</th><th>淨值</th></tr><tr><td>2026/09/30</td><td>16.2</td></tr></table>
  <div>持股比重 (2026/09/30)</div>
  <table>
    <tr><th>股票代號</th><th>股票名稱</th><th>股數</th><th>權重(%)</th></tr>
    <tr><td>2330</td><td>台積電</td><td>1000</td><td>40.5</td></tr>
    <tr><td>2454</td><td>聯發科</td><td>500</td><td>6.5%</td></tr>
    <tr><td>2308</td><td>台達電</td><td>400</td><td>3.5</td></tr>
    <tr><td>2887</td><td>台新新光金</td><td>300</td><td>2.9</td></tr>
    <tr><td>3711</td><td>日月光投控</td><td>200</td><td>1.8</td></tr>
    <tr><td>202610TX</td><td>臺股期貨</td><td>10</td><td>1.5</td></tr>
  </table>
</body></html>`;

describe("ETF issuer composition parser", () => {
  it("chooses a stock table instead of unrelated tables", () => {
    const table = chooseStockTable(fixture);
    expect(table?.stockRows).toHaveLength(5);
    expect(table?.totalWeight).toBeCloseTo(55.2, 8);
  });

  it("decodes official issuer hexadecimal names, decimal references and simple HTML entities", () => {
    expect(decodeHtmlEntities("&#x806F;&#x767C;&#x79D1;")).toBe("聯發科");
    expect(decodeHtmlEntities("&#x53F0;&#x7A4D;&#x96FB;")).toBe("台積電");
    expect(decodeHtmlEntities("&#21488;&#31309;&#38651;")).toBe("台積電");
    expect(decodeHtmlEntities("&amp;#x806F;&amp;#x767C;&amp;#x79D1;")).toBe("聯發科");
    expect(decodeHtmlEntities("&#x110000; &#xD800;")).toBe("&#x110000; &#xD800;");
  });

  it("decodes encoded Chinese names when parsing the issuer HTML holdings table", () => {
    const encoded = fixture
      .replace("台積電", "&#x53F0;&#x7A4D;&#x96FB;")
      .replace("聯發科", "&#x806F;&#x767C;&#x79D1;");
    const parsed = parseIssuerComposition({
      html: encoded,
      etfSymbol: "009816",
      etfName: "凱基台灣TOP50",
      sourceName: "凱基投信",
      sourceUrl: "https://www.kgifund.com.tw/Fund/Detail?fundID=J023",
      datePatterns: [/持股比重\\s*\\((20\\d{2}[\\/-]\\d{2}[\\/-]\\d{2})\\)/]
    });
    expect(parsed.constituents.find((row) => row.symbol === "2330")?.name).toBe("台積電");
    expect(parsed.constituents.find((row) => row.symbol === "2454")?.name).toBe("聯發科");
  });

  it("normalizes issuer dates", () => {
    expect(normalizeDate("2026/09/30")).toBe("2026-09-30");
    expect(normalizeDate("2026-09-30")).toBe("2026-09-30");
  });

  it("rejects impossible issuer calendar dates even when formatted correctly", () => {
    expect(normalizeDate("2026/02/30")).toBe("");
    expect(normalizeDate("2026-13-01")).toBe("");
    expect(normalizeDate("2026-02-29")).toBe("");
    expect(normalizeDate("2028-02-29")).toBe("2028-02-29");
  });

  it("accepts a valid latest issuer date but refuses future as-of data", () => {
    const current = { etfSymbol: "00944", asOf: "2026-10-08" };
    expect(validateOfficialEtfAsOf(current, "2026-10-09")).toBe(current);
    expect(validateOfficialEtfAsOf({ ...current, asOf: "2026-10-09" }, "2026-10-09").asOf).toBe("2026-10-09");
    expect(() => validateOfficialEtfAsOf({ ...current, asOf: "2026-10-10" }, "2026-10-09")).toThrow(/晚於台灣今天/);
    expect(() => validateOfficialEtfAsOf({ ...current, asOf: "2026-02-30" }, "2026-10-09")).toThrow();
    expect(() => validateOfficialEtfAsOf({ ...current, asOf: "2026/10/08" }, "2026-10-09")).toThrow();
  });

  it("rejects older issuer snapshots but accepts same-day corrections and newer data", () => {
    const previous = { etfSymbol: "00935", asOf: "2026-10-08" };
    const older = { etfSymbol: "00935", asOf: "2026-10-07" };
    const revised = { etfSymbol: "00935", asOf: "2026-10-08" };
    const newer = { etfSymbol: "00935", asOf: "2026-10-09" };
    expect(() => validateOfficialEtfAsOf(older, "2026-10-09", previous)).toThrow(/早於已保存快照/);
    expect(validateOfficialEtfAsOf(revised, "2026-10-09", previous)).toBe(revised);
    expect(validateOfficialEtfAsOf(newer, "2026-10-09", previous)).toBe(newer);
    expect(validateOfficialEtfAsOf(older, "2026-10-09")).toBe(older);
  });

  it("does not let invalid legacy dates or unrelated ETFs block a valid refresh", () => {
    const current = { etfSymbol: "00935", asOf: "2026-10-07" };
    expect(validateOfficialEtfAsOf(current, "2026-10-09", {
      etfSymbol: "00935", asOf: "2026-02-30"
    })).toBe(current);
    expect(validateOfficialEtfAsOf(current, "2026-10-09", {
      etfSymbol: "00944", asOf: "2026-10-08"
    })).toBe(current);
  });

  it("builds a traceable official issuer composition", () => {
    const result = parseIssuerComposition({
      html: fixture,
      etfSymbol: "009816",
      etfName: "凱基台灣TOP50",
      sourceName: "凱基投信",
      sourceUrl: "https://www.kgifund.com.tw/Fund/Detail?fundID=J023",
      datePatterns: [/持股比重\s*\((20\d{2}[\/-]\d{2}[\/-]\d{2})\)/]
    });
    expect(result.asOf).toBe("2026-09-30");
    expect(result.sourceType).toBe("official_issuer");
    expect(result.constituents[0]).toMatchObject({ symbol: "2330", weightPct: 40.5 });
  });

  it("parses Nomura official Fund/GetFundAssets stock rows", () => {
    const result = parseNomuraFundAssetsPayload({
      payload: {
        StatusCode: 0,
        Entries: {
          Data: {
            FundAsset: { NavDate: "2026/09/30" },
            Table: [{
              TableTitle: "股票",
              NavDate: "2026/09/30",
              Rows: [
                ["2330", "台灣積體電路製造", "5034000", "23.57"],
                ["2454", "聯發科技", "1888000", "17.54"],
                ["2308", "台達電子工業", "2635000", "9.4"],
                ["3711", "日月光投資控股", "4121000", "5.47"],
                ["2303", "聯華電子", "14649000", "4.27"]
              ]
            }, {
              TableTitle: "期貨",
              NavDate: "2026/09/30",
              Rows: [["TX", "臺股期貨", "10", "1.93"]]
            }]
          }
        }
      },
      etfSymbol: "00935",
      etfName: "野村臺灣新科技50",
      sourceName: "野村投信官方持股比重",
      sourceUrl: "https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo=00935&tab=Shareholding"
    });

    expect(result.asOf).toBe("2026-09-30");
    expect(result.constituents).toHaveLength(5);
    expect(result.constituents[0]).toMatchObject({
      symbol: "2330",
      name: "台灣積體電路製造",
      weightPct: 23.57
    });
    expect(result.constituents.some((item) => item.symbol === "TX")).toBe(false);
  });

  it("rejects malformed Nomura holdings instead of silently producing partial data", () => {
    expect(() => parseNomuraFundAssetsPayload({
      payload: {
        StatusCode: 0,
        Entries: { Data: { Table: [{ TableTitle: "股票", NavDate: "2026/09/30", Rows: [["2330", "台積電", "1", "23.57"]] }] } }
      },
      etfSymbol: "00935",
      etfName: "野村臺灣新科技50",
      sourceName: "野村投信官方持股比重",
      sourceUrl: "https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo=00935&tab=Shareholding"
    })).toThrow(/不完整或權重異常/);
  });
});

import {parseStrictDomesticIssuer} from "./etf-composition-data.mjs";
describe("strict domestic ETF source",()=>{
 const rows=Array.from({length:5},(_,i)=>"<tr><td>"+(2330+i)+"</td><td>股票"+i+"</td><td>1000</td><td>15</td></tr>").join("");
 const table="<table><tr><th>證券代碼</th><th>證券名稱</th><th>股數</th><th>佔基金淨資產之權重(%)</th></tr>"+rows+"</table>";
 const input={html:"<h1>00410A 2026/11/30</h1><p>資料日期：2026/11/27</p>"+table,etfSymbol:"00410A",etfName:"fixture",sourceName:"issuer",sourceUrl:"https://example.com",datePatterns:[/資料日期\s*[:：]\s*(20\d{2}[\/-]\d{2}[\/-]\d{2})/]};
 it("requires adapter-specific holdings count and disclosed NAV weight",()=>{expect(()=>parseStrictDomesticIssuer({...input,minStocks:6})).toThrow();expect(()=>parseStrictDomesticIssuer({...input,minWeight:80})).toThrow();expect(parseStrictDomesticIssuer({...input,minStocks:5,minWeight:75}).constituents).toHaveLength(5);});
 it("uses holdings date, not next PCF date",()=>{expect(parseStrictDomesticIssuer(input).asOf).toBe("2026-11-27");expect(parseStrictDomesticIssuer(input).constituents).toHaveLength(5);});
 it("rejects incorrect identity, missing date and duplicate stock rows",()=>{expect(()=>parseStrictDomesticIssuer({...input,etfSymbol:"00411A"})).toThrow();expect(()=>parseStrictDomesticIssuer({...input,html:"00410A"+table})).toThrow();expect(()=>parseStrictDomesticIssuer({...input,html:input.html.replace("2331","2330")})).toThrow();});
});

import {parseOfficialListedStockMaster,verifiedDomesticStockIdentity} from "./etf-composition-data.mjs";
describe("official listed stock identity without a closing quote",()=>{
 const listed=[{"出表日期":"1151231","公司代號":"2330","公司簡稱":"台積電","上市日期":"19940905"}];
 const otc=[{Date:"1160101",SecuritiesCompanyCode:"4420",CompanyAbbreviation:"光明",DateOfListing:"20020418"}];
 const today="2027-01-02",row={symbol:"4420",name:"光明"},asOf="2026-12-31";
 const build=(a=listed,b=otc)=>parseOfficialListedStockMaster(a,b,today,1);
 it("accepts fresh, unique, exact official identity without adding a quote or a price",()=>{
  const master=build(),counts=new Map();
  expect(verifiedDomesticStockIdentity(row,counts,master,asOf)).toBe(true);
  expect(counts.size).toBe(0);
  expect(verifiedDomesticStockIdentity(row,counts,null,asOf)).toBe(false);
 });
 it("fails closed on ambiguous identity, wrong name, future listing or duplicate quote",()=>{
  expect(verifiedDomesticStockIdentity(row,new Map([["4420",2]]),build(),asOf)).toBe(false);
  expect(verifiedDomesticStockIdentity({...row,name:"other"},new Map(),build(),asOf)).toBe(false);
  expect(verifiedDomesticStockIdentity(row,new Map(),build(listed,[...otc,...otc]),asOf)).toBe(false);
  expect(verifiedDomesticStockIdentity(row,new Map(),build(listed,[{...otc[0],DateOfListing:"20270101"}]),asOf)).toBe(false);
 });
 it("rejects stale, future, ambiguous-date and incomplete official master",()=>{
  expect(()=>build(listed,[{...otc[0],Date:"1151220"}])).toThrow();
  expect(()=>build(listed,[{...otc[0],Date:"1160103"}])).toThrow();
  expect(()=>build(listed,[...otc,{...otc[0],Date:"1151231"}])).toThrow();
  expect(()=>parseOfficialListedStockMaster(listed,otc,today)).toThrow();
 });
});

import {selectEtfRefreshSources} from "./etf-composition-data.mjs";
describe("independent ETF refresh groups",()=>{
 const sources=[{etfSymbol:"0050"},{etfSymbol:"00930",group:"expansion"},{etfSymbol:"00915",group:"expansion_kgi"},{etfSymbol:"00938",group:"expansion_kgi"}];
 it("isolates larger issuer groups and keeps explicit symbol selection",()=>{
  expect(selectEtfRefreshSources(sources,undefined,"standard")).toEqual([sources[0]]);
  expect(selectEtfRefreshSources(sources,undefined,"expansion")).toEqual([sources[1]]);
  expect(selectEtfRefreshSources(sources,undefined,"expansion_kgi")).toEqual(sources.slice(2));
  expect(selectEtfRefreshSources(sources,["00938"],undefined)).toEqual([sources[3]]);
  expect(selectEtfRefreshSources(sources,undefined,undefined)).toEqual(sources);
  expect(()=>selectEtfRefreshSources(sources,undefined,"not-a-group")).toThrow();
  expect(()=>selectEtfRefreshSources(sources,["unknown"],undefined)).toThrow();
 });
});
