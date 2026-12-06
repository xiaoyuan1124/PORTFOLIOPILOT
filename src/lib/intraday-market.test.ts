import {describe,it,expect} from "vitest";
import {validateIntradaySeries,intradayPlot} from "./intraday-market";
const base={instrument:"TX",date:"2026-12-04",contract:"202612",session:"regular",points:[{time:"08:45:00",value:42000},{time:"08:45:05",value:42001},{time:"08:46:00",value:42002}]};
const validate=(raw:unknown)=>validateIntradaySeries(raw,"2026-12-06");
describe("intraday observed values only",()=>{
 it("retains actual trading date, contract and timestamps on weekends",()=>{expect(validate(base)).toEqual(base);});
 it("rejects future dates, invalid calendar dates and missing or weekly contract",()=>{for(const override of [{date:"2026-12-07"},{date:"2026-02-30"},{contract:null},{contract:"202612W1"},{contract:"202613"}])expect(validate({...base,...override})).toBeNull();});
 it("rejects night session, bad times and invalid prices",()=>{expect(validate({...base,session:"night"})).toBeNull();for(const p of [{time:"15:00:00",value:1},{time:"08:45:60",value:1},{time:"08:45:00",value:0},{time:"08:45:00",value:NaN}])expect(validate({...base,points:[p]})).toBeNull();});
 it("does not silently reorder or choose between conflicting observations",()=>{expect(validate({...base,points:[...base.points].reverse()})).toBeNull();expect(validate({...base,points:[base.points[0],{...base.points[0],value:1}]})).toBeNull();});
 it("deduplicates identical observations without inventing data",()=>{expect(validate({...base,points:[base.points[0],...base.points]})?.points).toEqual(base.points);});
 it("keeps cash session separate from futures",()=>{expect(validate({...base,instrument:"TAIEX",contract:null})).toBeNull();expect(validate({...base,instrument:"TAIEX",contract:null,points:[{time:"09:00:00",value:1}]})).not.toBeNull();});
 it("leaves a break in long gaps and preserves exact tooltip time",()=>{const s=validate(base)!;const plot=intradayPlot(s,10);expect(plot.map(p=>p.value)).toEqual([42000,42001,null,42002]);expect(plot.filter(p=>p.value!==null).map(p=>p.observedTime)).toEqual(base.points.map(p=>p.time));expect(()=>intradayPlot(s,0)).toThrow();});
});
