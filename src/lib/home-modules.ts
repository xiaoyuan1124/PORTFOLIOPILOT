/** Local presentation only: never included in investment backup or financial state. */
export const HOME_MODULES=["drivers","priority","market","allocation"] as const;
export type HomeModule=typeof HOME_MODULES[number];
export type HomePreferences={order:HomeModule[];hidden:HomeModule[]};
export const HOME_PREF_KEY="portfoliopilot:home-modules:v1";
export const HOME_MODULE_LABELS:Record<HomeModule,string>={drivers:"今日損益貢獻",priority:"風險與資料狀態",market:"市場收盤",allocation:"帳戶、產業與最大持股"};
export const DEFAULT_HOME:HomePreferences={order:[...HOME_MODULES],hidden:[]};
const isModule=(value:unknown):value is HomeModule=>typeof value==="string"&&(HOME_MODULES as readonly string[]).includes(value);
export function parseHomePreferences(raw:unknown):HomePreferences{
 const v=raw&&typeof raw==="object"?raw as {order?:unknown;hidden?:unknown}:{};
 const order=Array.isArray(v.order)?[...new Set(v.order.filter(isModule))]:[];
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
