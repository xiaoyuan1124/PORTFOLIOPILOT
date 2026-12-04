import type {Holding} from "./types";
export type StressScenario={twPct:number;usPct:number;fxPct:number};
export const STRESS_PRESETS=[{label:"市場回檔",twPct:-10,usPct:-10,fxPct:0},{label:"股市重挫",twPct:-30,usPct:-25,fxPct:-5},{label:"台幣升值",twPct:0,usPct:0,fxPct:-10}] as const;
export function calculatePortfolioStress(holdings:readonly Holding[],usdTwd:number,scenario:StressScenario){
 if(!Number.isFinite(usdTwd)||usdTwd<=0||[scenario.twPct,scenario.usPct,scenario.fxPct].some(v=>!Number.isFinite(v)||v< -100||v>100))throw Error("情境或匯率無效");
 const groups={TW:{before:0,after:0},US:{before:0,after:0},TWD:{before:0,after:0},USD:{before:0,after:0}};
 for(const h of holdings){
  if(!Number.isFinite(h.quantity)||h.quantity<=0||!Number.isFinite(h.price)||h.price<0||(h.market==="TW")!==(h.currency==="TWD"))throw Error("持股或幣別資料無效");
  const key=h.type==="cash"?h.currency:h.market;
  const before=h.quantity*h.price*(h.currency==="USD"?usdTwd:1);
  const after=before*(h.type==="cash"?1:1+(h.market==="TW"?scenario.twPct:scenario.usPct)/100)*(h.currency==="USD"?1+scenario.fxPct/100:1);
  groups[key].before+=before;groups[key].after+=after;
 }
 const rows=Object.entries(groups).map(([key,v])=>({key,...v,delta:v.after-v.before}));
 const before=rows.reduce((s,r)=>s+r.before,0),after=rows.reduce((s,r)=>s+r.after,0);
 if(!Number.isFinite(before)||!Number.isFinite(after))throw Error("資產估值超出安全範圍");
 return {before,after,delta:after-before,pct:before>0?(after-before)/before*100:null,rows};
}
