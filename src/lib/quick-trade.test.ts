import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {localDateKey,portfolioSummary} from "./calc";
import {appStateSchema} from "./schema";
import {applyQuickTrade,quickTradeAmounts} from "./quick-trade";
import {realizedManagedTradePnlTwd,revertManagedTrade} from "./trade-inventory";
import type {Holding,AppState} from "./types";
const h:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"券商A",quantity:10,price:110,averageCost:100,priceSource:"TWSE",priceAsOf:localDateKey()};
const base:AppState={...emptyState,holdings:[h]};
const input={id:"q",date:localDateKey(),type:"sell" as const,holdingId:"h",quantity:4,price:120,fee:2,tax:1,fxRate:1,funding:0,fundingConfirmed:false,note:""};
describe("asset-first trade",()=>{
 it("partial profitable sell creates same-account cash and updates realized/unrealized separately",()=>{const next=applyQuickTrade(base,input);expect(next.holdings.find(x=>x.id==="h")).toMatchObject({quantity:6,averageCost:100,price:110});expect(next.holdings.find(x=>x.type==="cash")).toMatchObject({account:"券商A",price:477});expect(realizedManagedTradePnlTwd(next.activities)).toBe(77);expect(portfolioSummary(next.holdings,32).gain).toBe(60);expect(appStateSchema.safeParse(next).success).toBe(true);expect(base.holdings).toEqual([h]);});
 it("loss and full sale remove inventory but retain realized loss",()=>{const next=applyQuickTrade(base,{...input,quantity:10,price:90});expect(next.holdings.every(h=>h.type==="cash")).toBe(true);expect(realizedManagedTradePnlTwd(next.activities)).toBe(-103);expect(portfolioSummary(next.holdings,32).gain).toBe(0);expect(appStateSchema.safeParse(next).success).toBe(true);});
 it("never invents deposit or borrows another account",()=>{const cash:Holding={id:"c",symbol:"CASH-TWD",name:"現金",market:"TW",type:"cash",currency:"TWD",sector:"現金",account:"券商B",quantity:1,price:9999,averageCost:9999};expect(()=>applyQuickTrade({...base,holdings:[h,cash]},{...input,type:"buy"})).toThrow(/現金不足/);expect(()=>applyQuickTrade(base,{...input,type:"buy",funding:500})).toThrow(/確認/);});
 it("records actual deposit and buy in one state transition, including fees in average cost",()=>{const next=applyQuickTrade(base,{...input,type:"buy",funding:500,fundingConfirmed:true});expect(next.activities.map(a=>a.type)).toEqual(["deposit","buy"]);expect(next.holdings.find(x=>x.id==="h")?.averageCost).toBeCloseTo(1483/14);expect(next.holdings.find(x=>x.type==="cash")?.price).toBe(17);expect(appStateSchema.safeParse(next).success).toBe(true);});
 it("creates first position with actual funding and records opening transaction",()=>{const next=applyQuickTrade({...base,holdings:[]},{...input,type:"buy",holdingId:undefined,position:{...h,id:"new"},funding:500,fundingConfirmed:true});expect(next.holdings.find(x=>x.id==="new")).toMatchObject({quantity:4,averageCost:120.75});expect(next.activities.at(-1)?.inventoryImpact?.kind).toBe("trade");expect(appStateSchema.safeParse(next).success).toBe(true);});
 it("blocks overselling, fractional Taiwan shares, and duplicate transaction IDs",()=>{expect(()=>applyQuickTrade(base,{...input,quantity:11})).toThrow();expect(()=>applyQuickTrade(base,{...input,quantity:0.5})).toThrow(/整數/);expect(()=>applyQuickTrade(applyQuickTrade(base,input),input)).toThrow(/重複/);});
 it("sale preview matches saved net and rollback retains valid cash account",()=>{expect(quickTradeAmounts("sell",4,120,2,1,100)).toEqual({gross:480,net:477,realized:77});const restored=revertManagedTrade(applyQuickTrade(base,input),"q");expect(restored.holdings.find(x=>x.id==="h")).toEqual(h);expect(restored.holdings.find(x=>x.type==="cash")?.price).toBe(0);expect(restored.activities).toHaveLength(0);});
});
