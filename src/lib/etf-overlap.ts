import type {EtfComposition,Holding,Market} from "./types";
import {chooseCurrentEtfCompositions} from "./etf-composition-catalog";
import {etfCompositionSchema} from "./schema";
type Fund={key:string;symbol:string;name:string;market:Market;coverage:number|null;asOf:string|null;sourceName:string|null;weights:Map<string,{name:string;weight:number}>};
const key=(market:Market,symbol:string)=>market+":"+symbol.trim().toUpperCase();
export function heldEtfOverlap(holdings:readonly Holding[],compositions:EtfComposition[],asOf:string){
 const current=new Map(chooseCurrentEtfCompositions(compositions.filter(c=>c.asOf<=asOf)).map(c=>[key(c.etfMarket,c.etfSymbol),c]));
 const funds=new Map<string,Fund>();
 for(const h of holdings){
  if(h.type!=="etf"||h.quantity<=0)continue;
  const id=key(h.market,h.symbol);
  if(funds.has(id))continue;
  const parsed=etfCompositionSchema.safeParse(current.get(id));
  const weights:Fund["weights"]=new Map();
  const c=parsed.success?parsed.data:null;
  if(c)for(const item of c.constituents){const k=key(item.market,item.symbol),old=weights.get(k);weights.set(k,{name:item.name,weight:(old?.weight??0)+item.weightPct});}
  funds.set(id,{key:id,symbol:h.symbol,name:h.name,market:h.market,coverage:c?Math.min(100,[...weights.values()].reduce((s,v)=>s+v.weight,0)):null,asOf:c?.asOf??null,sourceName:c?.sourceName??null,weights});
 }
 const list=[...funds.values()].sort((a,b)=>a.key.localeCompare(b.key));
 return list.map(({weights,...meta})=>({...meta}));
}
export function compareEtfOverlap(a:{key:string},b:{key:string},compositions:EtfComposition[],asOf:string){
 if(a.key===b.key)throw Error("請選擇兩檔不同 ETF");
 const current=new Map(chooseCurrentEtfCompositions(compositions.filter(c=>c.asOf<=asOf)).map(c=>[key(c.etfMarket,c.etfSymbol),c]));
 const one=etfCompositionSchema.safeParse(current.get(a.key)),two=etfCompositionSchema.safeParse(current.get(b.key));
 if(!one.success||!two.success)return null;
 const map=(c:EtfComposition)=>{
  const weights=new Map<string,{name:string;weight:number}>();
  for(const item of c.constituents){const k=key(item.market,item.symbol);weights.set(k,{name:item.name,weight:(weights.get(k)?.weight??0)+item.weightPct});}
  return weights;
 };
 const x=map(one.data),y=map(two.data);
 const coverageA=Math.min(100,[...x.values()].reduce((s,v)=>s+v.weight,0)),coverageB=Math.min(100,[...y.values()].reduce((s,v)=>s+v.weight,0));
 const common=[...x].flatMap(([key,v])=>{const other=y.get(key);return other?[{key,name:v.name,weightA:v.weight,weightB:other.weight,overlap:Math.min(v.weight,other.weight)}]:[];}).sort((a,b)=>b.overlap-a.overlap||a.key.localeCompare(b.key));
 const lower=Math.min(100,common.reduce((s,v)=>s+v.overlap,0));
 return {lower,coverageA,coverageB,complete:coverageA>=100-1e-6&&coverageB>=100-1e-6,common,asOfA:one.data.asOf,asOfB:two.data.asOf,sourceA:one.data.sourceName,sourceB:two.data.sourceName};
}
