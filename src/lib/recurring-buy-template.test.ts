import {describe,it,expect} from "vitest";import {parseRecurringBuys,matchingRecurringBuy,templateIdentity} from "./recurring-buy-template";import type {Holding} from "./types";
const h:Holding={id:"h",market:"TW",symbol:"2330",name:"台積電",type:"stock",currency:"TWD",quantity:2,averageCost:900,price:1000,sector:"科技",account:"A"};
const cash:Holding={...h,id:"c",symbol:"CASH-TWD",type:"cash",quantity:1,price:10000};
const t={holdingId:h.id,securityKey:templateIdentity(h),cashId:cash.id,cashKey:templateIdentity(cash),budget:3000};
describe("recurring buy template",()=>{it("stores only bounded explicit plan fields",()=>{expect(parseRecurringBuys([{...t,quantity:99,price:1000},t,{...t,holdingId:"bad",budget:-1}])).toEqual([t]);expect(parseRecurringBuys(null)).toEqual([]);});it("reuses account identities, not old execution prices or balances",()=>{expect(matchingRecurringBuy([t],[{...h,quantity:3,price:1100},{...cash,price:9000}],h.id)).toEqual(t);});it("rejects removed, changed or mismatched accounts",()=>{expect(matchingRecurringBuy([t],[h],h.id)).toBeNull();expect(matchingRecurringBuy([t],[h,{...cash,account:"B"}],h.id)).toBeNull();expect(matchingRecurringBuy([t],[{...h,symbol:"2317"},cash],h.id)).toBeNull();expect(matchingRecurringBuy([t],[h,{...cash,currency:"USD"}],h.id)).toBeNull();});});

describe("template identity regression",()=>{it("rejects ambiguous IDs and exchange changes",()=>{const tw={...h,priceSource:"TWSE" as const};const saved={...t,securityKey:templateIdentity(tw)};expect(matchingRecurringBuy([saved],[{...tw,price:1100},cash],h.id)).toEqual(saved);expect(matchingRecurringBuy([saved],[{...tw,priceSource:"TPEx"},cash],h.id)).toBeNull();expect(matchingRecurringBuy([saved],[tw,{...tw},cash],h.id)).toBeNull();expect(matchingRecurringBuy([saved],[tw,cash,{...cash}],h.id)).toBeNull();});});

import {editRecurringBuy,RECURRING_BUY_KEY,readValidatedRecurringBuys,sameRecurringBuy} from "./recurring-buy-template";
describe("template edits preserve latest stored rows",()=>{
 const item=(id:string)=>({holdingId:id,securityKey:"security:"+id,cashId:"cash",cashKey:"cash-key",budget:3000});
 function fixture(initial:unknown){let value=JSON.stringify(initial);return {storage:{getItem:(key:string)=>key===RECURRING_BUY_KEY?value:null,setItem:(key:string,next:string)=>{if(key===RECURRING_BUY_KEY)value=next;}},read:()=>JSON.parse(value)};}
 it("preserves unrelated templates saved after an older form opened",()=>{const f=fixture([item("newer")]);expect(editRecurringBuy(f.storage,"mine",item("mine")).ok).toBe(true);expect(f.read().map((r:{holdingId:string})=>r.holdingId)).toEqual(["mine","newer"]);expect(editRecurringBuy(f.storage,"mine",null).ok).toBe(true);expect(f.read()).toEqual([item("newer")]);});
 it("rejects an additional template at capacity instead of silently evicting",()=>{const rows=Array.from({length:50},(_,i)=>item(String(i)));const f=fixture(rows);expect(editRecurringBuy(f.storage,"extra",item("extra"))).toEqual({ok:false,reason:"capacity"});expect(f.read()).toEqual(rows);expect(editRecurringBuy(f.storage,"0",{...item("0"),budget:5000}).ok).toBe(true);expect(f.read()).toHaveLength(50);});
 it("fails closed on corrupt or invalid data and mismatched identity",()=>{const f=fixture([{bad:true}]);expect(editRecurringBuy(f.storage,"mine",item("mine"))).toEqual({ok:false,reason:"invalid"});expect(f.read()).toEqual([{bad:true}]);const g=fixture([]);expect(editRecurringBuy(g.storage,"other",item("mine"))).toEqual({ok:false,reason:"invalid"});expect(g.read()).toEqual([]);});
 it("reports storage failure rather than success",()=>{expect(editRecurringBuy({getItem:()=>null,setItem:()=>{throw Error("quota");}},"mine",item("mine"))).toEqual({ok:false,reason:"storage"});});
});

describe("template apply freshness",()=>{
 it("distinguishes edited or removed plans from the displayed plan",()=>{expect(sameRecurringBuy(t,{...t,budget:5000})).toBe(false);expect(sameRecurringBuy(t,{...t})).toBe(true);expect(readValidatedRecurringBuys({getItem:()=>JSON.stringify([])})).toEqual([]);});
 it("rejects malformed or duplicate storage before applying",()=>{expect(readValidatedRecurringBuys({getItem:()=>JSON.stringify([t,t])})).toBeNull();expect(readValidatedRecurringBuys({getItem:()=>"{bad"})).toBeNull();expect(readValidatedRecurringBuys({getItem:()=>JSON.stringify([t])})).toEqual([t]);});
});
