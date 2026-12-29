import type {Density} from "./app-density";
import type {EtfDirectoryEntry} from "./research-priority";
export function etfResearchPresentation(density:Density){
 switch(density){
  case "comfortable":return {initialFocus:"etf-constituent-list",initialRows:5,description:"先看主要成分，再選擇需要的進階研究。"};
  case "professional":return {initialFocus:"all",initialRows:20,description:"預設較多成分及完整研究區段。"};
  default:return {initialFocus:"all",initialRows:10,description:"保留完整總覽與適量成分。"};
 }
}
export type EtfDirectoryFilter="all"|"held"|"watched"|"verified"|"unverified";
export function filterEtfDirectory(entries:readonly EtfDirectoryEntry[],query:string,selectedKey:string,filter:EtfDirectoryFilter="all"){
 const needle=query.trim().toUpperCase();
 const verified=(e:EtfDirectoryEntry)=>!e.ambiguous&&!!(e.hasComposition||e.disclosureKind);
 const matches=entries.filter(e=>(filter==="all"||filter==="held"&&e.held||filter==="watched"&&e.watched||filter==="verified"&&verified(e)||filter==="unverified"&&!verified(e))&&(!needle||[e.symbol,e.name,e.key,e.venue??""].some(v=>v.toUpperCase().includes(needle))));
 // Keep the selected option valid while searching; never implicitly switch a security.
 const selected=entries.find(e=>e.key===selectedKey);
 return {matches,options:selected&&!matches.some(e=>e.key===selected.key)?[selected,...matches]:matches};
}

export const ETF_RESEARCH_DEFAULT_KEY="portfoliopilot:etf-research-default:v1";
export const ETF_RESEARCH_SECTIONS=[
 {key:"all",label:"總覽"},{key:"etf-constituent-list",label:"成分股"},{key:"etf-change-panel",label:"持股異動"},{key:"etf-contribution-panel",label:"當日貢獻"},{key:"etf-sector-panel",label:"產業"},{key:"etf-history-price",label:"績效"},{key:"etf-analysis-panel",label:"風險分析"}
] as const;
export type EtfResearchSection=typeof ETF_RESEARCH_SECTIONS[number]["key"];
export function parseEtfResearchDefault(value:unknown):EtfResearchSection|null{
 return ETF_RESEARCH_SECTIONS.find(section=>section.key===value)?.key??null;
}
export function preferredEtfResearchSection(density:Density,saved:unknown):string{
 return (density==="professional"?parseEtfResearchDefault(saved):null)??etfResearchPresentation(density).initialFocus;
}
export function availableEtfResearchSection(requested:string,hasComposition:boolean,hasQuotes:boolean):string{
 if(!parseEtfResearchDefault(requested))return "all";
 if(!hasComposition&&requested!=="etf-constituent-list")return "all";
 if(!hasQuotes&&(requested==="etf-history-price"||requested==="etf-analysis-panel"))return "all";
 return requested;
}
