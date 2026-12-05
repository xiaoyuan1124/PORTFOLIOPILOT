import type {Density} from "./app-density";
/** The primary constituent list, disclosures and source boundaries stay fixed. */
export const ETF_CARD_ORDER_KEY="portfoliopilot:etf-card-order:v1";
export const ETF_RESEARCH_CARDS=[
 {key:"change",label:"持股異動"},{key:"contribution",label:"當日貢獻"},{key:"sector",label:"產業權重"},{key:"analysis",label:"績效與風險分析"}
] as const;
export type EtfResearchCard=typeof ETF_RESEARCH_CARDS[number]["key"];
export function normalizeEtfCardOrder(value:unknown):EtfResearchCard[]{
 const order:EtfResearchCard[]=[];
 if(Array.isArray(value))for(const item of value){const key=ETF_RESEARCH_CARDS.find(c=>c.key===item)?.key;if(key&&!order.includes(key))order.push(key);}
 return [...order,...ETF_RESEARCH_CARDS.map(c=>c.key).filter(key=>!order.includes(key))];
}
export function parseEtfCardOrder(raw:string|null):EtfResearchCard[]{try{return normalizeEtfCardOrder(JSON.parse(raw??"null"));}catch{return normalizeEtfCardOrder(null);}}
export function etfCardOrder(density:Density,saved:unknown):EtfResearchCard[]{return normalizeEtfCardOrder(density==="professional"?saved:null);}
export function moveEtfCard(order:unknown,key:EtfResearchCard,offset:-1|1):EtfResearchCard[]{
 const next=normalizeEtfCardOrder(order),index=next.indexOf(key),target=index+offset;
 if(index<0||target<0||target>=next.length)return next;
 [next[index],next[target]]=[next[target]!,next[index]!];return next;
}
