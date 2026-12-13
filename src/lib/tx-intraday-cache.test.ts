import {test,expect} from "vitest";
import {validateTxIntradayCache} from "./tx-intraday-cache";
const ref={date:"2026-12-04",contract:"202612",close:40690};
const points=Array.from({length:301},(_,i)=>{const m=525+i;return {time:String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")+":00",value:40000+i};});
const base={version:1,source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",officialClose:ref.close,series:{instrument:"TX",date:ref.date,contract:ref.contract,session:"regular",points}};
const check=(raw:unknown,reference=ref)=>validateTxIntradayCache(raw,reference,"2026-12-06");
test("accepts complete sampled cache without forcing sampled last price to official close",()=>{expect(check(base)?.series.points.at(-1)?.value).toBe(40300);});
test("rejects stale or mismatched date, contract, close, source and sampling",()=>{for(const r of [{...ref,date:"2026-12-03"},{...ref,contract:"202701"},{...ref,close:40691}])expect(check(base,r)).toBeNull();for(const x of [{version:2},{source:"unknown"},{sampling:"minute-close"}])expect(check({...base,...x})).toBeNull();});
test("rejects low coverage and duplicate minutes",()=>{expect(check({...base,series:{...base.series,points:points.slice(0,270)}})).toBeNull();expect(check({...base,series:{...base.series,points:[points[0],{time:"08:45:01",value:3},...points.slice(2)]}})).toBeNull();});

test("rejects identical raw duplicate observations instead of silently normalizing the minute cache",()=>{
 expect(check({...base,series:{...base.series,points:[points[0],...points]}})).toBeNull();
 expect(check({...base,series:{...base.series,points:[points[0],...points.slice(0,300)]}})).toBeNull();
});
