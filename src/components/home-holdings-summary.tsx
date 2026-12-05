"use client";
import {useState} from "react";
import type {AppState} from "@/lib/types";
import {topHoldings} from "@/lib/calc";
import type {PortfolioRiskResult} from "@/lib/portfolio-risk";
import {money,percent} from "@/lib/utils";
import {positionProfit,taiwanPnlClass} from "@/lib/position-profit";
import {Card,CardContent,Modal,EmptyState} from "./ui";
import {QuickTradeForm} from "./quick-trade-form";

export function HomeHoldingsSummary({state,risk,hidden=false,onOpen,onResearch,onChange}:{state:AppState;risk:PortfolioRiskResult;hidden?:boolean;onOpen:()=>void;onResearch?:(section:"portfolio"|"research",key?:string,type?:"stock"|"etf")=>void;onChange:(state:AppState)=>boolean}){
 const [trade,setTrade]=useState<"buy"|"sell"|null>(null);
 const positions=topHoldings(state.holdings.filter(h=>h.quantity>0),state.usdTwd,5);
 const count=state.holdings.filter(h=>h.type!=="cash"&&h.quantity>0).length;
 if(hidden)return <Card><CardContent className="p-3 text-sm pp-readable-muted">持倉已隱藏</CardContent></Card>;
 return <Card className="min-w-0 pp-home-holdings" data-testid="home-holdings-summary"><CardContent className="space-y-2 p-3 sm:p-4">
  <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">我的持倉</h2><button type="button" onClick={onOpen} className="min-h-11 text-xs underline underline-offset-2">全部 {count} 筆持倉</button></div>
  <div className="grid grid-cols-2 gap-2" data-testid="home-trade-actions">{(["buy","sell"] as const).map(type=><Modal key={type} title={type==="buy"?"買進記帳":"賣出記帳"} open={trade===type} onOpenChange={open=>setTrade(open?type:null)} trigger={<button type="button" disabled={type==="sell"&&!count} className={"min-h-11 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-40 "+(type==="buy"?"bg-[#a63d40]":"bg-[#28734e]")}>{type==="buy"?"買進記帳":"賣出記帳"}</button>}><QuickTradeForm state={state} type={type} onChange={onChange} onDone={()=>setTrade(null)}/></Modal>)}</div>
  {positions.length?<><div className="pp-home-holding-row border-b border-current/10 py-1 text-xs pp-readable-muted"><span>標的／股數</span><span className="text-right">市值／占比</span><span className="text-right">未實現報酬</span></div><div className="divide-y divide-current/10">{positions.map(({holding:h,value})=>{
   const profit=positionProfit(h,state.usdTwd),venue=h.priceSource;
   return <button type="button" key={h.id} onClick={()=>h.market==="TW"&&(venue==="TWSE"||venue==="TPEx")&&onResearch?onResearch("research",venue+":"+h.symbol,h.type==="etf"?"etf":"stock"):onOpen()} className="pp-home-holding-row w-full min-h-11 py-2 text-left"><span className="min-w-0"><strong className="block truncate text-sm">{h.symbol} {h.name}</strong><span className="block truncate text-xs pp-readable-muted">{h.quantity.toLocaleString("zh-TW")} 股{h.account?" · "+h.account:""}</span></span><span className="text-right text-xs tabular-nums">{h.price>0&&Number.isFinite(value)?money(value):"—"}<span className="block pp-readable-muted">{h.price>0&&Number.isFinite(value)&&risk.portfolioValueTwd>0?(value/risk.portfolioValueTwd*100).toFixed(1)+"%":"—"}</span></span><span className={"text-right text-xs font-semibold tabular-nums "+(profit?taiwanPnlClass(profit.pct):"")}>{profit?percent(profit.pct):"—"}</span></button>;
  })}</div></>:<EmptyState compact title="尚無持股" description="使用上方買進記帳開始，或前往資產匯入既有庫存。"/>}
  {count>5&&<p className="text-xs pp-readable-muted">顯示市值前 5 筆。</p>}
  {risk.investedValueTwd>0&&<details className="border-t border-current/10"><summary className="min-h-11 flex items-center cursor-pointer text-sm font-medium">實際公司曝險 · 已知覆蓋 {risk.riskCoveragePct.toFixed(1)}%</summary><div className="space-y-2 pb-2">{risk.companyExposures.slice(0,5).map(x=><div key={x.market+":"+x.symbol}><div className="flex justify-between gap-2 text-xs"><span className="min-w-0 truncate">{x.symbol} {x.name}</span><strong className="tabular-nums">{x.portfolioPct.toFixed(1)}%</strong></div><div className="mt-1 flex h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"><div className="pp-exposure-bar bg-[#456b58]" style={{width:Math.max(0,Math.min(100,risk.portfolioValueTwd>0?x.directValueTwd/risk.portfolioValueTwd*100:0))+"%"}}/><div className="pp-exposure-bar bg-[#7998b5]" style={{width:Math.max(0,Math.min(100,risk.portfolioValueTwd>0?x.implicitValueTwd/risk.portfolioValueTwd*100:0))+"%"}}/></div></div>)}<p className="text-xs pp-readable-muted">直接持股（深色）／ETF 間接持股（藍色）；未解析 ETF 占總資產 {risk.unresolvedEtfPct.toFixed(1)}%，不猜測缺失成分。</p></div></details>}
 </CardContent></Card>;
}
