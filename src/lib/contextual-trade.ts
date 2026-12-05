import type {Holding} from "./types";
import type {HoldingLookupCandidate} from "./holding-autofill";
import {holdingIdentityKey} from "./local-data";
export function matchesVerifiedSecurity(h:Holding,c:HoldingLookupCandidate){
 return h.type===c.type&&h.market==="TW"&&h.symbol.trim().toUpperCase()===c.code.trim().toUpperCase()&&h.priceSource===c.venue&&h.quantity>0;
}
export function candidateAccountMatch(holdings:Holding[],c:HoldingLookupCandidate,account:string){
 const matches=holdings.filter(h=>h.type!=="cash"&&holdingIdentityKey(h)===holdingIdentityKey({market:"TW",symbol:c.code,account}));
 const conflict=matches.length>1||matches.some(h=>h.type!==c.type||((h.priceSource==="TWSE"||h.priceSource==="TPEx")&&h.priceSource!==c.venue));
 return {holding:conflict?undefined:matches[0],conflict};
}
