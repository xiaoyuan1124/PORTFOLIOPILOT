"use client";
import {snapshotCoverage,snapshotPlot,snapshotDateTicks,snapshotComparisonLabel} from "@/lib/snapshot-history";
import {NavAxisTick} from "./nav-axis-tick";
import {useMemo,useState,type ReactNode} from "react";
import {DEFAULT_HOME,type HomePreferences,type HomeModule} from "@/lib/home-modules";
import {MarketStatusCenter} from "./market-status-center";
import {DailyPriority} from "./daily-priority";
import {dailyPriorityTasks,type PriorityTask} from "@/lib/daily-priority";
import {Area,AreaChart,ResponsiveContainer,Tooltip,XAxis,YAxis,CartesianGrid} from "recharts";
import {ArrowRight,Eye,EyeOff} from "lucide-react";
import type {AppState} from "@/lib/types";
import {allocationByAccount,dailySnapshotDelta,localDateKey,officialPriceCoverage,portfolioCashSummary,portfolioSummary,snapshotsForRange,snapshotsThroughDate,type SnapshotRange} from "@/lib/calc";
import {calculatePortfolioRisk} from "@/lib/portfolio-risk";
import {chartScale,formatAxis,exactMoney} from "@/lib/chart-scale";
import {money,percent} from "@/lib/utils";
import {WorkbenchMarket} from "./workbench-market";
import {Card,CardContent} from "./ui";
import type {PortfolioTab} from "./portfolio";
import {HomeModuleStack} from "./home-module-stack";
import {DENSITIES,EXPERIENCE,resolveTodayPanel,type Density,type TodayPanel} from "@/lib/app-density";

const ranges:[SnapshotRange,string][]=[["1M","1月"],["3M","3月"],["YTD","今年"],["1Y","1年"],["ALL","全部"]];
export function WorkbenchHome({state,onAsset,homePrefs=DEFAULT_HOME,onTask,navRecovery,density="standard",onDensityChange}:{state:AppState;density?:Density;onDensityChange?:(next:Density)=>void;navRecovery?:ReactNode;homePrefs?:HomePreferences;onTask:(target:PriorityTask["target"])=>void;onAsset:(tab:PortfolioTab)=>void}){
  const [choice,setChoice]=useState<TodayPanel|null>(null);
  const visible=homePrefs.order.filter(id=>id!=="drivers"&&!homePrefs.hidden.includes(id));
  const panel=resolveTodayPanel(density,choice,visible);
  const [range,setRange]=useState<SnapshotRange>("3M");
  const [hidden,setHidden]=useState(false);
  const [chartMetric,setChartMetric]=useState<"total"|"cost"|"gain">("total");
  const today=localDateKey();
  const summary=portfolioSummary(state.holdings,state.usdTwd);
  const cash=portfolioCashSummary(state.holdings,state.usdTwd);
  const risk=calculatePortfolioRisk(state.holdings,state.etfCompositions,state.usdTwd);
  const coverage=officialPriceCoverage(state.holdings);
  const accounts=allocationByAccount(state.holdings,state.usdTwd);
  const guideTask=density==="comfortable"&&!hidden?dailyPriorityTasks(state,risk,null)[0]:undefined;
  const current=useMemo(()=>snapshotsThroughDate(state.snapshots,today),[state.snapshots,today]);
  const daily=dailySnapshotDelta(current);
  const trend=useMemo(()=>snapshotsForRange(current,range).map(s=>({date:s.date,value:s[chartMetric]})),[current,range,chartMetric]);
  const mask=(n:number)=>hidden?"••••••":money(n);
  const scale=chartScale(trend.map(s=>s.value),6,1);
  const plot=snapshotPlot(trend),coverageHistory=snapshotCoverage(snapshotsForRange(current,range));
  const [assetDate,setAssetDate]=useState<string|null>(null);
  const selectedAsset=trend.find(p=>p.date===assetDate)??trend.at(-1);
  const modules:Record<HomeModule,ReactNode>={drivers:null,priority:(<Card className="workbench-priority min-w-0"><CardContent className="space-y-2 p-4">
      <DailyPriority state={state} risk={risk} hidden={hidden} onTask={onTask} density={density}/>
    {homePrefs.hidden.includes("market")&&<MarketStatusCenter/>}
    </CardContent></Card>),market:(<div className="workbench-market min-w-0"><WorkbenchMarket/></div>),allocation:(<Card className="workbench-home-wide min-w-0 pp-today-allocation"><CardContent className="space-y-2 p-4">
      <details open={panel==="allocation"?true:undefined}><summary className="min-h-11 flex items-center cursor-pointer text-sm font-semibold">帳戶與產業配置</summary>
        {hidden?<p className="mt-3 text-xs opacity-65">資產明細已隱藏。</p>:<div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-semibold">帳戶分布</h3>{accounts.map(x=><div key={x.name} className="workbench-link-row"><span className="min-w-0 flex-1 break-words text-xs">{x.name}</span><span className="text-xs tabular-nums">{money(x.value)} · {x.pct.toFixed(1)}%</span></div>)}{!accounts.length?<p className="text-xs opacity-65">尚無帳戶</p>:null}</div>
          <div><h3 className="mb-2 text-sm font-semibold">真實產業曝險</h3>{risk.sectorExposures.slice(0,6).map(x=><div className="workbench-link-row" key={x.key}><span className="min-w-0 flex-1 break-words text-xs">{x.label}</span><span className="text-xs tabular-nums">{x.portfolioPct.toFixed(1)}%</span></div>)}<p className="mt-2 text-xs opacity-65">已知成分覆蓋 {risk.riskCoveragePct.toFixed(1)}%</p><button type="button" onClick={()=>onAsset("lookthrough")} className="min-h-10 text-xs underline">完整 ETF 穿透</button></div>
        </div>}
      </details>
      <details><summary className="min-h-11 flex items-center cursor-pointer text-xs opacity-90">資料與計算依據</summary><p className="mt-2 text-xs leading-5 opacity-70">使用既有本機持股、匯率與官方 TWSE／TPEx／MOPS 快取。淨值包含入出金；投資報酬請查看資產・績效。此頁非即時報價或交易建議。</p></details>
    </CardContent></Card>)};
  return <div className="workbench-home pp-home-page pp-today-focused" data-testid="workbench-home" data-experience={density} data-today-panel={panel}>
    {state.dataMode==="demo"?<p role="status" className="workbench-home-wide rounded-lg border border-amber-500/30 p-3 text-xs">DEMO 示範資料，並非真實資產。</p>:null}
    <div className="pp-today-toolbar"><div role="group" aria-label="今日區段" className="pp-today-tabs">{([...(density==="standard"?[["all","總覽"] as const]:[]),["assets","資產走勢"] as const,...visible.map(id=>[id,id==="priority"?"待辦與風險":id==="market"?"市場":"配置"] as const)]).map(([id,label])=><button type="button" key={id} aria-pressed={panel===id} onClick={()=>setChoice(id as TodayPanel)}>{label}</button>)}</div>{onDensityChange&&<label className="pp-today-mode text-xs"><span className="sr-only">閱覽模式</span><select aria-label="閱覽模式" className="field min-h-11" value={density} onChange={e=>{setChoice(null);onDensityChange(e.target.value as Density);}}>{DENSITIES.map(id=><option value={id} key={id}>{EXPERIENCE[id].label}</option>)}</select></label>}</div>
    <div className="pp-today-workspace">
    <div className="pp-home-core" data-testid="today-asset-core"><Card className="workbench-networth pp-today-hero min-w-0" data-testid="today-hero"><CardContent className="space-y-2 p-4">
      <div className="pp-today-hero-heading flex items-center justify-between"><h2 className="text-sm font-medium">總資產淨值</h2><button type="button" className="grid h-11 w-11 place-items-center" aria-label={hidden?"顯示資產金額":"隱藏資產金額"} onClick={()=>setHidden(v=>!v)}>{hidden?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
      <p key={mask(summary.total)} className="pp-motion-value pp-today-amount break-words font-semibold tabular-nums" data-testid="workbench-networth">{mask(summary.total)}</p>
      {!hidden&&coverage.total>0&&<p className="text-xs pp-readable-muted">台股估值：{coverage.newestDate?(coverage.aligned?coverage.newestDate:coverage.oldestDate+" 至 "+coverage.newestDate)+" 收盤":"尚無官方收盤價"}{coverage.manualOrUnknown>0?" · "+coverage.manualOrUnknown+" 檔手動／未匹配":""}{current.at(-1)?.provisional?" · 今日暫估":""}</p>}
      <p className="text-xs opacity-90">{daily?snapshotComparisonLabel(current)+" "+(hidden?"••••":percent(daily.pct)):"尚無可比較的日快照"} · 含入出金，非投資報酬</p>
      <div data-testid="asset-key-metrics" className="pp-today-metrics">{[["目前成本",summary.cost],["未實現損益",summary.gain],["現金水位",cash.cash]].map(([label,value])=><div key={String(label)} className="pp-today-metric min-w-0"><p className="text-xs pp-readable-muted">{label}</p><strong className={"block break-words text-sm tabular-nums "+(!hidden&&label==="未實現損益"?(Number(value)>0?"wb-price-up":Number(value)<0?"wb-price-down":""):"")}>{mask(Number(value))}</strong></div>)}</div>
      {density==="comfortable"&&!hidden&&<p className="text-xs pp-readable-muted">淨值＝目前持股＋現金；未實現損益是尚未賣出的帳面盈虧。</p>}
      {density==="professional"&&!hidden&&<div className="pp-today-confidence" data-testid="today-confidence"><div><p className="text-xs pp-readable-muted">官方台股價格來源</p><strong>{coverage.total?coverage.covered+"/"+coverage.total+" 檔":"—"}</strong></div><div><p className="text-xs pp-readable-muted">證券穿透覆蓋</p><strong>{risk.investedValueTwd>0?risk.riskCoveragePct.toFixed(1)+"%":"—"}</strong></div></div>}
      <div className="pp-today-actions" data-testid="today-asset-actions"><button type="button" data-action-id="portfolio.holdings" onClick={()=>onAsset("holdings")} className="pp-today-primary min-h-11 text-xs font-medium">前往資產・持股</button><button type="button" data-action-id="portfolio.performance" onClick={()=>onAsset("performance")} className="pp-today-secondary-action min-h-11 text-xs">查看投資報酬</button></div>
    </CardContent></Card>
    {guideTask&&<Card className="pp-today-guide" data-testid="today-guide"><CardContent className="p-3"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">下一步先核對</h2><span className="text-xs pp-readable-muted">依目前資料</span></div><button type="button" onClick={()=>onTask(guideTask.target)} className="pp-today-guide-action"><span className="min-w-0 text-left"><strong className="block text-sm">{guideTask.title}</strong><span className="block break-words text-xs pp-readable-muted">{guideTask.detail}</span></span><ArrowRight size={17} className="shrink-0"/></button></CardContent></Card>}
    <Card className="pp-today-trend min-w-0" data-testid="today-trend"><CardContent className="space-y-2 p-4">
      <div className="pp-today-trend-heading"><h2 className="text-sm font-semibold">{density==="comfortable"?"資產如何變化":"資產歷史走勢"}</h2><span className="text-xs pp-readable-muted">{hidden?"":trend.length+" 筆快照"}</span></div>
      {!hidden&&current.length>1&&<div className="pp-today-chart-controls"><div className="workbench-subtabs" role="group" aria-label="資產圖表指標">{[["total","淨值"],["cost","目前成本"],["gain","未實現損益"]].map(([k,label])=><button key={k} type="button" aria-pressed={chartMetric===k} onClick={()=>setChartMetric(k as typeof chartMetric)}>{label}</button>)}</div>
      <div className="workbench-subtabs" role="group" aria-label="淨值期間">{ranges.map(([key,label])=><button key={key} type="button" aria-pressed={range===key} onClick={()=>setRange(key)}>{label}</button>)}</div></div>}
      <div className={hidden||trend.length<2?"min-w-0 py-2":"pp-today-chart min-w-0"}>{hidden?<div className="grid h-full place-items-center text-xs opacity-65">資產圖表已隱藏</div>:trend.length>1?<ResponsiveContainer width="100%" height="100%"><AreaChart data={plot} margin={{top:8,left:0,right:4,bottom:0}}><CartesianGrid strokeDasharray="3 3" opacity={.15} vertical={false}/><XAxis dataKey="time" type="number" domain={["dataMin","dataMax"]} ticks={snapshotDateTicks(trend)} interval={0} padding={{left:12,right:12}} tickFormatter={v=>new Date(Number(v)).toISOString().slice(5,10)} tick={<NavAxisTick/>} minTickGap={24} axisLine={false} tickLine={false}/><YAxis width={76} domain={scale.domain} ticks={scale.ticks} tick={{fontSize:10,fill:"var(--pp-chart-muted)"}} tickFormatter={v=>formatAxis(Number(v),scale.step)} axisLine={false} tickLine={false}/><Tooltip labelFormatter={(_,payload)=>payload?.[0]?.payload?.date??""} formatter={v=>exactMoney(Number(v))} contentStyle={{background:"var(--pp-chart-tooltip-bg)",color:"var(--pp-chart-tooltip-text)",fontSize:12}}/><Area connectNulls={false} dot={coverageHistory.missing>0&&trend.length<=120} dataKey="value" name={chartMetric==="total"?"資產淨值":chartMetric==="cost"?"目前成本":"未實現損益"} type="linear" stroke="var(--pp-today-accent)" fill="var(--pp-today-accent)" fillOpacity={.10} strokeWidth={2} isAnimationActive={false}/></AreaChart></ResponsiveContainer>:<div className="grid h-full place-items-center text-center text-xs opacity-65">累積兩筆日期快照後顯示走勢。</div>}</div>
      {!hidden&&selectedAsset&&<div className="text-xs" data-testid="asset-selected-value"><p>{selectedAsset.date} · <strong>{exactMoney(selectedAsset.value)}</strong>{current.find(s=>s.date===selectedAsset.date)?.origin==="reconstructed"?(current.find(s=>s.date===selectedAsset.date)?.inventoryBasis==="confirmed_inventory"?" · 歷史收盤回推（庫存已確認）":" · 歷史收盤回推"):current.find(s=>s.date===selectedAsset.date)?.provisional?" · 暫估（待收盤）":""} · 刻度 {formatAxis(scale.step,scale.step)} 元</p>{trend.length>1&&<input aria-label="查看資產日期" type="range" className="w-full min-h-11 accent-[#54836c]" min={0} max={trend.length-1} value={trend.indexOf(selectedAsset)} onChange={e=>setAssetDate(trend[Number(e.target.value)]?.date??null)}/>}</div>}

      {!hidden&&coverageHistory.missing>0&&<p role="status" data-testid="snapshot-gap-notice" className="text-xs text-amber-700 dark:text-amber-300">缺 {coverageHistory.missing} 日資產淨值；以當日官方收盤價逐檔補算，不使用插值。</p>}
      <div hidden={hidden} className={hidden?"hidden":"contents"}>{navRecovery}</div>
      {current.length!==state.snapshots.length?<p role="status" className="text-xs text-amber-700 dark:text-amber-300">已排除未來日期的淨值快照。</p>:null}
    </CardContent></Card></div>
    <HomeModuleStack prefs={homePrefs} modules={modules} focused selected={panel==="all"?undefined:panel==="assets"?"priority":panel}/>
    </div>
  </div>;
}
