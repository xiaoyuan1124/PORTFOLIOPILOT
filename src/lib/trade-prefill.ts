import type {Holding} from "./types";
import {accountName} from "./local-data";
/** Never silently select a different account or ambiguous duplicate. */
export function suggestedTradeCash(holdings:readonly Holding[],security:Holding|undefined){
 if(!security||security.type==="cash")return "";
 const matches=holdings.filter(h=>h.type==="cash"&&h.currency===security.currency&&accountName(h.account)===accountName(security.account));
 return matches.length===1?matches[0]!.id:"";
}
