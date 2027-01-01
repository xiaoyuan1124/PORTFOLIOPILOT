"use client";
import {useEffect,useMemo,useState} from "react";
import {ArrowRight} from "lucide-react";
import type {AppState} from "@/lib/types";
import type {Density} from "@/lib/app-density";
import {homePriorityPresentation} from "@/lib/home-modules";
import type {PortfolioRiskResult} from "@/lib/portfolio-risk";
import type {TwQuoteCache} from "@/lib/market-data";
import {researchQuotes} from "@/lib/research-data";
import {dailyPriorityTasks,type PriorityTask} from "@/lib/daily-priority";
import {useSharedExposure} from "./shared-exposure";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
export function DailyPriority({state,risk,hidden=false,onTask,density="standard"}:{state:AppState;risk:PortfolioRiskResult;hidden?:boolean;density?:Density;onTask:(target:PriorityTask["target"])=>void}){
 const [quotes,setQuotes]=useState<TwQuoteCache|null>(null);
 const [expandedMode,setExpandedMode]=useState<Density|null>(null);
 const expanded=expandedMode===density;
 const presentation=homePriorityPresentation(density);
 const resume=useResumeRefreshKey(60_000,15*60_000),hasTargets=Boolean(state.strategyLab?.targets.length);
 useEffect(()=>{if(!hasTargets||hidden)return;let active=true;void researchQuotes().then(q=>{if(active)setQuotes(q);},()=>{if(active)setQuotes(null);});return()=>{active=false;};},[hasTargets,hidden,resume]);
 const shared=useSharedExposure();
 const tasks=useMemo(()=>hidden?[]:dailyPriorityTasks(state,risk,quotes,new Date(),shared?.compositions??state.etfCompositions),[state,risk,quotes,hidden,shared?.compositions]);
 if(hidden)return <p className="text-xs pp-readable-muted">個人待辦明細已隱藏。</p>;
 return <section data-testid="daily-priority" data-priority-mode={density} className="space-y-1">
 <div className="flex justify-between items-center gap-2"><h2 className="text-sm font-semibold">{presentation.heading}</h2><span className="text-xs pp-readable-muted">{tasks.length ? `${tasks.length} 類待核對` : "尚未完整核對"}</span></div>
 {presentation.showRiskMetrics&&<div data-testid="home-risk-metrics" className="space-y-1 rounded-lg border border-current/10 p-2">
  {risk.investedValueTwd>0?<><div className="grid grid-cols-2 gap-2 text-xs"><div><p className="pp-readable-muted">證券曝險覆蓋</p><strong className="tabular-nums">{risk.riskCoveragePct.toFixed(1)}%</strong></div><div><p className="pp-readable-muted">未解析 ETF / 總資產</p><strong className="tabular-nums">{risk.unresolvedEtfPct.toFixed(1)}%</strong></div><div><p className="pp-readable-muted">已知前五公司 / 總資產</p><strong className="tabular-nums">{risk.resolvedCompanyValueTwd>0?risk.top5CompanyPct.toFixed(1)+"%":"—"}</strong></div><div><p className="pp-readable-muted">已知前三產業 / 總資產</p><strong className="tabular-nums">{risk.resolvedCompanyValueTwd>0?risk.top3SectorPct.toFixed(1)+"%":"—"}</strong></div></div><p className="text-xs pp-readable-muted">依目前估值與已核對成分；未知曝險不猜測。</p></>:<p className="text-xs pp-readable-muted">尚無證券部位，無法計算集中度。</p>}
  {risk.investedValueTwd>0&&!tasks.some(t=>t.target==="risk")&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>onTask("risk")}>查看完整曝險</button>}
 </div>}
 {tasks.length?tasks.slice(0,expanded?tasks.length:presentation.initialLimit).map(t=><button key={t.id} type="button" onClick={()=>onTask(t.target)} className="flex w-full min-h-11 items-center gap-2 rounded-lg border border-current/10 p-2 text-left"><span className="min-w-0 flex-1"><strong className="block text-xs">{t.title} · {t.count}</strong><span className="block break-words text-xs pp-readable-muted">{t.detail}</span></span><ArrowRight size={15} className="shrink-0"/></button>):<p className="text-xs pp-readable-muted">{density==="comfortable"?"目前已執行的核對沒有待辦。先確認行情日期與公告，不代表沒有其他風險。":"已執行的檢查未發現待辦；未涵蓋的資料（包含公告）仍可能需要核對，不代表沒有事項。"}</p>}
 {tasks.length>presentation.initialLimit&&<button type="button" aria-expanded={expanded} className="min-h-11 text-xs underline" onClick={()=>setExpandedMode(expanded?null:density)}>{expanded?"收起待辦":"查看其餘 "+(tasks.length-presentation.initialLimit)+" 類"}</button>}
 </section>;
}
