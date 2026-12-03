"use client";
import {useState} from "react";
import type {AppState,PortfolioActivity} from "@/lib/types";
import {correctManualHistory} from "@/lib/historical-trade-correction";
import {Button} from "./ui";
import {toast} from "sonner";
export function HistoricalTradeCorrectionForm({state,activity,onChange}:{state:AppState;activity:PortfolioActivity;onChange:(s:AppState)=>boolean}){
 const [original]=useState(activity),[saved,setSaved]=useState(false);
 const [qty,setQty]=useState(String(activity.quantity)),[price,setPrice]=useState(String(activity.price)),[fee,setFee]=useState(String(activity.historicalTrade?.fee??0)),[tax,setTax]=useState(String(activity.historicalTrade?.tax??0)),[fx,setFx]=useState(String(activity.fxRate)),[note,setNote]=useState(activity.note);
 let next:AppState|null=null,error="";
 if(!saved)try{
  if([qty,price,fee,tax,fx].some(v=>!v.trim()))throw Error("數值不可空白，無費用請填 0。");
  next=correctManualHistory(state,original,{quantity:Number(qty),price:Number(price),fee:Number(fee),tax:Number(tax),fxRate:Number(fx),note});
 }catch(e){error=e instanceof Error?e.message:"無法安全更正";}
 const updated=next?.activities.find(a=>a.id===original.id);
 if(saved)return <p role="status">歷史補登已更正，未修改持股、現金或淨值快照。</p>;
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!next||!window.confirm("確認更正這筆手動補登？不會重算目前庫存、現金或歷史淨值。"))return;if(onChange(next)){setSaved(true);toast.success("歷史補登已更正");}}}>
 <p className="font-semibold text-sm">{original.date} · {original.symbol} · {original.type==="buy"?"買進":"賣出"}</p>
 <p className="text-xs pp-readable-muted">僅限手動補登，原日期、標的、帳戶、買賣方向與識別不變。CSV 成交與持股連動交易不在此更正。</p>
 <div className="grid grid-cols-2 gap-2">{[{label:"成交股數",value:qty,set:setQty},{label:"成交價格",value:price,set:setPrice},{label:"手續費",value:fee,set:setFee},{label:"交易稅",value:tax,set:setTax},...(original.currency==="USD"?[{label:"成交匯率",value:fx,set:setFx}]:[])].map(f=><label key={f.label} className="block text-xs">{f.label}<input className="field mt-1 w-full" type="number" min="0" step="any" required value={f.value} onChange={e=>f.set(e.target.value)}/></label>)}</div>
 <label className="block text-xs">備註<input className="field mt-1 w-full" value={note} onChange={e=>setNote(e.target.value)}/></label>
 {error&&<p role="alert" className="text-xs">{error}</p>}
 {updated&&<div role="status" className="rounded-lg border border-current/15 p-2 text-xs">成交淨額：{original.currency} {original.amount.toLocaleString()} → {updated.amount.toLocaleString()}。不寫入已實現損益。</div>}
 <Button type="submit" className="w-full" disabled={!next}>確認更正歷史補登</Button>
 </form>;
}
