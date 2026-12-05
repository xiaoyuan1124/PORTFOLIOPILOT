import {describe,it,expect} from "vitest";
import {matchesVerifiedSecurity,candidateAccountMatch} from "./contextual-trade";
import type {Holding} from "./types";
import type {HoldingLookupCandidate} from "./holding-autofill";
const h:Holding={id:"h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"A",quantity:10,price:100,averageCost:90,priceSource:"TWSE"};
const c:HoldingLookupCandidate={code:"2330",name:"台積電",venue:"TWSE",close:100,date:"2026-01-01",industry:"半導體",type:"stock"};
describe("contextual trade identity",()=>{
 it("only offers matching official venue and type for a contextual sale",()=>{expect(matchesVerifiedSecurity(h,c)).toBe(true);for(const x of [{...h,priceSource:"TPEx" as const},{...h,type:"etf" as const},{...h,symbol:"2317"},{...h,market:"US" as const}])expect(matchesVerifiedSecurity(x,c)).toBe(false);});
 it("blocks account collisions and conflicting official venue",()=>{expect(candidateAccountMatch([h],c,"A").holding).toEqual(h);expect(candidateAccountMatch([h],c,"B").conflict).toBe(false);expect(candidateAccountMatch([h,{...h,id:"dup"}],c,"A").conflict).toBe(true);expect(candidateAccountMatch([{...h,priceSource:"TPEx"}],c,"A").conflict).toBe(true);});
});
