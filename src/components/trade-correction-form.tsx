"use client";
import {useState} from "react";
import type {AppState,PortfolioActivity} from "@/lib/types";
import {correctLatestTrade} from "@/lib/trade-correction";
import {Button} from "./ui";
import {toast} from "sonner";

export function TradeCorrectionForm({state,activity,onChange}:{state:AppState;activity:PortfolioActivity;onChange:(next:AppState)=>boolean}){
 const [original]=useState(activity);
 const impact=original.inventoryImpact;
 const [quantity,setQuantity]=useState(String(original.quantity));
 const [price,setPrice]=useState(String(original.price));
 const [fee,setFee]=useState(String(impact?.kind==="trade"?impact.fee:0));
 const [tax,setTax]=useState(String(impact?.kind==="trade"?impact.tax:0));
 const [fx,setFx]=useState(String(original.fxRate));
 const [note,setNote]=useState(original.note);
 const [saved,setSaved]=useState(false);
 let next:AppState|null=null,error="";
 if(!saved){try{
  if([quantity,price,fee,tax,fx].some(v=>!v.trim()))throw Error("請填寫所有數值，無費用請填 0。");
  next=correctLatestTrade(state,original,{quantity:Number(quantity),price:Number(price),fee:Number(fee),tax:Number(tax),fxRate:Number(fx),note});
 }catch(e){error=e instanceof Error?e.message:"無法安全更正";}}
 const corrected=next?.activities.at(-1);
 const fmt=(n:number)=>n.toLocaleString("zh-TW",{maximumFractionDigits:4});
 if(saved)return <p role="status" className="py-3 text-sm">交易已更正，持股、交割或現金紀錄與損益已同步更新。</p>;
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!next)return;if(!window.confirm("確定更正此筆成交？系統會同步重算持股及交割或現金紀錄。"))return;if(onChange(next)){setSaved(true);toast.success("交易已更正");}}}>
  <p className="text-sm font-semibold">{original.symbol} · {original.type==="buy"?"買進":"賣出"} · {original.date}</p>
  <p className="text-xs pp-readable-muted">限今日最後一筆連動成交，保留原始日期、標的、帳戶與識別，不向券商下單。</p>
  <div className="grid grid-cols-2 gap-2">
  {([{label:"成交股數",value:quantity,set:setQuantity},{label:"成交價格",value:price,set:setPrice},{label:"手續費",value:fee,set:setFee},{label:"交易稅",value:tax,set:setTax},...(original.currency==="USD"?[{label:"成交匯率",value:fx,set:setFx}]:[])]).map(item=><label key={item.label} className="block text-xs">{item.label}<input className="field mt-1 w-full" type="number" step="any" min="0" required value={item.value} onChange={e=>item.set(e.target.value)}/></label>)}
  </div>
  <label className="block text-xs">備註<input className="field mt-1 w-full" value={note} onChange={e=>setNote(e.target.value)}/></label>
  {error?<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>:null}
  {corrected&&corrected.inventoryImpact?.kind==="trade"&&<div className="rounded-lg border border-current/15 p-2 text-xs" role="status"><p>成交淨額：{original.currency} {fmt(original.amount)} → {fmt(corrected.amount)}</p><p>更正後股數：{fmt(corrected.inventoryImpact.after?.quantity??0)}</p>{corrected.settlement?<p>更正後{corrected.settlement.status==="untracked"?"成交款":"待交割"}：{fmt(corrected.settlement.deltaTwd)} TWD（銀行現金不變）</p>:<p>更正後現金：{fmt(corrected.cashImpact?.after.price??0)}</p>}{corrected.type==="sell"&&<p>更正後已實現損益：{fmt(corrected.inventoryImpact.realizedPnl)}</p>}</div>}
  <Button type="submit" disabled={!next} className="w-full">確認更正交易</Button>
 </form>;
}
