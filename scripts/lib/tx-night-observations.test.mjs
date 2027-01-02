import {describe,it,expect} from "vitest";
import {sampleTxNight} from "./tx-night-observations.mjs";
const report={startDate:"2026-12-31",endDate:"2027-01-01",contract:"202701",low:38065,high:39041,close:38366};
const header="交易日期,商品代號,到期月份(週別),成交時間,成交價格\n";
const rows=Array.from({length:841},(_,i)=>{const raw=54000+i*60,t=raw%86400,day=raw<86400?"20261231":"20270101";return [day,"TX","202701",[Math.floor(t/3600),Math.floor(t%3600/60),t%60].map(x=>String(x).padStart(2,"0")).join(""),i===0?38065:i===1?39041:38366].join(",");});
describe("TX night sampling",()=>{
 it("joins explicit physical dates in monotonic night order",async()=>{const r=await sampleTxNight([Buffer.from(header+rows.join("\n"))],report);expect(r.points).toHaveLength(841);expect(r.points[540]).toEqual({second:32400,value:38366});expect(r.points.at(-1)).toEqual({second:50400,value:38366});});
 it("rejects incomplete series and inconsistent extremes",async()=>{await expect(sampleTxNight([Buffer.from(header+rows.slice(0,2).join("\n"))],report)).rejects.toThrow();await expect(sampleTxNight([Buffer.from(header+rows.join("\n"))],{...report,high:40000})).rejects.toThrow();});
});
