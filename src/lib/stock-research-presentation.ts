import type {Density} from "./app-density";
export type StockResearchTab="all"|"overview"|"financial"|"flow"|"events";
export function stockResearchPresentation(density:Density,workbench:boolean){
 const initialTab:StockResearchTab=density==="comfortable"?"overview":density==="professional"?"all":workbench?"overview":"all";
 return {initialTab,showAllTab:!workbench||density!=="standard",decisionFirst:density==="comfortable"};
}
