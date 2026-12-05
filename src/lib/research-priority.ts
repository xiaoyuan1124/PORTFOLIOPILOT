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
export type EtfDirectoryEntry={key:string;market:"TW"|"US";symbol:string;name:string;venue:TwVenue|null;ambiguous:boolean;held:boolean;watched:boolean;hasComposition:boolean;disclosureKind?:"assets"|"pcf"};
export function etfDirectory(holdings:readonly Holding[],watchlist:readonly WatchlistItem[],compositions:readonly EtfComposition[],quotes:TwQuoteCache|null,disclosures:readonly {symbol:string;name:string;kind:"assets"|"pcf";asOf:string}[]=[]){
 const map=new Map<string,EtfDirectoryEntry>();
 const venues=new Map<string,Set<TwVenue>>();
 function recordVenue(symbol:string,venue:TwVenue){const code=symbol.trim().toUpperCase();if(!code)return;const v=venues.get(code)??new Set<TwVenue>();v.add(venue);venues.set(code,v);}
 for(const q of quotes?.quotes??[])if(/^00[0-9A-Z]{2,4}$/i.test(q.code))recordVenue(q.code,q.market);
 for(const w of watchlist)if(w.type==="etf")recordVenue(w.symbol,w.venue);
 for(const h of holdings)if(h.market==="TW"&&h.type==="etf"&&h.quantity>0&&(h.priceSource==="TWSE"||h.priceSource==="TPEx"))recordVenue(h.symbol,h.priceSource);
 function add(market:"TW"|"US",symbol:string,name:string,venue:TwVenue|null,flags:Partial<Pick<EtfDirectoryEntry,"held"|"watched"|"hasComposition">>={}){
  const code=symbol.trim().toUpperCase(),key=market+":"+code;
  if(!code)return;
  const old=map.get(key);
  const next:EtfDirectoryEntry={key,market,symbol:code,name:name||old?.name||code,venue:market==="TW"&&venues.get(code)?.size===1?[...venues.get(code)!][0]!:market==="TW"?venue??old?.venue??null:null,ambiguous:market==="TW"&&(venues.get(code)?.size??0)>1,held:!!(old?.held||flags.held),watched:!!(old?.watched||flags.watched),hasComposition:!!(old?.hasComposition||flags.hasComposition)};
  if(next.ambiguous){next.venue=null;next.hasComposition=false;}
  map.set(key,next);
 }
 for(const q of quotes?.quotes??[])if(/^00[0-9A-Z]{2,4}$/i.test(q.code))add("TW",q.code,q.name,q.market);
 for(const c of compositions)add(c.etfMarket,c.etfSymbol,c.etfName,null,{hasComposition:true});
 for(const w of watchlist)if(w.type==="etf")add("TW",w.symbol,w.name,w.venue,{watched:true});
 for(const h of holdings)if(h.type==="etf"&&h.quantity>0)add(h.market,h.symbol,h.name,h.priceSource==="TWSE"||h.priceSource==="TPEx"?h.priceSource:null,{held:true});
 for(const d of [...disclosures].sort((a,b)=>b.asOf.localeCompare(a.asOf))){const key="TW:"+d.symbol.trim().toUpperCase();if(map.get(key)?.disclosureKind)continue;add("TW",d.symbol,d.name,null);const entry=map.get(key);if(entry&&!entry.ambiguous)entry.disclosureKind=d.kind;}

 return [...map.values()].sort((a,b)=>Number(b.held)-Number(a.held)||Number(b.watched)-Number(a.watched)||a.symbol.localeCompare(b.symbol));
}

export function resolveRequestedEtf(entries:readonly EtfDirectoryEntry[],key:string|undefined){
 if(!key)return undefined;
 const parts=key.trim().toUpperCase().split(":");
 if(parts.length>2||!parts.at(-1))return "";
 const prefix=parts.length===2?parts[0]:null,code=parts.at(-1);
 if(prefix!==null&&prefix!=="TWSE"&&prefix!=="TPEX"&&prefix!=="TW"&&prefix!=="US")return "";
 const matches=entries.filter(e=>!e.ambiguous&&e.symbol===code&&(prefix===null||(prefix==="TWSE"?e.venue==="TWSE":prefix==="TPEX"?e.venue==="TPEx":e.market===prefix)));
 return matches.length===1?matches[0]!.key:"";
}

export type EtfDirectoryFilter="all"|"available"|"held"|"missing";
export function filterEtfDirectory(entries:readonly EtfDirectoryEntry[],query:string,filter:EtfDirectoryFilter){
 const words=query.trim().toUpperCase().split(/\s+/).filter(Boolean);
 return entries.filter(entry=>{
  const available=!entry.ambiguous&&(entry.hasComposition||!!entry.disclosureKind);
  if((filter==="available"&&!available)||(filter==="missing"&&available)||(filter==="held"&&!entry.held))return false;
  const text=(entry.symbol+" "+entry.name+" "+entry.market+" "+(entry.venue??"")).toUpperCase();
  return words.every(word=>text.includes(word));
 });
}
