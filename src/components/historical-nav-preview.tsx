"use client";
import {useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {money} from "@/lib/utils";
import {historicalIdentities,reverseInventoryAtClose,valueHistoricalInventory} from "@/lib/historical-nav-preview";
import {groupDecisionSymbols,loadDecisionHistoryGroup,loadTwPriceHistoryIndex,type TwPriceHistorySeries} from "@/lib/price-history-data";
import {Card,CardContent} from "./ui";
export function HistoricalNavPreview({state}:{state:AppState}){
 const [date,setDate]=useState("");
 const [attested,setAttested]=useState(false);
 const [busy,setBusy]=useState(false);
 const [outcome,setOutcome]=useState<{source:AppState;date:string;result?:ReturnType<typeof valueHistoricalInventory>;reversed?:number;error?:string}|null>(null);
 const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
 async function calculate(){
  if(!attested||!date||busy)return;
  setBusy(true);setOutcome(null);
  try{
   const restored=reverseInventoryAtClose(state,date,localDateKey());
   const identities=historicalIdentities(restored.holdings);
   const index=identities.length?await loadTwPriceHistoryIndex():{generatedAt:"無證券行情需求",failed:[]};
   const series=new Map<string,TwPriceHistorySeries>();
   if("version" in index){
    for(const group of groupDecisionSymbols(identities)){
     const rows=await loadDecisionHistoryGroup(group,index);
     for(const [key,value] of rows)series.set(key,value);
    }
   }
   setOutcome({source:state,date,result:valueHistoricalInventory(restored.holdings,date,index,series,restored.pendingSettlementTwd),reversed:restored.reversed});
  }catch(error){setOutcome({source:state,date,error:error instanceof Error?error.message:"歷史估值失敗"});}
  finally{setBusy(false);}
 }
 const visible=attested&&outcome?.source===state&&outcome.date===date?outcome:null;
 return <Card><CardContent>
  <details data-testid="historical-nav-preview">
   <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">歷史淨值重建（試算）</summary>
   <p className="mt-2 text-xs leading-5 pp-readable-muted">以目前庫存與有庫存／現金異動的交易紀錄回推指定日收盤後的持股，再使用同日官方收盤價估值。限台幣資產，缺漏即停止。不寫入正式快照或績效；休市日沒有同日價格時不補值。</p>
   <label className="mt-3 block text-sm font-medium">估值日期<input aria-label="歷史估值日期" type="date" className="field mt-1 min-h-11" max={localDateKey(yesterday)} value={date} onChange={e=>{setDate(e.target.value);setAttested(false);setOutcome(null);}}/></label>
   <label className="mt-2 flex min-h-11 items-start gap-2 text-xs leading-5"><input className="mt-1" type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/>我確認所選日期後的交易、現金流及公司行動均已完整記錄，沒有未記錄的手動庫存或餘額修改。</label>
   <button type="button" className="mt-2 min-h-11 rounded-lg border border-current/20 px-3 text-sm font-semibold disabled:opacity-50" disabled={!date||!attested||busy} onClick={()=>void calculate()}>{busy?"正在取得歷史資料…":"計算歷史淨值"}</button>
   {visible?.error&&<p role="alert" className="mt-3 text-sm text-amber-700 dark:text-amber-300">{visible.error}</p>}
   {visible?.result&&<div role="status" className="mt-3 space-y-2 border-t border-current/10 pt-3"><p className="text-xs pp-readable-muted">{visible.date} · 回推 {visible.reversed} 筆異動 · 條件式試算</p><p className="text-2xl font-semibold tabular-nums">{money(visible.result.total)}</p><p className="text-xs">成本 {money(visible.result.cost)} · 未實現損益 {money(visible.result.gain)}</p><div className="max-h-52 overflow-y-auto">{visible.result.lines.map((l,i)=><p key={i} className="border-t border-current/10 py-2 text-xs">{l.symbol} · {l.quantity} × {l.close} = {money(l.value)}</p>)}</div><p className="text-xs pp-readable-muted">行情版本：{visible.result.generation}。資料仍在本機，試算不代表已證明歷史帳戶完整。</p></div>}
  </details>
 </CardContent></Card>;
}
