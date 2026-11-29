import type {Holding,WatchlistItem,EtfComposition} from "./types";
import type {TwQuoteCache} from "./market-data";
import {resolveHeldTwSecurityKeys,twSecurityKey,type TwVenue} from "./research-holdings";
export function holdingCost(holdings:readonly Holding[],symbol:string,market:"TW"|"US",venue?:TwVenue,identities:readonly {market:TwVenue;code:string}[]=[]){
 const code=symbol.trim().toUpperCase();
 const rows=holdings.filter(h=>h.market===market&&h.type!=="cash"&&h.symbol.trim().toUpperCase()===code&&h.quantity>0&&Number.isFinite(h.quantity));
 const matching=rows.filter(h=>market==="US"||!venue||resolveHeldTwSecurityKeys([h],[...identities]).has(twSecurityKey(venue,code)));
 if(!matching.length)return null;
 const currencies=new Set(matching.map(h=>h.currency));
 const quantity=matching.reduce((s,h)=>s+h.quantity,0);
 const valid=currencies.size===1&&matching.every(h=>Number.isFinite(h.averageCost)&&h.averageCost>=0)&&Number.isFinite(quantity)&&quantity>0;
 const total=valid?matching.reduce((s,h)=>s+h.quantity*h.averageCost,0):null;
 return {quantity,averageCost:total===null||!Number.isFinite(total)?null:total/quantity,currency:currencies.size===1?matching[0]!.currency:null};
}
export type EtfDirectoryEntry={key:string;market:"TW"|"US";symbol:string;name:string;venue:TwVenue|null;held:boolean;watched:boolean;hasComposition:boolean};
export function etfDirectory(holdings:readonly Holding[],watchlist:readonly WatchlistItem[],compositions:readonly EtfComposition[],quotes:TwQuoteCache|null){
 const map=new Map<string,EtfDirectoryEntry>();
 const venues=new Map<string,Set<TwVenue>>();
 for(const q of quotes?.quotes??[]){if(!/^00[0-9A-Z]{2,4}$/i.test(q.code))continue;const code=q.code.toUpperCase(),v=venues.get(code)??new Set<TwVenue>();v.add(q.market);venues.set(code,v);}
 function add(market:"TW"|"US",symbol:string,name:string,venue:TwVenue|null,flags:Partial<Pick<EtfDirectoryEntry,"held"|"watched"|"hasComposition">>={}){
  const code=symbol.trim().toUpperCase(),key=market+":"+code;
  if(!code)return;
  const old=map.get(key);
  const next:EtfDirectoryEntry={key,market,symbol:code,name:name||old?.name||code,venue:market==="TW"&&venues.get(code)?.size===1?[...venues.get(code)!][0]!:market==="TW"?venue??old?.venue??null:null,held:!!(old?.held||flags.held),watched:!!(old?.watched||flags.watched),hasComposition:!!(old?.hasComposition||flags.hasComposition)};
  if(market==="TW"&&venues.get(code)?.size===2)next.venue=null;
  map.set(key,next);
 }
 for(const q of quotes?.quotes??[])if(/^00[0-9A-Z]{2,4}$/i.test(q.code))add("TW",q.code,q.name,q.market);
 for(const c of compositions)add(c.etfMarket,c.etfSymbol,c.etfName,null,{hasComposition:true});
 for(const w of watchlist)if(w.type==="etf")add("TW",w.symbol,w.name,w.venue,{watched:true});
 for(const h of holdings)if(h.type==="etf"&&h.quantity>0)add(h.market,h.symbol,h.name,h.priceSource==="TWSE"||h.priceSource==="TPEx"?h.priceSource:null,{held:true});
 return [...map.values()].sort((a,b)=>Number(b.held)-Number(a.held)||Number(b.watched)-Number(a.watched)||a.symbol.localeCompare(b.symbol));
}
