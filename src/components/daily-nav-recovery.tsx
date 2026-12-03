"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {missingNavDates,appendReconstructedNav,inventoryKey,syncCurrentTaiwanCloses} from "@/lib/automatic-nav-backfill";
type Result={source:AppState;legacy:string[];blocked:{date:string;reason:string}[];added:number;updated:number;warning:string;error?:string};
export function DailyNavRecovery({state,onApply,ready,refreshKey}:{state:AppState;onApply:(next:AppState)=>boolean;ready:boolean;refreshKey:number}){
 const today=localDateKey(),dates=useMemo(()=>missingNavDates(state,today),[state,today]);
 const hasTaiwan=state.dataMode!=="demo"&&state.holdings.some(h=>h.market==="TW"&&h.type!=="cash");
 const [attempt,setAttempt]=useState(0),[confirmed,setConfirmed]=useState<AppState|null>(null),[result,setResult]=useState<Result|null>(null);
 const lastCompleted=useRef("");
 useEffect(()=>{
  if(!ready||(!dates.length&&!hasTaiwan))return;
  const keyFor=(s:AppState,legacyConfirmed:boolean)=>JSON.stringify([today,refreshKey,attempt,legacyConfirmed,inventoryKey(s.holdings),s.holdings.map(h=>[h.id,h.price,h.priceSource,h.priceAsOf]),missingNavDates(s,today)]);
  const key=keyFor(state,confirmed===state);
  if(lastCompleted.current===key)return;
  const controller=new AbortController();
  const timer=window.setTimeout(()=>{
   void (async()=>{
    const [{fetchDailyNavBackfill},{researchQuotes}]=await Promise.all([import("@/lib/automatic-nav-backfill"),import("@/lib/research-data")]);
    // Automatic marking shares the homepage request; explicit retry bypasses a settled cache.
    const cache=await researchQuotes(attempt>0).catch(()=>null);
    if(controller.signal.aborted)return;
    const r=await fetchDailyNavBackfill(state,today,confirmed===state,controller.signal,cache);
    if(controller.signal.aborted)return;
    const recovered=appendReconstructedNav(state,r.rows,today);
    const added=recovered.snapshots.filter(s=>s.origin==="reconstructed"&&state.snapshots.find(old=>old.date===s.date)?.origin!=="reconstructed").length;
    const marked=syncCurrentTaiwanCloses(recovered,cache);
    const next=marked.state;
    if(next!==state){
     if(!onApply(next)){setResult({source:state,added:0,updated:0,legacy:r.legacy,blocked:r.blocked,warning:"",error:"本機資料已變更或無法儲存，請依最新畫面重新檢查。"});return;}
     lastCompleted.current=keyFor(next,false);
    }else lastCompleted.current=key;
    setResult({source:next,added,updated:marked.updated,legacy:r.legacy,blocked:r.blocked,warning:marked.warning});
   })().catch(e=>{if(!controller.signal.aborted){lastCompleted.current=key;setResult({source:state,added:0,updated:0,legacy:[],blocked:[],warning:"",error:e instanceof Error?e.message:"官方行情暫時無法載入"});}});
  },600);
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[state,dates,hasTaiwan,ready,refreshKey,attempt,confirmed,onApply,today]);
 const visible=result&&(result.source===state||(result.source.holdings===state.holdings&&result.source.activities===state.activities&&result.source.snapshots.filter(s=>s.origin==="reconstructed").every(s=>state.snapshots.some(current=>current.date===s.date&&current.origin==="reconstructed"))))?result:null;
 if(!ready||state.dataMode==="demo"||!state.holdings.length||(!dates.length&&!visible?.added&&!visible?.updated&&!visible?.warning&&!visible?.error))return null;
 return <div data-testid="daily-nav-recovery" className="mb-3 rounded-xl border border-current/10 px-3 py-2 text-xs pp-readable-muted">
  {visible?.added?<p role="status">已補算 {visible.added} 個日期的資產淨值。</p>:null}
  {visible?.updated?<p role="status">已同步 {visible.updated} 檔台股的最新官方收盤價。</p>:null}
  {visible?.warning&&<p role="status">{visible.warning}</p>}
  {dates.length>0&&<p role="status">{visible?.error?visible.error:visible? "尚有 "+dates.length+" 個日期待補算（"+dates[0]+(dates.length>1?" 至 "+dates.at(-1):"")+"）。":"正在檢查缺漏日期的歷史收盤行情…"}</p>}
  {!dates.length&&visible?.error&&<p role="status">{visible.error}</p>}
  {visible?.legacy.length? <><p className="mt-1">舊快照沒有庫存核對紀錄。若這段期間的交易、現金及公司行動均完整記帳，可一次確認並補算。</p><button type="button" className="mt-1 min-h-11 rounded-lg border border-current/20 px-3 font-semibold" onClick={()=>{if(window.confirm("確認這些缺漏日期之後的庫存、現金異動均已完整記錄，沒有未記錄的手動修改？")){setConfirmed(state);setAttempt(n=>n+1);}}}>確認並補算缺漏日期</button></>:null}
  {visible?.blocked.length?<details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center">查看未補算原因（{visible.blocked.length} 日）</summary><div className="max-h-40 overflow-y-auto">{visible.blocked.map(r=><p key={r.date} className="py-1">{r.date}：{r.reason}</p>)}</div></details>:null}
  {visible&&(dates.length>0||visible.warning||visible.error)?<button type="button" className="min-h-11 px-2 underline underline-offset-2" onClick={()=>setAttempt(n=>n+1)}>重新檢查官方行情</button>:null}
 </div>;
}
