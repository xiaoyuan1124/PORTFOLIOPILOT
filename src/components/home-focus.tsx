"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowRight} from "lucide-react";
import type {AppState} from "@/lib/types";
import type {TwQuoteCache} from "@/lib/market-data";
import {researchQuotes} from "@/lib/research-data";
import {buildDailyHoldingDrivers} from "@/lib/daily-drivers";
import type {PriorityTask} from "@/lib/daily-priority";
import {money} from "@/lib/utils";
import {useResumeRefreshKey} from "./use-resume-refresh-key";

/** Shared public quote state for the summary and detailed modules. */
export function useHomeQuotes(enabled=true){
 const [quotes,setQuotes]=useState<TwQuoteCache|null>(null);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 const request=useRef(0);
 const resume=useResumeRefreshKey(60_000,15*60_000);
 const load=useCallback(async(force=false)=>{
  if(!enabled)return;
  const token=++request.current;
  setLoading(true);setError("");
  try{const result=await researchQuotes(force);if(token===request.current)setQuotes(result);}
  catch(e){if(token===request.current)setError(e instanceof Error?e.message:"無法載入官方台股收盤資料。");}
  finally{if(token===request.current)setLoading(false);}
 },[enabled]);
 useEffect(()=>{void load();return()=>{request.current++;};},[load,resume]);
 return {quotes,error,loading,reload:()=>load(true)};
}
export type HomeQuotes=ReturnType<typeof useHomeQuotes>;

/** Only the first-screen facts; the detailed holdings and risk modules stay below. */
export function HomeFocus({state,quoteData,tasks,onTask,showImpact=true,hidden=false}:{state:AppState;quoteData:HomeQuotes;tasks:PriorityTask[];onTask:(target:PriorityTask["target"])=>void;showImpact?:boolean;hidden?:boolean}){
 if(hidden)return null;
 const {quotes,error,loading}=quoteData;
 const impact=showImpact&&quotes?buildDailyHoldingDrivers(state.holdings,quotes):null;
 const latest=impact?.latestDate;
 const task=tasks[0];
 return <div className="mt-2 space-y-2 border-t border-current/10 pt-2" data-testid="home-first-screen">
  {showImpact&&<div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs" data-ux-role="daily-key-metrics">
   <span className="pp-readable-muted">最近交易日持倉影響估算</span>
   <strong className={"text-base tabular-nums "+((impact?.totalImpactTwd??0)>0?"wb-price-up":(impact?.totalImpactTwd??0)<0?"wb-price-down":"")}>{latest?money(impact!.totalImpactTwd):"—"}</strong>
   <span className="w-full text-[11px] pp-readable-muted">{latest?latest+" · "+impact!.matchedHoldings+"/"+impact!.eligibleHoldings+" 檔台股覆蓋":loading?"等待官方收盤資料":error?"官方行情暫不可用":"尚無可驗證交易日"}{quotes?.offlineFallback?" · 離線舊快取":error&&latest?" · 同步失敗":""} · 非實際損益</span>
  </div>}
  <div data-testid="home-focus-alert" className="rounded-lg border border-current/10 px-2">
   {task?<button type="button" className="flex min-h-11 w-full items-center gap-2 text-left text-xs" onClick={()=>onTask(task.target)}><span className="min-w-0 flex-1"><span className="block pp-readable-muted">優先核對</span><strong className="block break-words">{task.title}</strong></span><ArrowRight size={15} className="shrink-0"/></button>:<p className="py-2 text-xs pp-readable-muted">已執行檢查暫無待辦；未涵蓋資料仍可能需要核對。</p>}
  </div>
 </div>;
}
