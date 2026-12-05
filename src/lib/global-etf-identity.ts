/** Research-only ETF identities. Never used as tradable holdings or ledger markets. */
export type EtfResearchMarket = "TW" | "US" | "JP" | "KR" | "HK" | "unknown";
export type DisclosureRow = {code:string;name:string;shares:number;weightPct:number};
export type ResearchDisclosure = {symbol:string;name:string;issuer:string;asOf:string;kind:"assets"|"pcf";weightBasis?:"issuer_table";stockWeightPct:number;holdings:readonly DisclosureRow[]};
export type TaiwanIdentity = {code:string;market:"TWSE"|"TPEx"};
export type ResearchIdentity = {market:EtfResearchMarket;symbol:string;rawCode:string;basis:"verified_tw"|"issuer_tag"|"unresolved";key:string|null};
const tags:Readonly<Record<string,EtfResearchMarket>>={US:"US",JP:"JP",KS:"KR",HK:"HK"};
export function taiwanIdentityIndex(rows:readonly TaiwanIdentity[]){
 const index=new Map<string,TaiwanIdentity[]>();
 for(const row of rows){const code=row.code.trim().toUpperCase();const list=index.get(code)??[];list.push(row);index.set(code,list);}
 return index;
}
export function resolveDisclosureIdentity(raw:string,index:ReadonlyMap<string,readonly TaiwanIdentity[]>):ResearchIdentity{
 const rawCode=raw.trim().toUpperCase();
 const unresolved:ResearchIdentity={market:"unknown",symbol:rawCode,rawCode,basis:"unresolved",key:null};
 const tw=/^(\d{4,6}[A-Z]?)\s*(?: (?:TW|TT))?$/.exec(rawCode);
 if(tw){const matches=index.get(tw[1]!)??[];if(matches.length===1){const match=matches[0]!;return {market:"TW",symbol:tw[1]!,rawCode,basis:"verified_tw",key:match.market+":"+tw[1]};}return unresolved;}
 const foreign=/^([A-Z0-9][A-Z0-9.\-]{0,30})\s+([A-Z0-9]+)$/.exec(rawCode);
 const market=foreign?tags[foreign[2]!]:undefined;
 // An issuer suffix is a geographic tag, not independent exchange/security verification.
 if(foreign&&market)return {market,symbol:foreign[1]!,rawCode,basis:"issuer_tag",key:null};
 return unresolved;
}
export function analyzeGlobalDisclosure(s:ResearchDisclosure,index:ReadonlyMap<string,readonly TaiwanIdentity[]>){
 if(s.kind!=="assets"||s.weightBasis)return null;
 if(!s.holdings.length||!Number.isFinite(s.stockWeightPct)||s.stockWeightPct<0||s.stockWeightPct>100.000001)return null;
 const seen=new Set<string>(),verified=new Set<string>();
 const rows=s.holdings.map(row=>({...row,identity:resolveDisclosureIdentity(row.code,index)}));
 let total=0,verifiedWeight=0;
 const byMarket=new Map<EtfResearchMarket,{market:EtfResearchMarket;count:number;weightPct:number}>();
 for(const row of rows){
  const id=row.identity;
  if(!id.rawCode||!row.name.trim()||seen.has(id.rawCode)||!Number.isFinite(row.weightPct)||row.weightPct<0||row.weightPct>100||!Number.isFinite(row.shares)||row.shares<0)return null;
  seen.add(id.rawCode);
  if(id.key){if(verified.has(id.key))return null;verified.add(id.key);verifiedWeight+=row.weightPct;}
  total+=row.weightPct;
  const group=byMarket.get(id.market)??{market:id.market,count:0,weightPct:0};
  group.count++;group.weightPct+=row.weightPct;byMarket.set(id.market,group);
 }
 if(total>100.000001||Math.abs(total-s.stockWeightPct)>0.01)return null;
 return {rows,marketWeights:[...byMarket.values()].sort((a,b)=>b.weightPct-a.weightPct),disclosedWeightPct:total,verifiedWeightPct:verifiedWeight,unreportedWeightPct:Math.max(0,100-total)};
}
export function compareVerifiedDisclosure(a:ResearchDisclosure,b:ResearchDisclosure,index:ReadonlyMap<string,readonly TaiwanIdentity[]>){
 if(a.symbol===b.symbol||a.asOf!==b.asOf)return null;
 const left=analyzeGlobalDisclosure(a,index),right=analyzeGlobalDisclosure(b,index);
 if(!left||!right||left.verifiedWeightPct<=0||right.verifiedWeightPct<=0)return null;
 const lookup=new Map(right.rows.filter(row=>row.identity.key&&row.weightPct>0).map(row=>[row.identity.key,row]));
 const shared=left.rows.flatMap(row=>{const match=row.identity.key?lookup.get(row.identity.key):undefined;return match&&row.weightPct>0?[{symbol:row.identity.symbol,name:row.name,leftWeightPct:row.weightPct,rightWeightPct:match.weightPct,overlapWeightPct:Math.min(row.weightPct,match.weightPct)}]:[];}).sort((x,y)=>y.overlapWeightPct-x.overlapWeightPct||x.symbol.localeCompare(y.symbol));
 return {asOf:a.asOf,shared,overlapWeightPct:shared.reduce((n,row)=>n+row.overlapWeightPct,0),leftVerifiedWeightPct:left.verifiedWeightPct,rightVerifiedWeightPct:right.verifiedWeightPct};
}
