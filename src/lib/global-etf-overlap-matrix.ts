import {analyzeGlobalDisclosure,compareVerifiedDisclosure,type ResearchDisclosure,type TaiwanIdentity} from "./global-etf-identity";
export const MAX_MATRIX_FUNDS=6;
const norm=(symbol:string)=>symbol.trim().toUpperCase();
export function sameDateMatrixCandidates(history:readonly ResearchDisclosure[],asOf:string,index:ReadonlyMap<string,readonly TaiwanIdentity[]>){
 const day=history.filter(s=>s.asOf===asOf);
 const counts=new Map<string,number>();
 for(const s of day)counts.set(norm(s.symbol),(counts.get(norm(s.symbol))??0)+1);
 return day.flatMap(s=>{
  if(!norm(s.symbol)||counts.get(norm(s.symbol))!==1)return [];
  const analysis=analyzeGlobalDisclosure(s,index);
  return analysis&&analysis.verifiedWeightPct>0?[{snapshot:s,symbol:norm(s.symbol),verifiedWeightPct:analysis.verifiedWeightPct}]:[];
 }).sort((a,b)=>a.symbol.localeCompare(b.symbol));
}
export function buildEtfOverlapMatrix(funds:readonly ResearchDisclosure[],index:ReadonlyMap<string,readonly TaiwanIdentity[]>){
 if(funds.length<2||funds.length>MAX_MATRIX_FUNDS||new Set(funds.map(s=>norm(s.symbol))).size!==funds.length||funds.some(s=>!norm(s.symbol)||s.asOf!==funds[0]?.asOf))return null;
 const analyses=funds.map(s=>analyzeGlobalDisclosure(s,index));
 if(analyses.some(a=>!a||a.verifiedWeightPct<=0))return null;
 const pairs=funds.flatMap((left,i)=>funds.slice(i+1).flatMap(right=>{
  const comparison=compareVerifiedDisclosure(left,right,index);
  return comparison?[{left:norm(left.symbol),right:norm(right.symbol),...comparison}]:[];
 }));
 if(pairs.length!==funds.length*(funds.length-1)/2)return null;
 const cells=funds.map(left=>funds.map(right=>{
  const a=norm(left.symbol),b=norm(right.symbol);
  if(a===b)return null;
  return pairs.find(p=>(p.left===a&&p.right===b)||(p.left===b&&p.right===a))??null;
 }));
 return {asOf:funds[0]!.asOf,funds:funds.map((s,i)=>({symbol:norm(s.symbol),name:s.name,verifiedWeightPct:analyses[i]!.verifiedWeightPct})),cells,pairs:[...pairs].sort((a,b)=>b.overlapWeightPct-a.overlapWeightPct||a.left.localeCompare(b.left)||a.right.localeCompare(b.right))};
}
