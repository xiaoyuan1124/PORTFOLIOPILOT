import {describe,it,expect} from "vitest";
import {fromEsun,fromYuanta,SOURCES} from "./etf-global-disclosures.mjs";
const today="2026-12-04",date="2026-12-03";
const esun=SOURCES.find(s=>s.symbol==="00413A"),yuanta=SOURCES.find(s=>s.symbol==="0050");
const rows=Array.from({length:5},(_,i)=>[String(2300+i),"測試股票"+i,"1,000",String(15+i)]);
const e={StatusCode:0,Entries:{CFundShortName:esun.name,CNavDt:date,CPcfdate:today,DynamicTableData:[{TableTitle:"股票",Columns:["股票代號","股票名稱","股數","權重(%)"].map(Name=>({Name})),Rows:rows}]}};
const text=yuanta.symbol+"基金簡稱：元大台灣卓越50基金 基金權重-股票 交易日期: 2026/12/03 商品代碼 商品名稱 商品數量 商品權重 "+rows.map(r=>"商品代碼 "+r[0]+" 商品名稱 "+r[1]+" 商品數量 "+r[2]+" 商品權重 "+r[3]).join(" ")+" 基金權重-期貨 商品代碼 TX 商品名稱 期貨 商品數量 100 商品權重 1 投資區域";
describe("second ETF source round",()=>{
 it("uses the E.SUN NAV date and exact identity, not the next-day PCF date",()=>{
  expect(fromEsun(esun,e,today)).toMatchObject({asOf:date,stockWeightPct:85,holdings:expect.arrayContaining([expect.objectContaining({shares:1000})])});
  expect(()=>fromEsun(esun,{...e,Entries:{...e.Entries,CFundShortName:"wrong fund"}},today)).toThrow(/identity/);
  expect(()=>fromEsun(esun,{...e,Entries:{...e.Entries,CNavDt:"2026-12-05"}},today)).toThrow(/future/);
 });
 it("maps E.SUN by column names, rejects missing, repeated columns and duplicates",()=>{
  const t=e.Entries.DynamicTableData[0];const make=(table)=>({...e,Entries:{...e.Entries,DynamicTableData:[table]}});
  expect(fromEsun(esun,make({...t,Columns:[t.Columns[1],t.Columns[0],t.Columns[3],t.Columns[2]],Rows:rows.map(r=>[r[1],r[0],r[3],r[2]])}),today).holdings[0].weightPct).toBe(19);
  expect(()=>fromEsun(esun,make({...t,Columns:t.Columns.slice(0,3)}),today)).toThrow(/column/);
  expect(()=>fromEsun(esun,make({...t,Rows:[...rows,rows[0]]}),today)).toThrow(/duplicate/);
 });
 it("keeps Yuanta top rows explicitly partial, uses only the stock block and date",()=>{
  const r=fromYuanta(yuanta,text,today);
  expect(r).toMatchObject({asOf:date,coverageScope:"partial_or_unverified",stockWeightPct:85});
  expect(r.holdings).toHaveLength(5);
  expect(fromYuanta(yuanta,text.replace("基金簡稱","Fund Simple Name").replace("交易日期","Trade Date"),today).holdings).toHaveLength(5);expect(r.holdings.some(h=>h.code==="TX")).toBe(false);
  expect(()=>fromYuanta(yuanta,text.replace("0050基金簡稱","0056基金簡稱"),today)).toThrow(/identity/);
  expect(()=>fromYuanta(yuanta,text.replace("2026/12/03","2026/12/05"),today)).toThrow(/future/);
 });
 it("registry uses unique symbols and no speculative bond/leveraged entries",()=>{
  expect(new Set(SOURCES.map(s=>s.symbol)).size).toBe(SOURCES.length);
  expect(SOURCES.every(s=>!/[BLRD]$/.test(s.symbol))).toBe(true);
 });
});
