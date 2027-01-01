"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {missingNavDates,appendReconstructedNav,inventoryKey,syncCurrentTaiwanCloses,type NavReview} from "@/lib/automatic-nav-backfill";
import {exactMoney} from "@/lib/chart-scale";
type Result={source:AppState;legacy:string[];blocked:{date:string;reason:string}[];added:number;updated:number;warning:string;review?:NavReview[];details?:NavReview[];error?:string};
function recoveryKey(s:AppState,today:string,refreshKey:number,attempt:number){return JSON.stringify([today,refreshKey,attempt,inventoryKey(s.holdings),s.holdings.map(h=>[h.id,h.price,h.priceSource,h.priceAsOf]),s.activities,s.snapshots.filter(s=>s.date<today)]);}
// Keep recovery mounted in the app shell, regardless of the displayed tab.
export function useDailyNavRecovery({state,onApply,ready,refreshKey}:{state:AppState;onApply:(next:AppState)=>boolean;ready:boolean;refreshKey:number}){
 const today=localDateKey(),dates=useMemo(()=>missingNavDates(state,today),[state,today]);
 const hasTaiwan=state.dataMode!=="demo"&&state.holdings.some(h=>h.market==="TW"&&h.type!=="cash");
 const [attempt,setAttempt]=useState(0),[result,setResult]=useState<Result|null>(null);
 const lastCompleted=useRef("");
 useEffect(()=>{
  if(!ready||(!dates.length&&!hasTaiwan))return;
  const keyFor=(s:AppState)=>recoveryKey(s,today,refreshKey,attempt);
  const key=keyFor(state);
  if(lastCompleted.current===key)return;
  const controller=new AbortController();
  const timer=window.setTimeout(()=>{
   void (async()=>{
    const [{fetchDailyNavBackfill},{researchQuotes}]=await Promise.all([import("@/lib/automatic-nav-backfill"),import("@/lib/research-data")]);
    // Automatic marking shares the homepage request; explicit retry bypasses a settled cache.
    const cache=await researchQuotes(attempt>0).catch(()=>null);
    if(controller.signal.aborted)return;
    const r=await fetchDailyNavBackfill(state,today,false,controller.signal,cache,attempt>0);
    if(controller.signal.aborted)return;
    const recovered=appendReconstructedNav(state,r.rows,today);
    const added=recovered.snapshots.filter(s=>s.origin==="reconstructed"&&state.snapshots.find(old=>old.date===s.date)?.origin!=="reconstructed").length;
    const marked=syncCurrentTaiwanCloses(recovered,cache);
    const next=marked.state;
    if(next!==state){
     if(!onApply(next)){setResult({source:state,added:0,updated:0,legacy:r.legacy,blocked:r.blocked,warning:"",error:"本機資料已變更或無法儲存，請依最新畫面重新檢查。"});return;}
     lastCompleted.current=keyFor(next);
    }else lastCompleted.current=key;
    setResult({source:next,added,updated:marked.updated,legacy:r.legacy,blocked:r.blocked.filter(x=>!r.review.some(v=>v.row.date===x.date)),warning:marked.warning,review:r.review,details:r.details});
   })().catch(e=>{if(!controller.signal.aborted){lastCompleted.current=key;setResult({source:state,added:0,updated:0,legacy:[],blocked:[],warning:"",error:e instanceof Error?e.message:"官方行情暫時無法載入"});}});
  },600);
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[state,dates,hasTaiwan,ready,refreshKey,attempt,onApply,today]);
 const historicalKey=(s:AppState)=>JSON.stringify(s.snapshots.filter(row=>row.date<today));
 const visible=result&&(result.source===state||(result.source.holdings===state.holdings&&result.source.activities===state.activities&&historicalKey(result.source)===historicalKey(state)))?result:null;
 function confirmReview(){
  if(!visible?.review?.length)return;
  if(!window.confirm("請確認預覽列出的股數、現金及成本確實為各缺漏日期收盤後的庫存。已記錄的後續交易已回推；未記錄的異動可能使估值不正確。確認後只新增歷史快照，不修改持股或成交。"))return;
  const next=appendReconstructedNav(state,visible.review.map(v=>v.row),today);
  if(next===state||!onApply(next)){setAttempt(n=>n+1);return;}
  lastCompleted.current=recoveryKey(next,today,refreshKey,attempt);
  setResult({...visible,source:next,added:visible.review.length,review:[],details:[...(visible.details??[]),...visible.review],legacy:[],blocked:visible.blocked.filter(x=>!visible.review?.some(v=>v.row.date===x.date))});
 }
 const valuation=(v:NavReview)=><div key={v.row.date} className="space-y-2 border-t border-current/10 py-2" data-testid="nav-close-valuation"><p className="font-semibold">{v.row.date} · {exactMoney(v.row.total)}</p><p>{v.reason} · {v.row.priceDate!==v.row.date?"休市日沿用":"收盤價日期"} {v.row.priceDate}</p>{v.lines.map((h,i)=><div key={i} className="rounded-md border border-current/10 px-2 py-1"><p className="font-medium break-words">{h.symbol} {h.name} · {h.market}</p><p className="break-words tabular-nums">{h.quantity.toLocaleString()} × {exactMoney(h.close)} = {exactMoney(h.value)}</p></div>)}</div>;
 if(!ready||state.dataMode==="demo"||!state.holdings.length||(!dates.length&&!visible?.added&&!visible?.updated&&!visible?.warning&&!visible?.error))return null;
 return <div id="daily-nav-recovery" data-testid="daily-nav-recovery" tabIndex={-1} className="mb-3 rounded-xl border border-current/10 px-3 py-2 text-xs pp-readable-muted">
  {visible?.added?<p role="status">已補算 {visible.added} 個日期的資產淨值。</p>:null}
  {visible?.updated?<p role="status">已同步 {visible.updated} 檔台股的最新官方收盤價。</p>:null}
  {visible?.warning&&<p role="status">{visible.warning}</p>}
  {dates.length>0&&<p role="status">{visible?.error?visible.error:visible? "尚有 "+dates.length+" 個日期待補算（"+dates[0]+(dates.length>1?" 至 "+dates.at(-1):"")+"）。":"正在檢查缺漏日期的歷史收盤行情…"}</p>}
  {!dates.length&&visible?.error&&<p role="status">{visible.error}</p>}
  {visible?.review?.length?<div className="mt-2 space-y-2" data-testid="nav-review-preview">
    <p className="font-semibold">缺漏日期收盤價與庫存核對</p>
    <p>已取得各檔對應交易日官方收盤價（休市日沿用最近已核對收盤）；下列股數依目前倉位與已記錄交易回推，請確認是該日實際庫存。未確認前不寫入。</p>
    <details open><summary className="min-h-11 flex items-center cursor-pointer">查看逐日股數 × 官方收盤價（{visible.review.length} 日）</summary>{visible.review.map(valuation)}</details>
    <button type="button" className="min-h-11 rounded-lg border border-current/20 px-3 font-semibold" onClick={confirmReview}>確認並補算缺漏日期</button>
  </div>:null}
  {visible?.details?.length?<details className="mt-1"><summary className="min-h-11 flex items-center cursor-pointer">查看已補算的逐檔收盤價明細</summary>{visible.details.map(valuation)}</details>:null}
  {visible?.blocked.length?<details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center">查看未補算原因（{visible.blocked.length} 日）</summary><div className="max-h-40 overflow-y-auto">{visible.blocked.map(r=><p key={r.date+":"+r.reason} className="py-1">{r.date}：{r.reason}</p>)}</div></details>:null}
  {visible&&(dates.length>0||visible.warning||visible.error)?<button type="button" className="min-h-11 px-2 underline underline-offset-2" onClick={()=>setAttempt(n=>n+1)}>重新檢查官方行情</button>:null}
 </div>;
}
