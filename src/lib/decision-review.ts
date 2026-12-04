import type {AppState} from "./types";
import {linkedTradeArithmeticValid} from "./data-integrity";
import {dateKeySchema} from "./schema";
const key=(s:string)=>s.trim().toUpperCase();
export type ReviewSale={id:string;date:string;symbol:string;name:string;market:"TW"|"US";pnlTwd:number;basisTwd:number;returnPct:number;notes:{id:string;date:string;title:string}[]};
export function buildDecisionReview(state:AppState,today:string,from:string|null=null){
 const ids=new Map<string,number>();
 for(const a of state.activities)ids.set(a.id,(ids.get(a.id)??0)+1);
 const markets=new Map<string,Set<string>>();
 const remember=(symbol:string,market:string)=>{const s=key(symbol),m=markets.get(s)??new Set<string>();m.add(market);markets.set(s,m);};
 for(const h of state.holdings)if(h.type!=="cash")remember(h.symbol,h.market);
 for(const a of state.activities){const t=a.inventoryImpact;if(t?.kind==="trade"){const h=t.before??t.after;if(h)remember(h.symbol,h.market);}else if(a.historicalTrade)remember(a.symbol,a.historicalTrade.market);}
 const sales:ReviewSale[]=[];let excluded=0,invalid=0,ledgerOnly=0;
 for(const a of state.activities){
  if(a.type!=="sell")continue;
  if(!dateKeySchema.safeParse(a.date).success||a.date>today){invalid++;excluded++;continue;}
  if(from&&a.date<from)continue;
  const t=a.inventoryImpact;
  if(t?.kind!=="trade"){ledgerOnly++;excluded++;continue;}
  const h=t.before;
  const fx=a.currency==="USD"?a.fxRate:1;
  if(ids.get(a.id)!==1||!h||h.currency!==a.currency||key(h.symbol)!==key(a.symbol)||!linkedTradeArithmeticValid(a)||!Number.isFinite(fx)||fx<=0){invalid++;excluded++;continue;}
  const pnl=t.realizedPnl*fx,basis=a.quantity*h.averageCost*fx,ret=pnl/basis*100;
  if(![pnl,basis,ret].every(Number.isFinite)||basis<=0){invalid++;excluded++;continue;}
  const notes=markets.get(key(h.symbol))?.size===1?state.journal.filter(n=>key(n.symbol)===key(h.symbol)&&dateKeySchema.safeParse(n.date).success&&n.date<a.date).sort((x,y)=>y.date.localeCompare(x.date)).slice(0,3).map(n=>({id:n.id,date:n.date,title:n.title})):[];
  sales.push({id:a.id,date:a.date,symbol:h.symbol,name:h.name,market:h.market,pnlTwd:pnl,basisTwd:basis,returnPct:ret,notes});
 }
 sales.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const wins=sales.filter(s=>s.pnlTwd>1e-8),losses=sales.filter(s=>s.pnlTwd< -1e-8),flat=sales.length-wins.length-losses.length;
 const sum=(rows:ReviewSale[])=>rows.reduce((v,s)=>v+s.pnlTwd,0);
 const grossProfit=sum(wins),grossLoss=-sum(losses),net=sum(sales),avgWin=wins.length?grossProfit/wins.length:null,avgLoss=losses.length?grossLoss/losses.length:null;
 const finite=[grossProfit,grossLoss,net].every(Number.isFinite);
 return {sales,excluded,invalid,ledgerOnly,wins:wins.length,losses:losses.length,flat,winRate:sales.length?wins.length/sales.length*100:null,net:finite&&sales.length?net:null,avgWin:finite?avgWin:null,avgLoss:finite?avgLoss:null,payoff:finite&&avgWin!==null&&avgLoss!==null&&avgLoss>0?avgWin/avgLoss:null,profitFactor:finite&&grossLoss>0?grossProfit/grossLoss:null,notesMatched:sales.filter(s=>s.notes.length).length};
}
