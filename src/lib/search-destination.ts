import type { Holding } from "./types";
import type { HoldingLookupCandidate } from "./holding-autofill";

type SearchHolding=Pick<Holding,"market"|"symbol"|"type"|"priceSource">;
const code=(s:string)=>s.trim().toUpperCase();
export function securityDestination(row:Pick<HoldingLookupCandidate,"venue"|"code"|"type">){
  return {key:row.venue+":"+code(row.code),type:row.type};
}
/** Never hide an official match just because a manual or foreign holding shares its ticker. */
export function holdingSearchDestination(holding:SearchHolding,catalog:readonly HoldingLookupCandidate[]){
  if(holding.market!=="TW"||holding.type==="cash")return null;
  const matches=catalog.filter(row=>code(row.code)===code(holding.symbol));
  const venue=holding.priceSource;
  const exact=venue==="TWSE"||venue==="TPEx"?matches.filter(row=>row.venue===venue):matches;
  return exact.length===1?securityDestination(exact[0]):null;
}
export function remainingSecurityResults(holdings:readonly SearchHolding[],catalog:readonly HoldingLookupCandidate[],results:readonly HoldingLookupCandidate[]){
  const represented=new Set(holdings.map(h=>holdingSearchDestination(h,catalog)?.key).filter(Boolean));
  return results.filter(row=>!represented.has(securityDestination(row).key));
}
