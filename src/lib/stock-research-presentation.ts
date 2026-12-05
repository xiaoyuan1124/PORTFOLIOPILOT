import type {Density} from "./app-density";
export type StockResearchTab="all"|"overview"|"financial"|"flow"|"events";
export function stockResearchPresentation(density:Density,workbench:boolean){
 const initialTab:StockResearchTab=density==="comfortable"?"overview":density==="professional"?"all":workbench?"overview":"all";
 return {initialTab,showAllTab:!workbench||density!=="standard",decisionFirst:density==="comfortable"};
}

/** Device-only visual preference. Do not include in portfolio backup or trading state. */
export const STOCK_RESEARCH_DEFAULT_KEY="portfoliopilot:stock-research-default:v1";
export const STOCK_RESEARCH_TABS=[{key:"all",label:"全部"},{key:"overview",label:"總覽"},{key:"financial",label:"財務"},{key:"flow",label:"籌碼"},{key:"events",label:"事件"}] as const;
export function parseStockResearchDefault(value:unknown):StockResearchTab|null{
 return STOCK_RESEARCH_TABS.find(tab=>tab.key===value)?.key??null;
}
export function preferredStockResearchTab(density:Density,workbench:boolean,saved:unknown):StockResearchTab{
 return (density==="professional"?parseStockResearchDefault(saved):null)??stockResearchPresentation(density,workbench).initialTab;
}
