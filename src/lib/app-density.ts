export const DENSITY_KEY="portfoliopilot:density:v1";
export const DENSITIES=["comfortable","standard","professional"] as const;
export type Density=typeof DENSITIES[number];
export const DENSITY_LABELS:Record<Density,string>={comfortable:"舒適",standard:"標準",professional:"專業"};
export function parseDensity(v:unknown):Density{return v==="comfortable"||v==="professional"?v:"standard";}

/** One local preference controls both reading density and task disclosure. */
export const EXPERIENCE:Record<Density,{label:string;description:string;focusedToday:boolean;defaultHoldingDisplay:"compact"|"detail";advancedResearch:boolean}>={comfortable:{label:"舒適・新手",description:"先看結果、用白話提示，按需展開進階資料。",focusedToday:true,defaultHoldingDisplay:"detail",advancedResearch:false},standard:{label:"標準・日常",description:"保留完整日常總覽，可直接切換重點區段。",focusedToday:false,defaultHoldingDisplay:"compact",advancedResearch:false},professional:{label:"專業・高效率",description:"寬螢幕並行比較，緊湊欄位與進階工具直接可用。",focusedToday:true,defaultHoldingDisplay:"compact",advancedResearch:true}};
export type TodayPanel="assets"|"all"|"priority"|"market"|"allocation";
export function resolveTodayPanel(density:Density,choice:TodayPanel|null,visible:readonly string[]):TodayPanel{if(choice==="assets"||choice==="all"&&density==="standard"||choice&&visible.includes(choice))return choice;return density==="standard"?"all":"assets";}
