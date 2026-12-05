import type {Density} from "./app-density";
/** Only secondary detail cards may be collapsed. Financial status and risk cards are never included. */
export const RESEARCH_COLLAPSE_KEY="portfoliopilot:research-collapsed-cards:v1";
export const COLLAPSIBLE_RESEARCH_CARDS=[
 {key:"revenue",label:"最新月營收",scope:"stock"},
 {key:"revenueHistory",label:"最近 3 個月營收 YoY",scope:"stock"},
 {key:"margin",label:"最近 3 季單季毛利率",scope:"stock"},
 {key:"sector",label:"ETF 產業權重",scope:"etf"}
] as const;
export type CollapsibleResearchCard=typeof COLLAPSIBLE_RESEARCH_CARDS[number]["key"];
export function normalizeResearchCollapse(value:unknown):CollapsibleResearchCard[]{
 return COLLAPSIBLE_RESEARCH_CARDS.filter(card=>Array.isArray(value)&&value.includes(card.key)).map(card=>card.key);
}
export function parseResearchCollapse(raw:string|null):CollapsibleResearchCard[]{
 try{return normalizeResearchCollapse(JSON.parse(raw??"null"));}catch{return [];}
}
export function collapseResearchCard(density:Density,overview:boolean,saved:unknown,key:string):boolean{
 return density==="professional"&&overview&&normalizeResearchCollapse(saved).some(id=>id===key);
}
export function toggleResearchCollapse(saved:unknown,key:CollapsibleResearchCard):CollapsibleResearchCard[]{
 const current=normalizeResearchCollapse(saved);
 return normalizeResearchCollapse(current.includes(key)?current.filter(id=>id!==key):[...current,key]);
}
