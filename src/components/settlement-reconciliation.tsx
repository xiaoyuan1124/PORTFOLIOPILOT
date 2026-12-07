"use client";
import {useState} from "react";
import {toast} from "sonner";
import type {AppState,PortfolioActivity} from "@/lib/types";
import {unsettledTaiwanTrades} from "@/lib/settlement-links";
import {confirmTaiwanSettlement,pendingTaiwanSettlement} from "@/lib/tw-trade-settlement";
import {localDateKey} from "@/lib/calc";
import {accountName} from "@/lib/local-data";
import {GhostButton} from "./ui";

export function SettlementReconciliation({state,onChange}:{state:AppState;onChange:(next:AppState)=>boolean}){
 const [selection,setSelection]=useState<Record<string,string>>({});
 const today=localDateKey();
 const pending=unsettledTaiwanTrades(state.activities,today);
 if(!pending.length)return null;
 const totals=pendingTaiwanSettlement(state.activities,today);
 const groups=new Map<string,PortfolioActivity[]>();
 for(const row of pending){
  const key=JSON.stringify([accountName(row.account).toLowerCase(),row.date]);
  groups.set(key,[...(groups.get(key)??[]),row]);
 }
 const fmt=(v:number)=>v.toLocaleString("zh-TW",{maximumFractionDigits:2});
 return <details className="rounded-xl border border-current/10 p-3" data-testid="settlement-reconciliation">
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">待交割 · {pending.length} 筆 · {totals.net<0?"淨應付":"淨應收"} NT$ {fmt(Math.abs(totals.net))}</summary>
  <p className="text-xs pp-readable-muted">選填核對，不影響買賣記帳。僅在確知銀行已實際入扣款後操作；不會自動建立入金，也不依日期猜測交割結果。各券商金額分開。</p>
  {[...groups].map(([key,rows])=>{
   const account=accountName(rows[0]!.account),date=rows[0]!.date,net=rows.reduce((sum,row)=>sum+row.settlement!.deltaTwd,0);
   const accounts=state.holdings.filter(h=>h.type==="cash"&&h.market==="TW"&&h.currency==="TWD"&&accountName(h.account).toLowerCase()===account.toLowerCase());
   const selected=accounts.find(h=>h.id===selection[key])??(accounts.length===1?accounts[0]:undefined);
   const available=date<today&&(net===0||!!selected&&selected.price+net>=-1e-9);
   return <section className="mt-3 rounded-lg border border-current/10 p-3 text-xs" key={key}>
    <p className="font-medium">{account} · 成交日 {date}</p><p className="mt-1">{rows.length} 筆 · {net<0?"應付":net>0?"應收":"淨額"} NT$ {fmt(Math.abs(net))}</p>
    {date>=today?<p className="mt-1 pp-readable-muted">今日成交，尚不提供核銷。</p>:net!==0&&accounts.length>0?<label className="mt-2 block">已追蹤的現金帳戶<select aria-label="交割現金帳戶" className="field mt-1" value={selected?.id??""} onChange={e=>setSelection(old=>({...old,[key]:e.target.value}))}><option value="">請選擇</option>{accounts.map(h=><option key={h.id} value={h.id}>{h.name} · {fmt(h.price)}</option>)}</select></label>:null}
    {date<today&&net!==0&&!available&&<p className="mt-1 pp-readable-muted">目前無足夠的同券商已追蹤現金，保留待交割紀錄。不必為了交易補登入金。</p>}
    <GhostButton className="mt-2" type="button" disabled={!available} onClick={()=>{if(!window.confirm("確認這組交易的實際交割款已完成？本次不新增入金紀錄。"))return;try{const next=confirmTaiwanSettlement(state,{id:"settle-"+crypto.randomUUID(),date:today,tradeIds:rows.map(a=>a.id),...(net!==0?{cashHoldingId:selected?.id}:{})});if(onChange(next))toast.success("交割已核銷");}catch(e){toast.error(e instanceof Error?e.message:"無法安全核銷");}}}>確認已交割</GhostButton>
   </section>;
  })}
 </details>;
}
