import type {Density} from "./app-density";
/** Local presentation only: never included in investment backup or financial state. */
export const HOME_MODULES=["drivers","market","priority"] as const;
export type HomeModule=typeof HOME_MODULES[number];
export type HomePreferences={order:HomeModule[];hidden:HomeModule[]};
export const HOME_PREF_KEY="portfoliopilot:home-modules:v1";
export const HOME_MODULE_LABELS:Record<HomeModule,string>={drivers:"今日損益貢獻",priority:"風險與資料狀態",market:"市場走勢"};
export const DEFAULT_HOME:HomePreferences={order:[...HOME_MODULES],hidden:[]};
const isModule=(value:unknown):value is HomeModule=>typeof value==="string"&&(HOME_MODULES as readonly string[]).includes(value);
export function parseHomePreferences(raw:unknown):HomePreferences{
 const v=raw&&typeof raw==="object"?raw as {order?:unknown;hidden?:unknown}:{};
 const legacyDefault=Array.isArray(v.order)&&v.order.join(",")==="drivers,priority,allocation,market"&&(!Array.isArray(v.hidden)||!v.hidden.length);
 const order=legacyDefault?[]:Array.isArray(v.order)?[...new Set(v.order.filter(isModule))]:[];
 const hidden=Array.isArray(v.hidden)?[...new Set(v.hidden.filter(isModule).filter(id=>id!=="priority"))]:[];
 return {order:[...order,...HOME_MODULES.filter(id=>!order.includes(id))],hidden};
}
export function moveHomeModule(prefs:HomePreferences,id:HomeModule,delta:-1|1):HomePreferences{
 const safe=parseHomePreferences(prefs),index=safe.order.indexOf(id),next=index+delta;
 if(index<0||next<0||next>=safe.order.length)return safe;
 const order=[...safe.order];[order[index],order[next]]=[order[next]!,order[index]!];return {...safe,order};
}
export function toggleHomeModule(prefs:HomePreferences,id:HomeModule):HomePreferences{
 const safe=parseHomePreferences(prefs);if(id==="priority")return safe;
 return {...safe,hidden:safe.hidden.includes(id)?safe.hidden.filter(x=>x!==id):[...safe.hidden,id]};
}
export function defaultHomeLayout(prefs:HomePreferences){return prefs.hidden.length===0&&HOME_MODULES.every((id,index)=>prefs.order[index]===id);}

/** Mode defaults only apply if the owner has not customized the home modules. */
export function homeModulePresentation(prefs:HomePreferences,density:Density):{layout:"custom"|"standard"|"comfortable"|"professional";primary:HomeModule[];secondary:HomeModule[]}{
 const safe=parseHomePreferences(prefs);
 const visible=safe.order.filter(id=>!safe.hidden.includes(id));
 if(!defaultHomeLayout(safe))return {layout:"custom",primary:visible,secondary:[]};
 if(density==="comfortable")return {layout:"comfortable",primary:["priority","drivers","market"],secondary:[]};
 if(density==="professional")return {layout:"professional",primary:["drivers"],secondary:["market","priority"]};
 return {layout:"standard",primary:["drivers","priority","market"],secondary:[]};
}

/** Keep all holdings accessible; mode changes only the initial list length. */
export function homeDailyMoveLimit(density:Density){return density==="comfortable"?4:density==="professional"?12:8;}

/** Mode changes information and action priority, not merely card spacing. */
export function homePriorityPresentation(density:Density){
 if(density==="comfortable")return {heading:"下一步：先核對",initialLimit:1,showRiskMetrics:false,chartInitiallyExpanded:false};
 if(density==="professional")return {heading:"風險與資料核對",initialLimit:Infinity,showRiskMetrics:true,chartInitiallyExpanded:true};
 return {heading:"投資待核對事項",initialLimit:2,showRiskMetrics:false,chartInitiallyExpanded:true};
}
