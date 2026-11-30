import {describe,it,expect} from "vitest";
import {holdingSearchDestination,remainingSecurityResults} from "./search-destination";
import type {HoldingLookupCandidate} from "./holding-autofill";
const tw:HoldingLookupCandidate={code:"1234",name:"甲",venue:"TWSE",close:10,date:"2026-11-30",industry:"測試",type:"stock"};
const ot:HoldingLookupCandidate={...tw,venue:"TPEx",name:"乙"};
const h={market:"TW",symbol:"1234",type:"stock"} as const;
describe("canonical search destinations",()=>{
 it("does not hide ambiguous manual holdings",()=>{expect(holdingSearchDestination(h,[tw,ot])).toBeNull();expect(remainingSecurityResults([h],[tw,ot],[tw,ot])).toEqual([tw,ot]);});
 it("suppresses only the same verified destination",()=>{const held={...h,priceSource:"TWSE"} as const;expect(holdingSearchDestination(held,[tw,ot])).toEqual({key:"TWSE:1234",type:"stock"});expect(remainingSecurityResults([held],[tw,ot],[tw,ot])).toEqual([ot]);});
 it("uses the full catalog, not just truncated search results",()=>{expect(remainingSecurityResults([h],[tw,ot],[tw])).toEqual([tw]);});
 it("does not hide foreign or cash securities",()=>{expect(remainingSecurityResults([{...h,market:"US"},{...h,type:"cash"}],[tw],[tw])).toEqual([tw]);});
 it("does not guess a different venue or duplicate official rows",()=>{expect(holdingSearchDestination({...h,priceSource:"TPEx"},[tw])).toBeNull();expect(holdingSearchDestination(h,[tw,tw])).toBeNull();});
});
