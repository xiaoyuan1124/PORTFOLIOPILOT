"use client";
import {useState} from "react";
import type {AppState,Holding} from "@/lib/types";
import {holdingValueTwd} from "@/lib/calc";
import {money,percent} from "@/lib/utils";
import {positionProfit,signedAmount,taiwanPnlClass,exactUnit} from "@/lib/position-profit";
import {accountName} from "@/lib/local-data";
import {SecurityTradeActions} from "./security-trade-actions";
import {Card,CardContent} from "./ui";
export function HoldingInspector({state,holding,onChange,onResearch}:{state:AppState;holding:Holding;onChange:(s:AppState)=>boolean;onResearch?:(key:string,type:"stock"|"etf")=>void}){
 const [compareId,setCompareId]=useState("");
 const second=state.holdings.find(h=>h.id===compareId&&h.id!==holding.id&&h.type!=="cash");
 const list=second?[holding,second]:[holding];
 return <Card data-testid="holding-inspector"><CardContent className="space-y-2"><h3 className="font-semibold">部位檢視</h3><label className="block text-xs">並排比較<select className="field mt-1" value={second?.id??""} onChange={e=>setCompareId(e.target.value)}><option value="">不比較</option>{state.holdings.filter(h=>h.type!=="cash"&&h.id!==holding.id).map(h=><option key={h.id} value={h.id}>{h.symbol} {h.name} · {accountName(h.account)}</option>)}</select></label><div className={second?"grid grid-cols-2 gap-2":"space-y-2"}>{list.map(h=>{const p=positionProfit(h,state.usdTwd);return <div key={h.id} className="min-w-0 space-y-2 rounded-lg border border-current/10 p-2"><strong className="block break-words text-sm">{h.symbol} {h.name}</strong><p className="text-xs pp-readable-muted">{accountName(h.account)} · {h.quantity} 股</p><p className="text-xs">市值 <strong className="block break-words tabular-nums">{money(holdingValueTwd(h,state.usdTwd))}</strong></p><p className="text-xs">均價／現價 <strong className="block break-words tabular-nums">{h.averageCost>0?exactUnit(h.averageCost,h.currency):"—"} / {h.price>0?exactUnit(h.price,h.currency):"—"}</strong></p><p className="text-xs">未實現損益 <strong className={"block break-words "+taiwanPnlClass(p?.twd??0)}>{p?signedAmount(p.twd,"TWD")+" · "+percent(p.pct):"—"}</strong></p><p className="text-xs pp-readable-muted">價格日期 {h.priceAsOf??"未記錄"} · {h.priceSource??"未確認"}</p>{h.market==="TW"&&(h.priceSource==="TWSE"||h.priceSource==="TPEx")&&onResearch&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>onResearch(h.priceSource+":"+h.symbol,h.type==="etf"?"etf":"stock")}>查看研究</button>}</div>})}</div><SecurityTradeActions key={holding.id} state={state} holding={holding} onChange={onChange}/></CardContent></Card>;
}
