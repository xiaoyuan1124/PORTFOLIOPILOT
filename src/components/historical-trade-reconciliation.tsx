"use client";
import {useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {historicalTradeGroups,previewHistoricalTradeReconciliation} from "@/lib/historical-trade-reconciliation";
export function HistoricalTradeReconciliation({state}:{state:AppState}){
 const groups=useMemo(()=>historicalTradeGroups(state),[state]);
 const [key,setKey]=useState("");
 const [attested,setAttested]=useState<{state:AppState;key:string}|null>(null);
 if(!groups.length)return null;
 const selected=groups.find(g=>g.key===key)??groups[0];
 const confirmed=attested?.state===state&&attested?.key===selected.key;
 let result:ReturnType<typeof previewHistoricalTradeReconciliation>|null=null,error="";
 if(confirmed){try{result=previewHistoricalTradeReconciliation(state,selected.key,true,localDateKey());}catch(e){error=e instanceof Error?e.message:"無法重建歷史成本";}}
 const fmt=(v:number|null)=>v===null?"—":v.toLocaleString("zh-TW",{maximumFractionDigits:4});
 return <details className="rounded-xl border border-current/10 px-3" data-testid="historical-trade-reconciliation" onToggle={e=>{if(!e.currentTarget.open)setAttested(null);}}>
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">歷史成交成本核對</summary>
  <div className="space-y-3 pb-3 text-sm">
   <p className="text-xs pp-readable-muted">只試算完整歷史成交的平均成本，不修改現有持股、現金或正式已實現損益。</p>
   <label className="block text-xs">標的與帳戶<select className="field mt-1 w-full" value={selected.key} onChange={e=>{setKey(e.target.value);setAttested(null);}}>{groups.map(g=><option key={g.key} value={g.key}>{g.symbol} · {g.market} · {g.account}</option>)}</select></label>
   <label className="flex min-h-11 items-start gap-2 text-xs"><input className="mt-1" type="checkbox" checked={confirmed} onChange={e=>setAttested(e.target.checked?{state,key:selected.key}:null)}/>我已核對券商紀錄，從零持股開始的所有成交均已補登，沒有遺漏股數調整或移轉。</label>
   {error?<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>:null}
   {result?<div className="space-y-2 rounded-lg border border-current/10 p-2" role="status">
    <p className="font-semibold">{result.reconciled?"重建股數及成本與目前持股一致":"重建結果與目前持股不一致"}</p>
    <div className="grid grid-cols-2 gap-2 text-xs">{[["重建股數",result.quantity],["目前股數",result.actualQuantity],["重建總成本",result.basis],["目前總成本",result.actualBasis],["重建平均成本",result.averageCost]].map(([label,n])=><div key={String(label)} className="mini-metric"><span>{label}</span><strong>{fmt(n as number|null)}</strong></div>)}</div>
    {result.reconciled?<><p>歷史已實現損益試算：{result.currency} {fmt(result.realized)}</p><p className="text-xs">依成交日輸入匯率折算：NT$ {fmt(result.realizedTwd)}；非正式累計損益。</p></>:<p className="text-xs">請先核對缺漏成交或成本差異，暫不顯示歷史已實現損益。</p>}
   </div>:null}
  </div>
 </details>;
}
