"use client";
import type {Density} from "@/lib/app-density";
import {snapshotCoverage,snapshotPlot,snapshotDateTicks,snapshotComparisonLabel} from "@/lib/snapshot-history";
import {NavAxisTick} from "./nav-axis-tick";
import {NavSelection} from "./nav-selection";
import {useNavChartTap} from "./use-nav-chart-tap";
import {useMemo,useState,type ReactNode} from "react";
import {DEFAULT_HOME,homePriorityPresentation,type HomePreferences,type HomeModule} from "@/lib/home-modules";
import {MarketStatusCenter} from "./market-status-center";
import {DailyPriority} from "./daily-priority";
import {dailyPriorityTasks,type PriorityTask} from "@/lib/daily-priority";
import {Area,AreaChart, ReferenceLine, ResponsiveContainer,Tooltip,XAxis,YAxis,CartesianGrid} from "recharts";
import {Eye,EyeOff} from "lucide-react";
import type {AppState} from "@/lib/types";
import {dailySnapshotDelta,localDateKey,officialPriceCoverage,portfolioStateSummary,snapshotsForRange,snapshotsThroughDate,type SnapshotRange} from "@/lib/calc";
import {calculatePortfolioRisk} from "@/lib/portfolio-risk";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import {chartScale,formatAxis,exactMoney} from "@/lib/chart-scale";
import {money,percent} from "@/lib/utils";
import {DailyPortfolioDrivers} from "./daily-portfolio-drivers";
import {WorkbenchMarket} from "./workbench-market";
import {Card,CardContent} from "./ui";
import type {PortfolioTab} from "./portfolio";
import {HomeFocus,useHomeQuotes} from "./home-focus";
import {HomeModuleStack} from "./home-module-stack";

const ranges:[SnapshotRange,string][]=[["1M","1月"],["3M","3月"],["YTD","今年"],["1Y","1年"],["ALL","全部"]];
export function WorkbenchHome({state,onNavigate,onAsset,homePrefs=DEFAULT_HOME,onOpenEvents,onTask,navRecovery,density="standard"}:{state:AppState;onChange:(state:AppState)=>boolean;navRecovery?:ReactNode;homePrefs?:HomePreferences;density?:Density;onOpenEvents?:()=>void;onTask:(target:PriorityTask["target"])=>void;onNavigate:(section:"portfolio"|"research"|"lab",key?:string,type?:"stock"|"etf")=>void;onAsset:(tab:PortfolioTab)=>void}){
  const [range,setRange]=useState<SnapshotRange>("3M");
  const [hidden,setHidden]=useState(false);
  const [chartRequested,setChartRequested]=useState(false);
  const showTrend=homePriorityPresentation(density).chartInitiallyExpanded||chartRequested;
  const today=localDateKey();
  const summary=portfolioStateSummary(state);
  const securitiesOnly=state.activities.some(a=>a.settlement?.status==="untracked");
  const shared=useSharedExposure();
  const risk=calculatePortfolioRisk(state.holdings,shared?.compositions??state.etfCompositions,state.usdTwd);
  const quoteData=useHomeQuotes(!hidden);
  const priorityTasks=hidden?[]:dailyPriorityTasks(state,risk,quoteData.quotes,new Date(),shared?.compositions??state.etfCompositions);
  const coverage=officialPriceCoverage(state.holdings);
  const current=useMemo(()=>snapshotsThroughDate(state.snapshots,today),[state.snapshots,today]);
  const daily=dailySnapshotDelta(current);
  const trend=useMemo(()=>snapshotsForRange(current,range).map(s=>({date:s.date,value:s.total})),[current,range]);
  const mask=(n:number)=>hidden?"••••••":money(n);
  const scale=chartScale(trend.map(s=>s.value),6,1);
  const plot=snapshotPlot(trend),coverageHistory=snapshotCoverage(snapshotsForRange(current,range));
  const [assetDate,setAssetDate]=useState<string|null>(null);
  const navTap=useNavChartTap(trend,setAssetDate);
  const selectedAsset=trend.find(p=>p.date===assetDate)??trend.at(-1);
  const modules:Record<HomeModule,ReactNode>={drivers:(<div className="workbench-drivers min-w-0">{hidden?<Card><CardContent className="p-4 text-xs">今日損益貢獻已隱藏。</CardContent></Card>:<DailyPortfolioDrivers state={state} quoteData={quoteData} density={density} onNavigate={onNavigate} onOpenEvents={onOpenEvents}/>}</div>),priority:(<Card className="workbench-priority min-w-0"><CardContent className="space-y-2 p-4">
      <DailyPriority tasks={priorityTasks} risk={risk} hidden={hidden} onTask={onTask} density={density}/>{!hidden&&<SharedExposureNote/>}

    </CardContent></Card>),market:(<div className="workbench-market min-w-0"><WorkbenchMarket/></div>)};
  return <div className="workbench-home pp-home-page" data-testid="workbench-home">
    {state.dataMode==="demo"?<p role="status" className="workbench-home-wide rounded-lg border border-amber-500/30 p-3 text-xs">DEMO 示範資料，並非真實資產。</p>:null}
    <MarketStatusCenter/>
      <div className="pp-home-core"><Card className="workbench-networth min-w-0"><CardContent className="space-y-2 p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-medium opacity-70">{securitiesOnly?"投資資產淨值":"總資產淨值"}</h2><button type="button" className="grid h-11 w-11 place-items-center" aria-label={hidden?"顯示資產金額":"隱藏資產金額"} onClick={()=>setHidden(v=>!v)}>{hidden?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
      <p key={mask(summary.total)} className="pp-financial-value pp-motion-value text-3xl font-semibold tabular-nums sm:text-4xl" data-testid="workbench-networth">{mask(summary.total)}</p>
      {!hidden&&coverage.total>0&&<p className="text-xs pp-readable-muted">台股估值：{coverage.newestDate?(coverage.aligned?coverage.newestDate:coverage.oldestDate+" 至 "+coverage.newestDate)+" 收盤":"尚無官方收盤價"}{coverage.manualOrUnknown>0?" · "+coverage.manualOrUnknown+" 檔手動／未匹配":""}{current.at(-1)?.provisional?" · 今日暫估":""}</p>}
      <p className="text-xs opacity-90">{daily?snapshotComparisonLabel(current):"尚無可比較的日快照"} · {securitiesOnly?"含成交投入與出金，非投資報酬":"含入出金，非投資報酬"}</p>
      <div data-testid="asset-key-metrics" className="grid grid-cols-2 gap-2 border-t border-current/10 pt-3"><div><p className="text-xs pp-readable-muted">最近兩筆淨值差額</p><strong className="tabular-nums">{daily?mask(daily.amount):"—"}</strong></div><div><p className="text-xs pp-readable-muted">淨值變動率</p><strong className="tabular-nums">{daily?(hidden?"••••":percent(daily.pct)):"—"}</strong></div></div>
      <HomeFocus state={state} quoteData={quoteData} tasks={priorityTasks} onTask={onTask} showImpact={!homePrefs.hidden.includes("drivers")} hidden={hidden}/>
      {density==="comfortable"&&!hidden&&<button type="button" aria-expanded={showTrend} className="min-h-11 text-left text-xs underline underline-offset-2" onClick={()=>setChartRequested(v=>!v)}>{showTrend?"收起資產走勢":"查看資產走勢"}</button>}
      {showTrend&&<div data-testid="home-nav-details" className="space-y-2">
      {!hidden&&current.length>1&&<>      <div className="workbench-subtabs" role="group" aria-label="淨值期間">{ranges.map(([key,label])=><button key={key} type="button" aria-pressed={range===key} onClick={()=>{setRange(key);setAssetDate(null);}}>{label}</button>)}</div></>}
      <div {...navTap} className={hidden||trend.length<2?"min-w-0 py-2":"pp-nav-chart h-44 min-w-0 md:h-64"}>{hidden?<div className="grid h-full place-items-center text-xs opacity-65">資產圖表已隱藏</div>:trend.length>1?<ResponsiveContainer width="100%" height="100%"><AreaChart data={plot} margin={{top:8,left:0,right:4,bottom:0}}><CartesianGrid strokeDasharray="3 3" opacity={.15} vertical={false}/><XAxis dataKey="time" type="number" domain={["dataMin","dataMax"]} ticks={snapshotDateTicks(trend)} interval={0} padding={{left:12,right:12}} tickFormatter={v=>new Date(Number(v)).toISOString().slice(5,10)} tick={<NavAxisTick/>} minTickGap={24} axisLine={false} tickLine={false}/><YAxis width={76} domain={scale.domain} ticks={scale.ticks} tick={{fontSize:10,fill:"var(--pp-chart-muted)"}} tickFormatter={v=>formatAxis(Number(v),scale.step)} axisLine={false} tickLine={false}/><Tooltip labelFormatter={(_,payload)=>payload?.[0]?.payload?.date??""} formatter={v=>exactMoney(Number(v))} contentStyle={{background:"var(--pp-chart-tooltip-bg)",color:"var(--pp-chart-tooltip-text)",fontSize:12}}/><Area connectNulls={false} dot={coverageHistory.missing>0&&trend.length<=120} dataKey="value" name="資產淨值" stroke="var(--pp-nav-stroke)" fill="var(--pp-nav-stroke)" fillOpacity={.12} strokeWidth={2} isAnimationActive={false}/>{selectedAsset&&<ReferenceLine x={Date.parse(selectedAsset.date+"T00:00:00Z")} stroke="var(--pp-chart-muted)" strokeDasharray="4 3" strokeOpacity={.85} ifOverflow="discard"/>}</AreaChart></ResponsiveContainer>:<div className="grid h-full place-items-center text-center text-xs opacity-65">累積兩筆日期快照後顯示走勢。</div>}</div>
       {!hidden&&<NavSelection points={trend} date={assetDate} onSelect={setAssetDate} snapshots={current} step={scale.step}/>}

      </div>}
      {!hidden&&coverageHistory.missing>0&&<p role="status" data-testid="snapshot-gap-notice" className="text-xs text-amber-700 dark:text-amber-300">缺 {coverageHistory.missing} 日資產淨值；以當日官方收盤價逐檔補算，不使用插值。</p>}
      <div hidden={hidden} className={hidden?"hidden":"contents"}>{navRecovery}</div>
      {current.length!==state.snapshots.length?<p role="status" className="text-xs text-amber-700 dark:text-amber-300">已排除未來日期的淨值快照。</p>:null}
      <button type="button" data-action-id="portfolio.performance" onClick={()=>onAsset("performance")} className="min-h-11 text-left text-xs underline underline-offset-2">查看扣除入出金影響的投資報酬</button>
    </CardContent></Card></div>
    <HomeModuleStack prefs={homePrefs} modules={modules} density={density}/>
  </div>;
}
