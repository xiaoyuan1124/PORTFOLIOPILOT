import type {EtfComposition} from "./types";
import {validDate} from "./stock-decision";
export type OverlapRow={identity:string|null;name:string;weightPct:number};
export type OverlapSnapshot={key:string;date:string;source:string;url:string;rows:OverlapRow[]};
type Disclosure={symbol:string;asOf:string;kind:"assets"|"pcf";weightBasis?:string;issuer:string;url:string;holdings:readonly {code:string;name:string;weightPct:number}[]};
type QuoteIdentity={code:string;market:string;name:string};
const symbol=(s:string)=>s.trim().toUpperCase();
const name=(s:string)=>s.normalize("NFKC").replace(/\s+/g,"").toUpperCase();
/** Only explicit market suffixes, or unambiguous matching Taiwan name+code in verified quotes. */
export function disclosureIdentity(code:string,label:string,quotes:readonly QuoteIdentity[]):string|null{
 const s=symbol(code),m=s.match(/^([A-Z0-9][A-Z0-9.-]{0,19})\s+(US|JP|HK|KS|KQ|TT|TW|LN|GR|FP|CH|AU|SP|CN)$/);
 if(m)return (m[2]==="TT"?"TW":m[2])+":"+m[1];
 if(!/^\d{4,6}$/.test(s))return null;
 const q=quotes.filter(x=>symbol(x.code)===s&&(x.market==="TWSE"||x.market==="TPEx"));
 return q.length===1&&name(q[0]!.name)===name(label)?"TW:"+s:null;
}
export function comparableSnapshots(compositions:readonly EtfComposition[],disclosures:readonly Disclosure[],quotes:readonly QuoteIdentity[],today:string):OverlapSnapshot[]{
 const map=new Map<string,OverlapSnapshot>();
 function add(s:OverlapSnapshot){if(!validDate(s.date)||s.date>today||!s.rows.length||s.rows.some(r=>!Number.isFinite(r.weightPct)||r.weightPct<0||r.weightPct>100)||s.rows.reduce((n,r)=>n+r.weightPct,0)>100.5)return;const old=map.get(s.key);if(!old||s.date>old.date)map.set(s.key,s);}
 // Prefer official normalized market identities on identical dates. No manual imports or PCF.
 for(const c of compositions){if(c.sourceType!=="official_issuer"&&c.sourceType!=="official_exchange")continue;add({key:c.etfMarket+":"+symbol(c.etfSymbol),date:c.asOf,source:c.sourceName,url:c.sourceUrl,rows:c.constituents.map(r=>({identity:/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol(r.symbol))?r.market+":"+symbol(r.symbol):null,name:r.name,weightPct:r.weightPct}))});}
 for(const d of disclosures){if(d.kind!=="assets"||d.weightBasis==="issuer_table")continue;add({key:"TW:"+symbol(d.symbol),date:d.asOf,source:d.issuer,url:d.url,rows:d.holdings.map(r=>({identity:disclosureIdentity(r.code,r.name,quotes),name:r.name,weightPct:r.weightPct}))});}
 return [...map.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
function coverage(s:OverlapSnapshot){
 const counts=new Map<string,number>();for(const r of s.rows)if(r.identity)counts.set(r.identity,(counts.get(r.identity)??0)+1);
 const rows=s.rows.filter(r=>r.identity&&counts.get(r.identity)===1&&r.weightPct>0);
 const disclosed=s.rows.reduce((n,r)=>n+r.weightPct,0),matched=rows.reduce((n,r)=>n+r.weightPct,0);
 return {rows,disclosed,matched,unresolved:Math.max(0,disclosed-matched),unreported:Math.max(0,100-disclosed)};
}
export function compareEtfSnapshots(a:OverlapSnapshot,b:OverlapSnapshot){
 const left=coverage(a),right=coverage(b),lookup=new Map(right.rows.map(r=>[r.identity,r]));
 const shared=left.rows.flatMap(r=>{const t=lookup.get(r.identity);return t?[{identity:r.identity!,name:r.name,left:r.weightPct,right:t.weightPct,common:Math.min(r.weightPct,t.weightPct)}]:[];}).sort((x,y)=>y.common-x.common||x.identity.localeCompare(y.identity));
 return {left,right,shared,overlap:shared.reduce((n,r)=>n+r.common,0),sameDate:a.date===b.date,comparable:left.rows.length>0&&right.rows.length>0};
}
