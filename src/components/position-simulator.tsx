"use client";
import {useState} from "react";
import type {AppState} from "@/lib/types";
import {simulatePosition} from "@/lib/position-simulation";
import {money} from "@/lib/utils";
import {accountName} from "@/lib/local-data";
import {Card,CardContent} from "./ui";
export function PositionSimulator({state}:{state:AppState}){
 const positions=state.holdings.filter(h=>h.type!=="cash"&&h.quantity>0);
 const [id,setId]=useState(""),[type,setType]=useState<"buy"|"sell">("buy"),[quantity,setQuantity]=useState(""),[price,setPrice]=useState(""),[fee,setFee]=useState(""),[tax,setTax]=useState(""),[funding,setFunding]=useState("");
 const selected=positions.find(h=>h.id===id);
 let result:ReturnType<typeof simulatePosition>|null=null,error="";
 if(selected&&quantity&&price){try{result=simulatePosition(state,{holdingId:id,type,quantity:Number(quantity),price:Number(price),fee:Number(fee),tax:Number(tax),funding:type==="buy"?Number(funding):0});}catch(e){error=e instanceof Error?e.message:"無法試算";}}
 const sectors=result?[...new Set([...result.before.sectorExposures.map(x=>x.key),...result.after.sectorExposures.map(x=>x.key)])].map(key=>({key,old:result!.before.sectorExposures.find(x=>x.key===key)?.portfolioPct??0,next:result!.after.sectorExposures.find(x=>x.key===key)?.portfolioPct??0})).sort((a,b)=>b.next-a.next).slice(0,6):[];
 return <Card data-testid="position-simulator"><CardContent className="space-y-2"><h2 className="text-base font-semibold">倉位模擬</h2><p className="text-xs pp-readable-muted">試算既有部位加減碼、費稅與假設入金，不會記帳或下單。資產仍按目前價格估值，非預測報酬。</p>
 {!positions.length?<p className="text-xs pp-readable-muted">建立持股後即可模擬。</p>:<><div role="group" aria-label="模擬方向" className="grid grid-cols-2 gap-1">{(["buy","sell"] as const).map(v=><button key={v} type="button" aria-pressed={type===v} onClick={()=>setType(v)} className={"min-h-11 rounded-lg border border-current/10 text-sm "+(type===v?"bg-black/8 dark:bg-white/10":"")}>{v==="buy"?"加碼":"減碼"}</button>)}</div><label className="block text-xs">模擬標的<select className="field mt-1" value={id} onChange={e=>{setId(e.target.value);setPrice("");setQuantity("");setFunding("");}}><option value="">選擇持股</option>{positions.map(h=><option key={h.id} value={h.id}>{h.symbol} {h.name} · {accountName(h.account)}</option>)}</select></label>
 <div className="grid grid-cols-2 gap-2">{[{label:"模擬股數",value:quantity,change:setQuantity},{label:"假設成交價",value:price,change:setPrice},{label:"手續費",value:fee,change:setFee},{label:"交易稅",value:tax,change:setTax},...(type==="buy"?[{label:"假設新增資金",value:funding,change:setFunding}]:[])].map(x=><label key={x.label} className="min-w-0 text-xs">{x.label}{x.label!=="模擬股數"&&selected?"（"+selected.currency+"）":""}<input className="field mt-1" type="number" min="0" step="any" inputMode="decimal" value={x.value} onChange={e=>x.change(e.target.value)}/></label>)}</div>
 {error&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
 {result&&<div className="space-y-2" data-testid="simulation-result"><div className="grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs pp-readable-muted">總資產</p>{money(result.before.portfolioValueTwd)} → {money(result.after.portfolioValueTwd)}</div><div><p className="text-xs pp-readable-muted">現金占比</p>{result.before.cashPct.toFixed(1)}% → {result.after.cashPct.toFixed(1)}%</div></div><p className="text-xs">股數 {result.quantityBefore} → {result.quantityAfter} · 已知曝險覆蓋 {result.after.riskCoveragePct.toFixed(1)}%</p>{sectors.map(x=><div key={x.key}><div className="flex justify-between gap-2 text-xs"><span>{x.key}</span><span className="tabular-nums">{x.old.toFixed(1)}% → {x.next.toFixed(1)}%</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"><div className="pp-exposure-bar h-full rounded-full bg-[#54836c]" style={{width:Math.min(100,Math.max(0,x.next))+"%"}}/></div></div>)}<p className="text-xs pp-readable-muted">未解析 ETF 占比 {result.after.unresolvedEtfPct.toFixed(1)}%；試算未寫入任何投資紀錄。</p></div>}</>}
 </CardContent></Card>;
}
