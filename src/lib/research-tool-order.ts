import type {Density} from "./app-density";
/** Device-local tool order. Navigation destinations and financial state are unchanged. */
export const RESEARCH_TOOL_ORDER_KEY="portfoliopilot:research-tool-order:v1";
export const RESEARCH_TOOL_KEYS=["snapshot","etf","sectorPulse","scanner","materialEvents","revenue","valuation"] as const;
export type ResearchToolKey=typeof RESEARCH_TOOL_KEYS[number];
export function normalizeResearchToolOrder(value:unknown):ResearchToolKey[]{
 const order:ResearchToolKey[]=[];
 if(Array.isArray(value))for(const item of value){
  const key=RESEARCH_TOOL_KEYS.find(k=>k===item);
  if(key&&!order.includes(key))order.push(key);
 }
 return [...order,...RESEARCH_TOOL_KEYS.filter(k=>!order.includes(k))];
}
export function parseResearchToolOrder(raw:string|null):ResearchToolKey[]{
 try{return normalizeResearchToolOrder(JSON.parse(raw??"null"));}catch{return normalizeResearchToolOrder(null);}
}
export function researchToolOrder(density:Density,saved:unknown):ResearchToolKey[]{
 return normalizeResearchToolOrder(density==="professional"?saved:null);
}
export function prioritizeResearchTool(order:unknown,key:unknown):ResearchToolKey[]{
 const current=normalizeResearchToolOrder(order);
 const known=RESEARCH_TOOL_KEYS.find(k=>k===key);
 return known?[known,...current.filter(k=>k!==known)]:current;
}
