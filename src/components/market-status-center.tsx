"use client";
import {useEffect,useState} from "react";
import {RefreshCw} from "lucide-react";
import {researchQuotes,researchBenchmarks,researchHistoryIndex} from "@/lib/research-data";
import {publicDataHealth} from "@/lib/public-data-health";
import type {TwQuoteCache} from "@/lib/market-data";
import type {BenchmarkCache} from "@/lib/benchmark";
import type {TwPriceHistoryIndex} from "@/lib/price-history-data";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
import {GhostButton} from "./ui";

type Result={key:string;quote:TwQuoteCache|null;bench:BenchmarkCache|null;history:TwPriceHistoryIndex|null;checked:Date};
export function MarketStatusCenter(){
 const [result,setResult]=useState<Result|null>(null);
 const [manual,setManual]=useState(0);
 const resume=useResumeRefreshKey();
 const key=resume+":"+manual;
 useEffect(()=>{
  let active=true;
  void Promise.allSettled([researchQuotes(manual>0),researchBenchmarks(manual>0),researchHistoryIndex(manual>0)]).then(([q,b,h])=>{
   if(active)setResult({key,quote:q.status==="fulfilled"?q.value:null,bench:b.status==="fulfilled"?b.value:null,history:h.status==="fulfilled"?h.value:null,checked:new Date()});
  });
  return()=>{active=false;};
 },[key,manual]);
 const loading=result?.key!==key;
 const health=result?publicDataHealth(result.quote,result.bench,result.history,result.checked):null;
 const label=loading?"檢查中":health?.offline?"離線備援":health?.freshness==="review"?"資料日期偏舊 · 待核對":health?.aligned?"各來源日期一致":"需核對";
 return <details data-testid="public-data-health" className="border-t border-current/10">
  <summary className="min-h-11 cursor-pointer flex items-center justify-between gap-2 text-xs font-medium"><span>官方收盤 {health?.reference??"待確認"} · 資料狀態</span><span className={loading||(health?.aligned&&health.freshness!=="review")?"opacity-90":"text-amber-700 dark:text-amber-300"} role="status">{label}</span></summary>
  <div className="space-y-2 pb-2 text-xs">
   <p>最近已取得官方收盤：{health?.reference??"尚未確認"}。比較各資料截止日；落後天數僅計已取得官方指數確認的交易日，不猜測休市或尚未發布的日期。日期一致不代表最新或每檔完整。</p>
   {health?.freshness==="review"&&<p role="status" className="text-amber-700 dark:text-amber-300">距離最後官方收盤已 {health.calendarAgeDays} 個日曆日（非交易日數）；即使來源日期一致，也不能保證行情已更新。請核對休市與公開發布狀態。</p>}
   {health?.rows.map(row=><div key={row.id} data-health-id={row.id} className="flex items-start justify-between gap-2 border-b border-current/10 py-2"><div className="min-w-0"><strong>{row.label}</strong><p className="opacity-80">{row.detail}</p></div><div className="shrink-0 text-right"><strong className="tabular-nums">{row.date??"—"}</strong><p className={row.state==="aligned"?"opacity-80":"text-amber-700 dark:text-amber-300"}>{row.state==="aligned"?"日期一致":row.state==="behind"?"不同步／缺漏":"未確認"}</p></div></div>)}
   {health?.offline&&<p role="status" className="text-amber-700 dark:text-amber-300">收盤價來自離線備援，無法確認伺服器最新資料。</p>}
   <GhostButton type="button" data-action-id="public-data.check" disabled={loading} onClick={()=>setManual(v=>v+1)} className="w-full text-xs"><RefreshCw size={14} className={loading?"animate-spin":""}/>{loading?"檢查中":"重新檢查公開資料"}</GhostButton>
   {result&&<p className="opacity-80">本次檢查：{result.checked.toLocaleString("zh-TW",{timeZone:"Asia/Taipei",hour12:false})}（台灣時間）</p>}
   <p className="opacity-80">只讀取已發布的公開資料，不修改私人持股，也不觸發交易所抓取。</p>
  </div>
 </details>;
}
