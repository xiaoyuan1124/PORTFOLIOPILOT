import type {Density} from "./app-density";
import {DEFAULT_HOLDING_COLUMNS,type HoldingColumn} from "./holding-columns";
import type {HoldingView} from "./task-navigation";
type Display=NonNullable<HoldingView["display"]>;
/** Presentation defaults only. Explicit display/column preferences always win. */
export function holdingPresentation(density:Density,workbench:boolean,display?:Display,columns?:readonly HoldingColumn[]){
 const defaultDisplay:Display=density==="standard"?(workbench?"compact":"detail"):"compact";
 return {
  display:display??defaultDisplay,
  columns:columns?[...columns]:density==="comfortable"?["gain","return"] as HoldingColumn[]:[...DEFAULT_HOLDING_COLUMNS],
  initialRows:density==="comfortable"?20:50,
  pageSize:density==="comfortable"?20:50
 };
}
