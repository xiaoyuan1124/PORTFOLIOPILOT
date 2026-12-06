import type {Holding} from "./types";
import type {TwQuoteCache} from "./market-data";
import type {DailyHoldingDriver} from "./daily-drivers";

type Venue="TWSE"|"TPEx";
export type HomeDailyMove={key:string;name:string;symbol:string;market:Holding["market"];venue:Venue|null;change:number|null;pct:number|null;date:string|null};
const code=(value:string)=>value.trim().toUpperCase();
/** Presentation only: account-level quantities and contribution calculations remain untouched.
 * A manual Taiwan position can share a venue only if the official catalogue
 * identifies exactly one venue. Never merge contradictory venues or markets.
 */
export function homeDailyMoves(holdings:readonly Holding[],rows:readonly DailyHoldingDriver[],quotes:TwQuoteCache|null):HomeDailyMove[]{
 const matched=new Map(rows.map(row=>[row.holdingId,row]));
 const venues=new Map<string,Set<Venue>>();
 const quoteCounts=new Map<string,number>();
 for(const q of quotes?.quotes??[]){
  const symbol=code(q.code),key=q.market+":"+symbol;
  const set=venues.get(symbol)??new Set<Venue>();set.add(q.market);venues.set(symbol,set);
  quoteCounts.set(key,(quoteCounts.get(key)??0)+1);
 }
 const unique=new Map<string,HomeDailyMove>();
 const conflicted=new Set<string>();
 for(const h of holdings){
  if(h.type==="cash"||!Number.isFinite(h.quantity)||h.quantity<=0)continue;
  const symbol=code(h.symbol);
  if(!symbol)continue;
  const row=h.market==="TW"?matched.get(h.id):undefined;
  const official=venues.get(symbol);
  const explicit=h.priceSource==="TWSE"||h.priceSource==="TPEx"?h.priceSource:null;
  const venue=h.market==="TW"?(explicit??row?.venue??(official?.size===1?[...official][0]!:null)):null;
  const key=h.market+":"+(venue??"unknown")+":"+symbol;
  const valid=!!row&&row.venue===venue&&code(row.symbol)===symbol&&quoteCounts.get(row.venue+":"+symbol)===1&&Number.isFinite(row.change)&&Number.isFinite(row.changePct);
  const next:HomeDailyMove={key,name:h.name,symbol,market:h.market,venue,change:valid?row.change:null,pct:valid?row.changePct:null,date:valid?row.date:null};
  const previous=unique.get(key);
  if(!previous){unique.set(key,next);continue;}
  if(previous.pct!==null&&next.pct!==null&&(previous.pct!==next.pct||previous.change!==next.change||previous.date!==next.date)){
   conflicted.add(key);
   unique.set(key,{...previous,change:null,pct:null,date:null});
  }else if(!conflicted.has(key)&&previous.pct===null&&next.pct!==null)unique.set(key,next);
 }
 return [...unique.values()].sort((a,b)=>Number(a.pct===null)-Number(b.pct===null)||Math.abs(b.pct??0)-Math.abs(a.pct??0)||a.symbol.localeCompare(b.symbol)||a.key.localeCompare(b.key));
}
