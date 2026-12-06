import {describe,it,expect} from "vitest";
import {homeDailyMoves} from "./home-daily-moves";
import {buildDailyHoldingDrivers} from "./daily-drivers";
import type {Holding} from "./types";
import type {TwQuoteCache} from "./market-data";
const h=(id:string,symbol:string,overrides:Partial<Holding>={}):Holding=>({id,symbol,name:symbol,market:"TW",type:"stock",quantity:2,price:100,averageCost:90,currency:"TWD",sector:"測試",...overrides});
const q=(code:string,market:"TWSE"|"TPEx",change:number|null,pct:number|null)=>({code,name:code,market,close:100,date:"2026-12-04",change,changePct:pct});
const cache=(...quotes:TwQuoteCache["quotes"]):TwQuoteCache=>({generatedAt:"2026-12-04T10:00:00Z",sources:[],quotes});
describe("daily mover presentation identities",()=>{
 it("deduplicates cross-account manual and official holdings without changing account-level contributions",()=>{
  const holdings=[h("a","2330",{priceSource:"TWSE",account:"A"}),h("b"," 2330 ",{priceSource:"manual",account:"B",quantity:3})];
  const quotes=cache(q("2330","TWSE",2,2));const drivers=buildDailyHoldingDrivers(holdings,quotes);
  expect(homeDailyMoves(holdings,drivers.rows,quotes)).toMatchObject([{key:"TW:TWSE:2330",pct:2}]);
  expect(drivers.totalImpactTwd).toBe(10);expect(holdings).toHaveLength(2);
 });
 it("keeps different markets and ambiguous Taiwan venues separate",()=>{
  const holdings=[h("a","1234",{priceSource:"TWSE"}),h("b","1234",{priceSource:"TPEx"}),h("c","1234",{priceSource:"manual"}),h("d","1234",{market:"US",currency:"USD",priceSource:"manual"})];
  const quotes=cache(q("1234","TWSE",3,3),q("1234","TPEx",-2,-2));
  const rows=homeDailyMoves(holdings,buildDailyHoldingDrivers(holdings,quotes).rows,quotes);
  expect(rows.map(x=>x.key)).toEqual(["TW:TWSE:1234","TW:TPEx:1234","TW:unknown:1234","US:unknown:1234"]);expect(rows[2]?.pct).toBeNull();
 });
 it("sorts valid zero above missing quotes and excludes cash and closed positions",()=>{
  const holdings=[h("a","0001"),h("b","0002"),h("c","0003"),h("cash","TWD",{type:"cash"}),h("closed","0004",{quantity:0})];
  const quotes=cache(q("0002","TWSE",0,0),q("0003","TWSE",-1,-1));
  expect(homeDailyMoves(holdings,buildDailyHoldingDrivers(holdings,quotes).rows,quotes).map(x=>[x.symbol,x.pct])).toEqual([["0003",-1],["0002",0],["0001",null]]);
 });
 it("does not choose an arbitrary duplicate exchange quote",()=>{
  const holdings=[h("a","2330",{priceSource:"TWSE"})];const quotes=cache(q("2330","TWSE",1,1),q("2330","TWSE",2,2));
  expect(homeDailyMoves(holdings,buildDailyHoldingDrivers(holdings,quotes).rows,quotes)[0]?.pct).toBeNull();
 });
 it("deduplicates unresolved US positions without treating missing prices as zero",()=>{
  const holdings=[h("a","VOO",{market:"US",currency:"USD",priceSource:"manual"}),h("b","voo",{market:"US",currency:"USD"})];
  expect(homeDailyMoves(holdings,[],null)).toMatchObject([{key:"US:unknown:VOO",pct:null}]);
 });
});