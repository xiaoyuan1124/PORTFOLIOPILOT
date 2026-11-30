import {describe,it,expect} from "vitest";import {suggestedTradeCash} from "./trade-prefill";import type {Holding} from "./types";
const security:Holding={id:"s",symbol:"2330",name:"台積電",market:"TW",type:"stock",quantity:2,price:1000,averageCost:900,currency:"TWD",sector:"半導體",account:"A"};
const cash:Holding={...security,id:"c",symbol:"CASH-TWD",name:"現金",type:"cash",quantity:1,price:10000,averageCost:10000};
describe("contextual trade account",()=>{
 it("preselects only unique matching account and currency",()=>expect(suggestedTradeCash([security,{...cash,id:"other",account:"B"},cash],security)).toBe("c"));
 it("does not guess across account or currency",()=>{expect(suggestedTradeCash([{...cash,account:"B"}],security)).toBe("");expect(suggestedTradeCash([{...cash,currency:"USD"}],security)).toBe("");});
 it("does not pick an ambiguous or absent account",()=>{expect(suggestedTradeCash([cash,{...cash,id:"duplicate"}],security)).toBe("");expect(suggestedTradeCash([cash],undefined)).toBe("");expect(suggestedTradeCash([cash],cash)).toBe("");});
});