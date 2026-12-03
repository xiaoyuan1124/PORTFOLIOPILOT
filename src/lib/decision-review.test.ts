import {describe,it,expect} from "vitest";
import type {AppState,Holding,PortfolioActivity} from "./types";
import {emptyState} from "./demo-data";
import {localDateKey} from "./calc";
import {applyManagedTrade} from "./trade-inventory";
import {buildDecisionReview} from "./decision-review";
const today=localDateKey();
const stock:Holding={id:"s",symbol:"2330",name:"fixture",market:"TW",currency:"TWD",type:"stock",quantity:10,averageCost:100,price:110,sector:"test",account:"A"};
const cash:Holding={id:"c",symbol:"CASH-TWD",name:"cash",market:"TW",currency:"TWD",type:"cash",quantity:1,averageCost:10000,price:10000,sector:"cash",account:"A"};
const base:AppState={...emptyState,holdings:[stock,cash],journal:[{id:"n",symbol:"2330",date:"2000-01-01",title:"earlier thesis",thesis:"test",invalidation:"test"},{id:"later",symbol:"2330",date:today,title:"same day not assumed prior",thesis:"",invalidation:""}]};
function sale(s:AppState,id:string,price:number,fee=0,fxRate=1){return applyManagedTrade(s,{id,date:today,type:"sell",holdingId:"s",cashHoldingId:"c",quantity:1,price,fee,tax:0,fxRate,note:""});}
describe("verified decision review",()=>{
 it("counts profitable, losing and flat sales after fees, includes earlier notes, and leaves state unchanged",()=>{
  const state=sale(sale(sale(base,"win",125,5),"loss",90),"flat",100);
  const before=JSON.stringify(state),r=buildDecisionReview(state,today);
  expect(r).toMatchObject({wins:1,losses:1,flat:1,net:10,avgWin:20,avgLoss:10,payoff:2,profitFactor:2,notesMatched:3,excluded:0});
  expect(r.winRate).toBeCloseTo(100/3);
  expect(r.sales.every(s=>s.notes.length===1&&s.notes[0]?.id==="n")).toBe(true);
  expect(JSON.stringify(state)).toBe(before);
 });
 it("uses sale-date FX for USD net and basis; ratio is native return",()=>{
  const us:AppState={...base,holdings:[{...stock,symbol:"VOO",market:"US",currency:"USD"},{...cash,symbol:"CASH-USD",market:"US",currency:"USD"}]};
  const r=buildDecisionReview(sale(us,"usd",125,5,32),today);
  expect(r.sales[0]).toMatchObject({pnlTwd:640,basisTwd:3200,returnPct:20});
  expect(r.payoff).toBeNull();expect(r.profitFactor).toBeNull();
 });
 it("excludes duplicate IDs, altered realized P&L, ledger-only and future sales",()=>{
  const valid=sale(base,"v",120).activities[0]!;
  const impact=valid.inventoryImpact!;
  if(impact.kind!=="trade")throw Error("expected trade");
  const legacy:PortfolioActivity={...valid,id:"legacy",inventoryImpact:undefined,cashImpact:undefined};
  const bad={...valid,id:"bad",inventoryImpact:{...impact,realizedPnl:999}};
  const future={...valid,id:"future",date:"9999-12-31"};
  const r=buildDecisionReview({...base,activities:[valid,valid,legacy,bad,future]},today);
  expect(r).toMatchObject({sales:[],excluded:5,invalid:4,ledgerOnly:1,net:null,winRate:null});
 });
 it("does not automatically associate ambiguous same-symbol markets or dates after sale",()=>{
  const state=sale(base,"v",120);
  const other={...stock,id:"other",market:"US" as const,currency:"USD" as const};
  expect(buildDecisionReview({...state,holdings:[...state.holdings,other]},today).notesMatched).toBe(0);
  expect(buildDecisionReview(state,today,"9999-01-01").sales).toHaveLength(0);
 });
});
