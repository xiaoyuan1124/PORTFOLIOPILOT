import {describe,it,expect} from "vitest";
import {validateIntradaySeries,intradayPlot,intradayTimeAtPosition,intradayGesture} from "./intraday-market";
const base={instrument:"TX",date:"2026-12-04",contract:"202612",session:"regular",points:[{time:"08:45:00",value:42000},{time:"08:45:05",value:42001},{time:"08:46:00",value:42002}]};
const validate=(raw:unknown)=>validateIntradaySeries(raw,"2026-12-06");
describe("intraday observed values only",()=>{
 it("selects observed timestamps by chart coordinate, not gap sentinels",()=>{
  const first={x:100,time:31500},last={x:160,time:31560};
  expect(intradayTimeAtPosition(105,first,last,base.points,10)).toBe("08:45:05");
  expect(intradayTimeAtPosition(130,first,last,base.points,10)).toBeNull();
  expect(intradayTimeAtPosition(160,first,last,base.points,10)).toBe("08:46:00");
  expect(intradayTimeAtPosition(99,first,{x:100,time:31500},base.points,10)).toBeNull();
  expect(intradayTimeAtPosition(105,first,last,base.points,0)).toBeNull();
 });
 it("accepts endpoint rounding on a narrow phone without inventing a future price",()=>{
  const points=[{time:"08:45:57",value:1},{time:"13:42:57",value:2}];
  const first={x:50,time:31500},last={x:300,time:49500};
  expect(intradayTimeAtPosition(50.5,first,last,points,120)).toBe("08:45:57");
  expect(intradayTimeAtPosition(298,first,last,points,120)).toBe("13:42:57");
  expect(intradayTimeAtPosition(300,first,last,points,120)).toBeNull();
  expect(intradayTimeAtPosition(175,first,last,points,120)).toBeNull();
 });
 it("does not select future unobserved parts of the session",()=>{
  expect(intradayTimeAtPosition(180,{x:100,time:31500},{x:200,time:31600},base.points,10)).toBeNull();
 });
 it("retains actual trading date, contract and timestamps on weekends",()=>{expect(validate(base)).toEqual(base);});
 it("rejects future dates, invalid calendar dates and missing or weekly contract",()=>{for(const override of [{date:"2026-12-07"},{date:"2026-02-30"},{contract:null},{contract:"202612W1"},{contract:"202613"}])expect(validate({...base,...override})).toBeNull();});
 it("rejects night session, bad times and invalid prices",()=>{expect(validate({...base,session:"night"})).toBeNull();for(const p of [{time:"15:00:00",value:1},{time:"08:45:60",value:1},{time:"08:45:00",value:0},{time:"08:45:00",value:NaN}])expect(validate({...base,points:[p]})).toBeNull();});
 it("does not silently reorder or choose between conflicting observations",()=>{expect(validate({...base,points:[...base.points].reverse()})).toBeNull();expect(validate({...base,points:[base.points[0],{...base.points[0],value:1}]})).toBeNull();});
 it("deduplicates identical observations without inventing data",()=>{expect(validate({...base,points:[base.points[0],...base.points]})?.points).toEqual(base.points);});
 it("keeps cash session separate from futures",()=>{expect(validate({...base,instrument:"TAIEX",contract:null})).toBeNull();expect(validate({...base,instrument:"TAIEX",contract:null,points:[{time:"09:00:00",value:1}]})).not.toBeNull();});
 it("accepts a single observed point without creating a synthetic second point",()=>{const series=validate({...base,points:[base.points[0]]})!;expect(intradayPlot(series,10)).toEqual([{time:31500,value:42000,observedTime:"08:45:00"}]);});
 it("does not invent a close or bridge the session limits",()=>{const series=validate({...base,points:[{time:"13:44:58",value:42000},{time:"13:45:00",value:42001}]})!;expect(intradayPlot(series,10).length).toBe(2);expect(validate({...base,points:[{time:"13:45:01",value:42000}]})).toBeNull();});
 it("leaves a break in long gaps and preserves exact tooltip time",()=>{const s=validate(base)!;const plot=intradayPlot(s,10);expect(plot.map(p=>p.value)).toEqual([42000,42001,null,42002]);expect(plot.filter(p=>p.value!==null).map(p=>p.observedTime)).toEqual(base.points.map(p=>p.time));expect(()=>intradayPlot(s,0)).toThrow();});
});

describe("intraday touch gesture",()=>{
 it("preserves tap dead zone and recognizes horizontal motion in either direction",()=>{expect(intradayGesture(6,4)).toBe("pending");expect(intradayGesture(25,3)).toBe("scrub");expect(intradayGesture(-25,3)).toBe("scrub");});
 it("does not capture vertical or ambiguous diagonal scrolling",()=>{expect(intradayGesture(4,25)).toBe("scroll");expect(intradayGesture(20,20)).toBe("scroll");expect(intradayGesture(NaN,0)).toBe("scroll");});
});

describe("minute-sampled source gaps",()=>{
 const points=[{time:"08:45:59",value:41000},{time:"08:47:00",value:41010},{time:"08:48:00",value:41020}];
 const series=validate({...base,points})!;
 const first={x:0,time:31500},last={x:180,time:31680};
 it("breaks a missing minute even when timestamps are only 61 seconds apart",()=>{
  expect(intradayPlot(series,120,60).map(p=>p.value)).toEqual([41000,null,41010,41020]);
  expect(intradayPlot(series,120).map(p=>p.value)).toEqual([41000,41010,41020]);
 });
 it("does not present the previous or next price as a missing minute observation",()=>{
  for(const x of [60,61,90,119])expect(intradayTimeAtPosition(x,first,last,points,120,60)).toBeNull();
  expect(intradayTimeAtPosition(59,first,last,points,120,60)).toBe("08:45:59");
  expect(intradayTimeAtPosition(120,first,last,points,120,60)).toBe("08:47:00");
 });
 it("rejects invalid bucket cadence",()=>{
  expect(()=>intradayPlot(series,120,0)).toThrow();
  expect(intradayTimeAtPosition(59,first,last,points,120,0)).toBeNull();
 });
});
