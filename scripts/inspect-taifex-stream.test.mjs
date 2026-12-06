import {test,expect} from "vitest";
import {inspectTaifexStream} from "./inspect-taifex-stream.mjs";
const header="交易日期,商品代號,到期月份(週別),成交時間,成交價格";
const row=(time,price,contract="202612",date="20261204",product="TX")=>[date,product,contract,time,price].join(",");
async function* chunks(text){const data=Buffer.from(text);for(let i=0;i<data.length;i+=7)yield data.subarray(i,i+7);}
const inspect=(rows,options={})=>inspectTaifexStream(chunks([header,...rows].join("\r\n")),{asOfDate:"2026-12-06",...options});
test("full UTF-8 stream, chunk boundaries and exact coverage per date/contract",async()=>{
 const r=await inspect([row("084500","42000"),row("084505","42001"),row("084505","42002"),row("084600","42003"),row("150000","43000"),row("084501","40000","202701"),row("084501","1","202612","20261203"),row("084501","2","202612","20261204","MTX")]);
 expect(r.status).toBe("observations-inspected");expect(r.complete).toBe(true);expect(r.rows).toBe(8);expect(r.regularTx).toBe(6);expect(r.groups.length).toBe(3);
 expect(r.groups.find(g=>g.date==="2026-12-04"&&g.contract==="202612")).toMatchObject({trades:4,distinctSeconds:3,ambiguousSeconds:1,observedSeconds:2,first:"08:45:00",last:"08:46:00",maxGapSeconds:60,observedMinutes:2});
 expect(JSON.stringify(r)).not.toContain("42000");
});
test("future date, invalid time, malformed row block coverage",async()=>{const r=await inspect([row("084500","1"),row("084560","2"),row("084500","2","202612","20261207"),"broken,row"]);expect(r.status).toBe("coverage-unverified");expect(r.invalidTx).toBe(2);expect(r.malformed).toBe(1);});
test("unrecognized header, empty input and bounds fail closed",async()=>{await expect(inspectTaifexStream(chunks("date,price\n1,2"),{asOfDate:"2026-12-06"})).rejects.toThrow("headers");await expect(inspect([])).rejects.toThrow("no data");await expect(inspect([row("084500","1")],{maxBytes:10})).rejects.toThrow("byte limit");await expect(inspect([row("084500","1"),row("084501","2")],{maxRows:1})).rejects.toThrow("row limit");});
test("rejects invalid UTF-8 and partial stream transport failure",async()=>{async function* bad(){yield Buffer.from([255]);}await expect(inspectTaifexStream(bad(),{asOfDate:"2026-12-06"})).rejects.toThrow();async function* broken(){yield Buffer.from(header+"\n"+row("084500","1")+"\n");throw Error("connection reset");}await expect(inspectTaifexStream(broken(),{asOfDate:"2026-12-06"})).rejects.toThrow("connection reset");});

test("builds candidate only for explicit latest official date and contract with sufficient coverage",async()=>{
 const rows=Array.from({length:301},(_,i)=>{const minute=525+i;return row(String(Math.floor(minute/60)).padStart(2,"0")+String(minute%60).padStart(2,"0")+"00",String(40000+i));});
 let cache=null;
 const r=await inspect(rows,{reference:{date:"2026-12-04",contract:"202612",close:49999},onCandidate:x=>{cache=x;}});
 expect(r.candidate).toMatchObject({date:"2026-12-04",contract:"202612",points:301,lastObservationEqualsOfficialClose:false});
 expect(cache.series.points.at(-1)).toEqual({time:"13:45:00",value:40300});
 expect(cache.officialClose).toBe(49999);
 expect(JSON.stringify(r)).not.toContain('"value"');
 for(const reference of [{date:"2026-12-04",contract:"202701",close:49999},{date:"2026-12-03",contract:"202612",close:49999},{date:"2026-12-04",contract:"202612",close:0}]){
  expect((await inspect(rows,{reference})).candidate).toBeNull();
 }
 expect((await inspect(rows.slice(0,200),{reference:{date:"2026-12-04",contract:"202612",close:49999}})).candidate).toBeNull();
 expect((await inspect([...rows,"broken,row"],{reference:{date:"2026-12-04",contract:"202612",close:49999}})).candidate).toBeNull();
});
