"use client";
import {useEffect,useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {missingNavDates,appendReconstructedNav} from "@/lib/automatic-nav-backfill";
type Result={source:AppState;legacy:string[];blocked:{date:string;reason:string}[];added:number;error?:string};
export function DailyNavRecovery({state,onApply,ready,refreshKey}:{state:AppState;onApply:(next:AppState)=>boolean;ready:boolean;refreshKey:number}){
 const today=localDateKey(),dates=useMemo(()=>missingNavDates(state,today),[state,today]);
 const [attempt,setAttempt]=useState(0),[confirmed,setConfirmed]=useState<AppState|null>(null);
 const [result,setResult]=useState<Result|null>(null);
 useEffect(()=>{
  if(!ready||!dates.length)return;
  const controller=new AbortController();
  const timer=window.setTimeout(()=>{
   void import("@/lib/automatic-nav-backfill").then(m=>m.fetchDailyNavBackfill(state,today,confirmed===state,controller.signal)).then(r=>{
    if(controller.signal.aborted)return;
    const next=appendReconstructedNav(state,r.rows,today);
    const added=next.snapshots.filter(s=>s.origin==="reconstructed"&&state.snapshots.find(old=>old.date===s.date)?.origin!=="reconstructed").length;
    if(added>0&&onApply(next)){setResult({source:next,added,legacy:r.legacy,blocked:r.blocked});}
    else setResult({source:state,added:0,legacy:r.legacy,blocked:r.blocked});
   }).catch(e=>{if(!controller.signal.aborted)setResult({source:state,added:0,legacy:[],blocked:[],error:e instanceof Error?e.message:"歷史行情暫時無法載入"});});
  },600);
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[state,dates,ready,refreshKey,attempt,confirmed,onApply,today]);
 // A result remains visible across the single successful checkpoint write.
 const visible=result&&(result.source===state||(result.added>0&&result.source.holdings===state.holdings&&result.source.activities===state.activities&&result.source.snapshots.filter(s=>s.origin==="reconstructed").every(s=>state.snapshots.some(current=>current.date===s.date&&current.origin==="reconstructed"))))?result:null;
 if(!ready||state.dataMode==="demo"||!state.holdings.length||(!dates.length&&!visible?.added))return null;
 return <div data-testid="daily-nav-recovery" className="mb-3 rounded-xl border border-current/10 px-3 py-2 text-xs pp-readable-muted">
  {visible?.added?<p role="status">已補算 {visible.added} 個日期的資產淨值。</p>:null}
  {dates.length>0&&<p role="status">{visible?.error?visible.error:visible? "尚有 "+dates.length+" 個日期待補算（"+dates[0]+(dates.length>1?" 至 "+dates.at(-1):"")+"）。":"正在檢查缺漏日期的歷史收盤行情…"}</p>}
  {visible?.legacy.length? <><p className="mt-1">舊快照沒有庫存核對紀錄。若這段期間的交易、現金及公司行動均完整記帳，可一次確認並補算。</p><button type="button" className="mt-1 min-h-11 rounded-lg border border-current/20 px-3 font-semibold" onClick={()=>{if(window.confirm("確認這些缺漏日期之後的庫存、現金異動均已完整記錄，沒有未記錄的手動修改？")){setConfirmed(state);setAttempt(n=>n+1);}}}>確認並補算缺漏日期</button></>:null}
  {visible?.blocked.length?<details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center">查看未補算原因（{visible.blocked.length} 日）</summary><div className="max-h-40 overflow-y-auto">{visible.blocked.map(r=><p key={r.date} className="py-1">{r.date}：{r.reason}</p>)}</div></details>:null}
  {dates.length>0&&visible?<button type="button" className="min-h-11 px-2 underline underline-offset-2" onClick={()=>{setAttempt(n=>n+1);}}>重新檢查歷史行情</button>:null}
 </div>;
}
