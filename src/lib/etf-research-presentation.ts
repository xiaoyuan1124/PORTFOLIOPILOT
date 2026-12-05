import type {Density} from "./app-density";
import type {EtfDirectoryEntry} from "./research-priority";
export function etfResearchPresentation(density:Density){
 switch(density){
  case "comfortable":return {initialFocus:"etf-constituent-list",initialRows:5,description:"先看主要成分，再選擇需要的進階研究。"};
  case "professional":return {initialFocus:"all",initialRows:20,description:"預設較多成分及完整研究區段。"};
  default:return {initialFocus:"all",initialRows:10,description:"保留完整總覽與適量成分。"};
 }
}
export function filterEtfDirectory(entries:readonly EtfDirectoryEntry[],query:string,selectedKey:string){
 const needle=query.trim().toUpperCase();
 const matches=entries.filter(e=>!needle||[e.symbol,e.name,e.key,e.venue??""].some(v=>v.toUpperCase().includes(needle)));
 // Keep the selected option valid while searching; never implicitly switch a security.
 const selected=entries.find(e=>e.key===selectedKey);
 return {matches,options:selected&&!matches.some(e=>e.key===selected.key)?[selected,...matches]:matches};
}
