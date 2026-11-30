import {describe,it,expect} from "vitest";
import {calculateSectorRotation} from "./sector-rotation.mjs";
function fixture(){
 const dates=Array.from({length:21},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)),asOf=dates.at(-1),codes=["1001","1002","1003","1004","1005"];
 const securities=Object.fromEntries(codes.map(code=>[code,{points:dates.map((d,i)=>[d,100+i]),candles:dates.map((d,i)=>[d,100+i,100+i,100+i,100+i,1000])}]));
 return {today:asOf,index:{endDate:asOf,generatedAt:"g",failed:[]},benchmark:{asOf,points:dates.map(date=>({date,value:100}))},quotes:{quotes:[...codes.map(code=>({market:"TWSE",code,date:asOf,close:120})),{market:"TPEx",code:"x",date:asOf,close:1}]},revenue:{rows:codes.map(code=>({market:"TWSE",code,period:"2025-12",industry:"fixture"}))},buckets:[{market:"TWSE",generatedAt:"g",securities}],archive:{days:dates.slice(1).map(date=>({date,rows:codes.map(code=>["TWSE",code,100,-20])}))}};
}
describe("sector rotation",()=>{
 it("separates returns and actual normalized institutional flows",()=>{const r=calculateSectorRotation(fixture()).rows[0];expect(r.return20).toBeCloseTo(20);expect(r.relative20).toBeCloseTo(20);expect(r.quadrant).toBe("weakening");expect(r.flow5.foreignPct).toBe(10);expect(r.flow20.trustPct).toBe(-2);});
 it("never infers missing net flows as zero",()=>{const x=fixture();x.archive.days.pop();const r=calculateSectorRotation(x).rows[0];expect(r.flow5.foreignPct).toBeNull();expect(r.return20).toBeCloseTo(20);});
 it("rejects misaligned dates and history generation",()=>{const x=fixture();x.index.endDate="2026-01-20";expect(()=>calculateSectorRotation(x)).toThrow();const y=fixture();y.buckets[0].generatedAt="old";expect(()=>calculateSectorRotation(y)).toThrow();});
});
