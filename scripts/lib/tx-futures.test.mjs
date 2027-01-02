import {describe,it,expect} from "vitest";import {parseTx,csvRows,mergeTx,parseTxDailyHtml} from "./tx-futures.mjs";
describe("TAIFEX TX data",()=>{it("rejects night/weekly/spread rows, chooses monthly near contract",()=>{const r=(m,s="一般",p="10000")=>({Date:"20261127",Contract:"TX","ContractMonth(Week)":m,TradingSession:s,Last:p});expect(parseTx([r("202612"),r("202611W4"),r("202612","盤後"),r("202701"),r("202612/202701")],"2026-11-27")).toEqual([{date:"2026-11-27",contract:"202612",close:10000}]);});it("decodes quoted CSV and preserves real observations",()=>{const rows=csvRows('交易日期,契約,到期月份(週別),交易時段,收盤價\n2026/11/27,TX,202612,一般,"10,000"\n');expect(mergeTx([],parseTx(rows,"2026-11-27"))[0].close).toBe(10000);});});

describe("TAIFEX daily HTML fallback",()=>{const html=(date="2026/11/26",session="一般交易時段行情表")=>'<h1>日期： '+date+'</h1><h2>2026/11/26 08:45~13:45 '+session+'</h2><table><tr><th>契約</th><th>到期<br>月份(週別)</th><th>最後<br>成交價</th><th>結算價</th></tr><tr><td>TX</td><td>202612</td><td>39,492</td><td>39480</td></tr><tr><td>TX</td><td>202701</td><td>39500</td><td>39490</td></tr></table>';it("accepts only matching regular monthly close",()=>{expect(parseTxDailyHtml(html(),"2026-11-26")).toEqual([{date:"2026-11-26",contract:"202612",close:39492}]);expect(()=>parseTxDailyHtml(html("2026/11/27"),"2026-11-26")).toThrow();expect(()=>parseTxDailyHtml(html("2026/11/26","盤後交易時段行情表"),"2026-11-26")).toThrow();});});

import {parseTxNightHtml} from "./tx-futures.mjs";
const nightHtml=(tradingDate="2027/01/04",start="2026/12/31",session="盤後交易時段行情表",row="38780,39041,38065,38366,25859,-")=>`<h1>日期： ${tradingDate}</h1><h2>${start}&nbsp;&nbsp;15:00~次日05:00 ${session}</h2><table><tr><th>契約</th><th>到期<br>月份<br>(週別)</th><th>開盤價</th><th>最高價</th><th>最低價</th><th>最後<br>成交價</th><th>*成交量</th><th>結算價</th></tr><tr><td>TX</td><td>202701</td>${row.split(",").map(x=>"<td>"+x+"</td>").join("")}</tr></table>`;
describe("verified TX night report",()=>{
 const now=new Date("2027-01-01T00:00:00Z");
 it("keeps year-end night start/end separate from future trade-date label",()=>expect(parseTxNightHtml(nightHtml(),now)).toEqual({source:"TAIFEX:DailyMarketReportFut",session:"night",tradingDate:"2027-01-04",startDate:"2026-12-31",endDate:"2027-01-01",contract:"202701",open:38780,high:39041,low:38065,close:38366,volume:25859}));
 it("refuses partially completed session, mislabeled regular data, impossible dates and invalid OHLC",()=>{expect(()=>parseTxNightHtml(nightHtml(),new Date("2026-12-31T20:59:00Z"))).toThrow();expect(()=>parseTxNightHtml(nightHtml("2027/01/04","2026/12/31","一般交易時段行情表"),now)).toThrow();expect(()=>parseTxNightHtml(nightHtml("2026/12/31"),now)).toThrow();expect(()=>parseTxNightHtml(nightHtml("2027/01/04","2026/12/31","盤後交易時段行情表","38780,38000,38065,38366,25859,-"),now)).toThrow();});
});

import {parseTxOpenDailyCsv} from "./tx-futures.mjs";
it("parses the documented open daily CSV source without replacing regular close by night",()=>{
 const header="日期,契約代號,到期月份(週別),最後成交價,交易時段\n";
 expect(parseTxOpenDailyCsv("\uFEFF"+header+"20261231,TX,202701,38870,一般\n20261231,TX,202701,38470,盤後\n","2027-01-02")).toEqual([{date:"2026-12-31",contract:"202701",close:38870}]);
 expect(()=>parseTxOpenDailyCsv("date,close\n20261231,100","2027-01-02")).toThrow();
});
