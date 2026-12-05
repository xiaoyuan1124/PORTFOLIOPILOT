/** Local-only, validated view preferences. Never financial state or a cached quote. */
export const RESEARCH_SESSION_KEYS={stock:"portfoliopilot:research-stock:v1",etf:"portfoliopilot:research-etf:v1"} as const;
export const STOCK_SECTIONS=["all","overview","financial","flow","events"] as const;
export type StockSection=typeof STOCK_SECTIONS[number];
export const ETF_SECTIONS=["all","etf-constituent-list","etf-change-panel","etf-contribution-panel","etf-sector-panel","etf-history-price","etf-analysis-panel"] as const;
export type EtfSection=typeof ETF_SECTIONS[number];
export type StockSession={key:string;section:StockSection};
export type EtfSession={key:string;section:EtfSection;query:string};
function object(v:unknown):Record<string,unknown>{return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};}
export function stockSection(v:unknown,workbench=false):StockSection{
 return typeof v==="string"&&STOCK_SECTIONS.includes(v as StockSection)&&!(workbench&&v==="all")?v as StockSection:workbench?"overview":"all";
}
export function etfSection(v:unknown):EtfSection{return typeof v==="string"&&ETF_SECTIONS.includes(v as EtfSection)?v as EtfSection:"all";}
export function parseStockSession(raw:unknown):StockSession|null{const v=object(raw);return typeof v.key==="string"&&/^(TWSE|TPEx):[A-Z0-9]{1,12}$/.test(v.key)?{key:v.key,section:stockSection(v.section)}:null;}
export function parseEtfSession(raw:unknown):EtfSession|null{const v=object(raw);return typeof v.key==="string"&&/^(TW|US):[A-Z0-9][A-Z0-9.-]{0,14}$/.test(v.key)?{key:v.key,section:etfSection(v.section),query:typeof v.query==="string"?v.query.slice(0,120):""}:null;}
export function readResearchSession<T>(key:string,parse:(raw:unknown)=>T):T{try{return parse(JSON.parse(localStorage.getItem(key)??"null"));}catch{return parse(null);}}
export function writeResearchSession(key:string,value:StockSession|EtfSession|null){try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);}catch{/* optional local appearance preference */}}
