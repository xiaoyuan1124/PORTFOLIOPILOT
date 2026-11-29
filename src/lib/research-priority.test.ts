import {describe,it,expect} from "vitest";
import {holdingCost,etfDirectory} from "./research-priority";
import type {Holding} from "./types";
const h=(quantity:number,averageCost:number,source:"TWSE"|"TPEx"="TWSE"):Holding=>({id:String(quantity),market:"TW",type:"stock",symbol:"2330",name:"fixture",quantity,averageCost,price:200,currency:"TWD",sector:"",priceSource:source});
describe("research priority",()=>{
 it("weights account costs by shares and never combines a different exchange",()=>{expect(holdingCost([h(10,100),h(30,200),h(20,500,"TPEx")],"2330","TW","TWSE")).toMatchObject({quantity:40,averageCost:175,currency:"TWD"});});
 it("does not guess a manually entered ambiguous security",()=>{expect(holdingCost([{...h(10,100),priceSource:"manual"}],"2330","TW","TWSE",[{market:"TWSE",code:"2330"},{market:"TPEx",code:"2330"}])).toBeNull();});
 it("includes ETFs without constituent data and prioritizes holdings",()=>{const q={generatedAt:"g",sources:[],quotes:[{market:"TWSE" as const,code:"0050",name:"50",close:100,date:"2026-11-27"},{market:"TWSE" as const,code:"00412A",name:"active",close:10,date:"2026-11-27"}]};const x=etfDirectory([{...h(10,100),type:"etf",symbol:"00412A"}],[],[],q);expect(x.map(v=>v.symbol)).toEqual(["00412A","0050"]);expect(x[0]).toMatchObject({held:true,hasComposition:false});});
});
