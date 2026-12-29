"use client";
import {useEffect,useMemo,useState} from "react";
import {ArrowRight} from "lucide-react";
import type {AppState} from "@/lib/types";
import type {PortfolioRiskResult} from "@/lib/portfolio-risk";
import type {TwQuoteCache} from "@/lib/market-data";
import {researchQuotes} from "@/lib/research-data";
import {dailyPriorityTasks,type PriorityTask} from "@/lib/daily-priority";
import {useSharedExposure} from "./shared-exposure";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
export function DailyPriority({state,risk,hidden=false,onTask}:{state:AppState;risk:PortfolioRiskResult;hidden?:boolean;onTask:(target:PriorityTask["target"])=>void}){
 const [quotes,setQuotes]=useState<TwQuoteCache|null>(null);
 const [expanded,setExpanded]=useState(false);
 const resume=useResumeRefreshKey(),hasTargets=Boolean(state.strategyLab?.targets.length);
 useEffect(()=>{if(!hasTargets||hidden)return;let active=true;void researchQuotes().then(q=>{if(active)setQuotes(q);},()=>{if(active)setQuotes(null);});return()=>{active=false;};},[hasTargets,hidden,resume]);
 const shared=useSharedExposure();
 const tasks=useMemo(()=>hidden?[]:dailyPriorityTasks(state,risk,quotes,new Date(),shared?.compositions??state.etfCompositions),[state,risk,quotes,hidden,shared?.compositions]);
 if(hidden)return <p className="text-xs pp-readable-muted">個人待辦明細已隱藏。</p>;
 return <section data-testid="daily-priority" className="space-y-1">
 <div className="flex justify-between items-center gap-2"><h2 className="text-sm font-semibold">投資待核對事項</h2><span className="text-xs pp-readable-muted">{tasks.length ? `${tasks.length} 類待核對` : "尚未完整核對"}</span></div>
 {tasks.length?tasks.slice(0,expanded?tasks.length:2).map(t=><button key={t.id} type="button" onClick={()=>onTask(t.target)} className="flex w-full min-h-11 items-center gap-2 rounded-lg border border-current/10 p-2 text-left"><span className="min-w-0 flex-1"><strong className="block text-xs">{t.title} · {t.count}</strong><span className="block break-words text-xs pp-readable-muted">{t.detail}</span></span><ArrowRight size={15} className="shrink-0"/></button>):<p className="text-xs pp-readable-muted">已執行的檢查未發現待辦；未涵蓋的資料（包含公告）仍可能需要核對，不代表沒有事項。</p>}
 {tasks.length>2&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>setExpanded(v=>!v)}>{expanded?"收起待辦":"查看其餘 "+(tasks.length-2)+" 類"}</button>}
 </section>;
}
