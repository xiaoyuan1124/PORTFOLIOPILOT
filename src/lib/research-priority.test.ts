import {describe,it,expect} from "vitest";
import {holdingCost,etfDirectory,resolveRequestedEtf,filterEtfDirectory} from "./research-priority";
import type {Holding} from "./types";
const h=(quantity:number,averageCost:number,source:"TWSE"|"TPEx"="TWSE"):Holding=>({id:String(quantity),market:"TW",type:"stock",symbol:"2330",name:"fixture",quantity,averageCost,price:200,currency:"TWD",sector:"",priceSource:source});
describe("research priority",()=>{
 it("weights account costs by shares and never combines a different exchange",()=>{expect(holdingCost([h(10,100),h(30,200),h(20,500,"TPEx")],"2330","TW","TWSE")).toMatchObject({quantity:40,averageCost:175,currency:"TWD"});});
 it("does not guess a manually entered ambiguous security",()=>{expect(holdingCost([{...h(10,100),priceSource:"manual"}],"2330","TW","TWSE",[{market:"TWSE",code:"2330"},{market:"TPEx",code:"2330"}])).toBeNull();});
 it("includes ETFs without constituent data and prioritizes holdings",()=>{const q={generatedAt:"g",sources:[],quotes:[{market:"TWSE" as const,code:"0050",name:"50",close:100,date:"2026-11-27"},{market:"TWSE" as const,code:"00412A",name:"active",close:10,date:"2026-11-27"}]};const x=etfDirectory([{...h(10,100),type:"etf",symbol:"00412A"}],[],[],q);expect(x.map(v=>v.symbol)).toEqual(["00412A","0050"]);expect(x[0]).toMatchObject({held:true,hasComposition:false});});
});

describe("ETF exchange identity",()=>{it("does not let quotes override an explicitly different held or watched venue",()=>{const q={generatedAt:"g",sources:[],quotes:[{market:"TWSE" as const,code:"0050",name:"50",close:100,date:"2026-11-30"}]};const rows=etfDirectory([{...h(10,100,"TPEx"),type:"etf",symbol:"0050"}],[],[],q);expect(rows[0]).toMatchObject({venue:null,ambiguous:true,hasComposition:false});expect(resolveRequestedEtf(rows,"TWSE:0050")).toBe("");expect(resolveRequestedEtf(rows,"TPEx:0050")).toBe("");});it("resolves the full requested key, not just symbol, and refuses ambiguous cross-market codes",()=>{const tw={...h(10,100),type:"etf" as const,symbol:"0050"};const us={...tw,id:"us",market:"US" as const,currency:"USD" as const,priceSource:"manual" as const};const rows=etfDirectory([tw,us],[],[],null);expect(resolveRequestedEtf(rows,"TWSE:0050")).toBe("TW:0050");expect(resolveRequestedEtf(rows,"US:0050")).toBe("US:0050");expect(resolveRequestedEtf(rows,"TPEx:0050")).toBe("");expect(resolveRequestedEtf(rows,"0050")).toBe("");expect(resolveRequestedEtf(rows,"unknown:0050")).toBe("");});});
describe("ETF disclosure availability",()=>{
 it("distinguishes assets, PCF and quote-only records and keeps the newest snapshot type",()=>{
  const q={generatedAt:"g",sources:[],quotes:[{market:"TWSE" as const,code:"0050",name:"50",close:100,date:"2026-12-04"},{market:"TWSE" as const,code:"00412A",name:"active",close:10,date:"2026-12-04"}]};
  const entries=etfDirectory([],[],[],q,[{symbol:"00412A",name:"active",kind:"assets",asOf:"2026-12-04"},{symbol:"00412A",name:"active old",kind:"pcf",asOf:"2026-12-03"},{symbol:"00411A",name:"PCF",kind:"pcf",asOf:"2026-12-04"}]);
  expect(entries.find(x=>x.symbol==="00412A")).toMatchObject({disclosureKind:"assets",hasComposition:false});
  expect(entries.find(x=>x.symbol==="00411A")).toMatchObject({disclosureKind:"pcf",hasComposition:false});
  expect(entries.find(x=>x.symbol==="0050")?.disclosureKind).toBeUndefined();
  expect(resolveRequestedEtf(entries,"TWSE:00412A")).toBe("TW:00412A");
 });
 it("never grants disclosed status to ambiguous markets",()=>{
  const q={generatedAt:"g",sources:[],quotes:[{market:"TWSE" as const,code:"0050",name:"50",close:100,date:"2026-12-04"},{market:"TPEx" as const,code:"0050",name:"other",close:100,date:"2026-12-04"}]};
  const entries=etfDirectory([],[],[],q,[{symbol:"0050",name:"50",kind:"assets",asOf:"2026-12-04"}]);
  expect(entries[0]).toMatchObject({ambiguous:true,hasComposition:false});
  expect(entries[0]?.disclosureKind).toBeUndefined();
 });
});

describe("ETF directory availability filter",()=>{
 const entries=etfDirectory([{...h(10,100),type:"etf",symbol:"00412A",name:"安聯半導體"}],[],[],{generatedAt:"g",sources:[],quotes:[{market:"TWSE",code:"0050",name:"元大台灣50",close:100,date:"2026-12-04"},{market:"TWSE",code:"00411A",name:"統一科技",close:10,date:"2026-12-04"}]},[{symbol:"00412A",name:"安聯半導體",kind:"assets",asOf:"2026-12-04"},{symbol:"00411A",name:"統一科技",kind:"pcf",asOf:"2026-12-04"}]);
 it("searches code, name and market without inventing constituents",()=>{expect(filterEtfDirectory(entries,"安聯 tw","available").map(x=>x.symbol)).toEqual(["00412A"]);expect(filterEtfDirectory(entries,"0050","available")).toEqual([]);});
 it("distinguishes available, held, missing and ambiguous entries",()=>{expect(filterEtfDirectory(entries,"","available").map(x=>x.symbol)).toEqual(["00412A","00411A"]);expect(filterEtfDirectory(entries,"","held").map(x=>x.symbol)).toEqual(["00412A"]);expect(filterEtfDirectory(entries,"","missing").map(x=>x.symbol)).toEqual(["0050"]);expect(filterEtfDirectory([{...entries[0]!,ambiguous:true}],"","available")).toEqual([]);});
});
