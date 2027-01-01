import {describe,it,expect} from "vitest";
import {validateTxNightReport,validateTxNightObservations,txNightClock,txNightPlot} from "./tx-night-report";
const report={source:"TAIFEX:DailyMarketReportFut",session:"night",tradingDate:"2027-01-04",startDate:"2026-12-31",endDate:"2027-01-01",contract:"202701",open:38780,high:39041,low:38065,close:38366,volume:25859};
describe("TX nightly cache boundary",()=>{
 const now=new Date("2027-01-01T00:00:00Z");
 it("accepts completed night across a long holiday while retaining the next regular date",()=>expect(validateTxNightReport(report,now)).toEqual(report));
 it("rejects invalid dates, live/incomplete observations, bogus values and regular session",()=>{expect(validateTxNightReport(report,new Date("2026-12-31T20:59:00Z"))).toBeNull();for(const change of [{tradingDate:"2026-12-31"},{endDate:"2027-01-02"},{session:"regular"},{close:50000},{volume:0},{contract:"202612"}])expect(validateTxNightReport({...report,...change},now)).toBeNull();});
});

it("validates monotonic night observation offsets and marks missing gaps",()=>{
 const points=Array.from({length:841},(_,i)=>({second:i*60,value:38366}));
 const r=validateTxNightReport({...report,observations:{source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",points}},new Date("2027-01-01T00:00:00Z"))!;
 expect(validateTxNightObservations(r)).toHaveLength(841);
 expect(txNightClock(0)).toBe("15:00");expect(txNightClock(32400)).toBe("00:00");expect(txNightClock(50400)).toBe("05:00");
 expect(txNightPlot([points[0]!,points[5]!])[1]).toEqual({second:150,value:null});
 expect(validateTxNightObservations({...r,observations:{source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",points:[...points].reverse()}})).toBeNull();
});
