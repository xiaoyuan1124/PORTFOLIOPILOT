import {RESEARCH_COLLAPSE_KEY,parseResearchCollapse} from "./research-card-collapse";
import {STOCK_RESEARCH_DEFAULT_KEY,parseStockResearchDefault} from "./stock-research-presentation";
import {ETF_RESEARCH_DEFAULT_KEY,parseEtfResearchDefault} from "./etf-research-presentation";
import {RESEARCH_TOOL_ORDER_KEY,parseResearchToolOrder} from "./research-tool-order";
import {STOCK_CARD_ORDER_KEY,parseStockCardOrder} from "./stock-card-order";
import {ETF_CARD_ORDER_KEY,parseEtfCardOrder} from "./etf-card-order";
export const RESEARCH_PREFERENCE_KEYS=[STOCK_RESEARCH_DEFAULT_KEY,ETF_RESEARCH_DEFAULT_KEY,RESEARCH_TOOL_ORDER_KEY,STOCK_CARD_ORDER_KEY,ETF_CARD_ORDER_KEY,RESEARCH_COLLAPSE_KEY] as const;
type PreferenceStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export function readResearchPreferences(storage:PreferenceStorage){
 return {
  stock:parseStockResearchDefault(storage.getItem(STOCK_RESEARCH_DEFAULT_KEY)),
  etf:parseEtfResearchDefault(storage.getItem(ETF_RESEARCH_DEFAULT_KEY)),
  tools:parseResearchToolOrder(storage.getItem(RESEARCH_TOOL_ORDER_KEY)),
  stockCards:parseStockCardOrder(storage.getItem(STOCK_CARD_ORDER_KEY)),
  etfCards:parseEtfCardOrder(storage.getItem(ETF_CARD_ORDER_KEY)),
  collapsedCards:parseResearchCollapse(storage.getItem(RESEARCH_COLLAPSE_KEY))
 };
}
/** Reset only allowlisted presentation preferences. Never clear storage wholesale. */
export function resetResearchPreferences(storage:PreferenceStorage){
 const previous=RESEARCH_PREFERENCE_KEYS.map(key=>({key,value:storage.getItem(key)}));
 try{for(const {key} of previous)storage.removeItem(key);}
 catch{
  let restored=true;
  for(const {key,value} of previous){try{if(value===null)storage.removeItem(key);else storage.setItem(key,value);}catch{restored=false;}}
  return {ok:false as const,restored};
 }
 return {ok:true as const};
}
