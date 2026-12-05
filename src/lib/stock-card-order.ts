import type {Density} from "./app-density";
/** Visual order only: quote, trade, cost, decision and source warnings are never removed. */
export const STOCK_CARD_ORDER_KEY="portfoliopilot:stock-card-order:v1";
export const STOCK_RESEARCH_CARDS=[
 {key:"valuation",label:"市場與估值"},{key:"revenue",label:"最新月營收"},{key:"revenueHistory",label:"最近 3 個月營收 YoY"},{key:"margin",label:"最近 3 季單季毛利率"},{key:"institutional",label:"法人最近 10 個交易日"},{key:"scanner",label:"四關 Scanner"}
] as const;
export type StockResearchCard=typeof STOCK_RESEARCH_CARDS[number]["key"];
export function normalizeStockCardOrder(value:unknown):StockResearchCard[]{
 const order:StockResearchCard[]=[];
 if(Array.isArray(value))for(const item of value){const key=STOCK_RESEARCH_CARDS.find(c=>c.key===item)?.key;if(key&&!order.includes(key))order.push(key);}
 return [...order,...STOCK_RESEARCH_CARDS.map(c=>c.key).filter(key=>!order.includes(key))];
}
export function parseStockCardOrder(raw:string|null):StockResearchCard[]{try{return normalizeStockCardOrder(JSON.parse(raw??"null"));}catch{return normalizeStockCardOrder(null);}}
export function stockCardOrder(density:Density,saved:unknown):StockResearchCard[]{return normalizeStockCardOrder(density==="professional"?saved:null);}
export function moveStockCard(order:unknown,key:StockResearchCard,offset:-1|1):StockResearchCard[]{
 const next=normalizeStockCardOrder(order),index=next.indexOf(key),target=index+offset;
 if(index<0||target<0||target>=next.length)return next;
 [next[index],next[target]]=[next[target]!,next[index]!];
 return next;
}
