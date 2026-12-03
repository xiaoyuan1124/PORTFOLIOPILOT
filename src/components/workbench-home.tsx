"use client";
import {snapshotCoverage,snapshotPlot,snapshotDateTicks,snapshotComparisonLabel} from "@/lib/snapshot-history";
import {NavAxisTick} from "./nav-axis-tick";
import {Fragment,useMemo,useState,type ReactNode} from "react";
import {DEFAULT_HOME,defaultHomeLayout,type HomePreferences,type HomeModule} from "@/lib/home-modules";
import {MarketStatusCenter} from "./market-status-center";
import {Area,AreaChart,ResponsiveContainer,Tooltip,XAxis,YAxis,CartesianGrid} from "recharts";
import {ArrowRight,Eye,EyeOff,ShieldAlert,Wallet} from "lucide-react";
import type {AppState} from "@/lib/types";
import {allocationByAccount,dailySnapshotDelta,localDateKey,officialPriceCoverage,portfolioCashSummary,portfolioSummary,snapshotsForRange,snapshotsThroughDate,topHoldings,type SnapshotRange} from "@/lib/calc";
import {calculatePortfolioRisk} from "@/lib/portfolio-risk";
import {chartScale,formatAxis,exactMoney} from "@/lib/chart-scale";
import {money,percent} from "@/lib/utils";
import {DailyPortfolioDrivers} from "./daily-portfolio-drivers";
import {WorkbenchMarket} from "./workbench-market";
import {Card,CardContent} from "./ui";
import type {PortfolioTab} from "./portfolio";

const ranges:[SnapshotRange,string][]=[["1M","1月"],["3M","3月"],["YTD","今年"],["1Y","1年"],["ALL","全部"]];
export function WorkbenchHome({state,onNavigate,onAsset,homePrefs=DEFAULT_HOME,onOpenEvents}:{state:AppState;homePrefs?:HomePreferences;onOpenEvents?:()=>void;onNavigate:(section:"portfolio"|"research"|"lab",key?:string,type?:"stock"|"etf")=>void;onAsset:(tab:PortfolioTab)=>void}){
  const [range,setRange]=useState<SnapshotRange>("3M");
  const [hidden,setHidden]=useState(false);
  const [chartMetric,setChartMetric]=useState<"total"|"cost"|"gain">("total");
  const today=localDateKey();
  const summary=portfolioSummary(state.holdings,state.usdTwd);
  const cash=portfolioCashSummary(state.holdings,state.usdTwd);
  const risk=calculatePortfolioRisk(state.holdings,state.etfCompositions,state.usdTwd);
  const coverage=officialPriceCoverage(state.holdings);
  const accounts=allocationByAccount(state.holdings,state.usdTwd);
  const positions=topHoldings(state.holdings,state.usdTwd,5);
  const current=useMemo(()=>snapshotsThroughDate(state.snapshots,today),[state.snapshots,today]);
  const daily=dailySnapshotDelta(current);
  const trend=useMemo(()=>snapshotsForRange(current,range).map(s=>({date:s.date,value:s[chartMetric]})),[current,range,chartMetric]);
  const mask=(n:number)=>hidden?"••••••":money(n);
  const scale=chartScale(trend.map(s=>s.value),6,1);
  const plot=snapshotPlot(trend),coverageHistory=snapshotCoverage(snapshotsForRange(current,range));
  const [assetDate,setAssetDate]=useState<string|null>(null);
  const selectedAsset=trend.find(p=>p.date===assetDate)??trend.at(-1);
  const modules:Record<HomeModule,ReactNode>={drivers:(<div className="workbench-drivers min-w-0">{hidden?<Card><CardContent className="p-4 text-xs">今日損益貢獻已隱藏。</CardContent></Card>:<DailyPortfolioDrivers state={state} onNavigate={onNavigate} onOpenEvents={onOpenEvents}/>}</div>),priority:(<Card className="workbench-priority min-w-0"><CardContent className="space-y-2 p-4">
      <h2 className="text-sm font-semibold">需要注意</h2>
      <button type="button" data-action-id="portfolio.risk" onClick={()=>onAsset("risk")} className="workbench-link-row"><ShieldAlert size={18}/><span className="min-w-0 flex-1"><strong className="block text-sm">最大公司曝險</strong><span className="block break-words text-xs opacity-70">{hidden?"金額及比重已隱藏":risk.largestCompany?risk.largestCompany.name+" · "+risk.largestCompany.portfolioPct.toFixed(1)+"%":"尚無持股"}</span></span><ArrowRight size={15}/></button>
      <button type="button" data-action-id="holdings" onClick={()=>onAsset("holdings")} className="workbench-link-row"><Wallet size={18}/><span className="min-w-0 flex-1"><strong className="block text-sm">官方台股報價</strong><span className="block text-xs opacity-70">{coverage.covered}/{coverage.total} 檔有官方價格</span>{coverage.manualOrUnknown>0||(coverage.covered>0&&!coverage.aligned)?<span className="block text-xs text-amber-700 dark:text-amber-300">來源或交易日不一致，請核對。</span>:null}</span><ArrowRight size={15}/></button>
    {homePrefs.hidden.includes("market")&&<MarketStatusCenter/>}
    </CardContent></Card>),market:(<div className="workbench-market min-w-0"><WorkbenchMarket/></div>),allocation:(<Card className="workbench-home-wide min-w-0"><CardContent className="space-y-2 p-4">
      <details><summary className="min-h-11 flex items-center cursor-pointer text-sm font-semibold">帳戶、產業與最大持股</summary>
        {hidden?<p className="mt-3 text-xs opacity-65">資產明細已隱藏。</p>:<div className="mt-3 grid gap-4 lg:grid-cols-3">
          <div><h3 className="mb-2 text-sm font-semibold">帳戶分布</h3>{accounts.map(x=><div key={x.name} className="workbench-link-row"><span className="min-w-0 flex-1 break-words text-xs">{x.name}</span><span className="text-xs tabular-nums">{money(x.value)} · {x.pct.toFixed(1)}%</span></div>)}{!accounts.length?<p className="text-xs opacity-65">尚無帳戶</p>:null}</div>
          <div><h3 className="mb-2 text-sm font-semibold">真實產業曝險</h3>{risk.sectorExposures.slice(0,6).map(x=><div className="workbench-link-row" key={x.key}><span className="min-w-0 flex-1 break-words text-xs">{x.label}</span><span className="text-xs tabular-nums">{x.portfolioPct.toFixed(1)}%</span></div>)}<p className="mt-2 text-xs opacity-65">已知成分覆蓋 {risk.riskCoveragePct.toFixed(1)}%</p><button type="button" onClick={()=>onAsset("lookthrough")} className="min-h-10 text-xs underline">完整 ETF 穿透</button></div>
          <div><h3 className="mb-2 text-sm font-semibold">最大持股</h3>{positions.map(x=><button type="button" key={x.holding.id} className="workbench-link-row" onClick={()=>{const venue=x.holding.priceSource;if(x.holding.market==="TW"&&(venue==="TWSE"||venue==="TPEx"))onNavigate("research",venue+":"+x.holding.symbol,x.holding.type==="etf"?"etf":"stock");else onAsset("holdings");}}><span className="min-w-0 flex-1 break-words text-left text-xs">{x.holding.symbol} {x.holding.name}</span><span className="text-xs">{x.pct.toFixed(1)}%</span></button>)}</div>
        </div>}
      </details>
      <details><summary className="min-h-11 flex items-center cursor-pointer text-xs opacity-90">資料與計算依據</summary><p className="mt-2 text-xs leading-5 opacity-70">使用既有本機持股、匯率與官方 TWSE／TPEx／MOPS 快取。淨值包含入出金；投資報酬請查看資產・績效。此頁非即時報價或交易建議。</p></details>
    </CardContent></Card>)};
  return <div className={"workbench-home"+(defaultHomeLayout(homePrefs)?"":" workbench-home-custom")} data-testid="workbench-home">
    {state.dataMode==="demo"?<p role="status" className="workbench-home-wide rounded-lg border border-amber-500/30 p-3 text-xs">DEMO 示範資料，並非真實資產。</p>:null}
    <Card className="workbench-networth min-w-0"><CardContent className="space-y-2 p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-medium opacity-70">總資產淨值</h2><button type="button" className="grid h-11 w-11 place-items-center" aria-label={hidden?"顯示資產金額":"隱藏資產金額"} onClick={()=>setHidden(v=>!v)}>{hidden?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
      <p className="break-all text-3xl font-semibold tabular-nums sm:text-4xl" data-testid="workbench-networth">{mask(summary.total)}</p>
      {!hidden&&coverage.total>0&&<p className="text-xs pp-readable-muted">台股估值：{coverage.newestDate?(coverage.aligned?coverage.newestDate:coverage.oldestDate+" 至 "+coverage.newestDate)+" 收盤":"尚無官方收盤價"}{coverage.manualOrUnknown>0?" · "+coverage.manualOrUnknown+" 檔手動／未匹配":""}{current.at(-1)?.provisional?" · 今日暫估":""}</p>}
      <p className="text-xs opacity-90">{daily?snapshotComparisonLabel(current)+" "+(hidden?"••••":percent(daily.pct)):"尚無可比較的日快照"} · 含入出金，非投資報酬</p>
      {!hidden&&current.length>1&&<><div className="workbench-subtabs" role="group" aria-label="資產圖表指標">{[["total","淨值"],["cost","目前成本"],["gain","未實現損益"]].map(([k,label])=><button key={k} type="button" aria-pressed={chartMetric===k} onClick={()=>setChartMetric(k as typeof chartMetric)}>{label}</button>)}</div>
      <div className="workbench-subtabs" role="group" aria-label="淨值期間">{ranges.map(([key,label])=><button key={key} type="button" aria-pressed={range===key} onClick={()=>setRange(key)}>{label}</button>)}</div></>}
      <div className={hidden||trend.length<2?"min-w-0 py-2":"h-44 min-w-0 md:h-64"}>{hidden?<div className="grid h-full place-items-center text-xs opacity-65">資產圖表已隱藏</div>:trend.length>1?<ResponsiveContainer width="100%" height="100%"><AreaChart data={plot} margin={{top:8,left:0,right:4,bottom:0}}><CartesianGrid strokeDasharray="3 3" opacity={.15} vertical={false}/><XAxis dataKey="time" type="number" domain={["dataMin","dataMax"]} ticks={snapshotDateTicks(trend)} interval={0} padding={{left:12,right:12}} tickFormatter={v=>new Date(Number(v)).toISOString().slice(5,10)} tick={<NavAxisTick/>} minTickGap={24} axisLine={false} tickLine={false}/><YAxis width={76} domain={scale.domain} ticks={scale.ticks} tick={{fontSize:10,fill:"var(--pp-chart-muted)"}} tickFormatter={v=>formatAxis(Number(v),scale.step)} axisLine={false} tickLine={false}/><Tooltip labelFormatter={(_,payload)=>payload?.[0]?.payload?.date??""} formatter={v=>exactMoney(Number(v))} contentStyle={{background:"var(--pp-chart-tooltip-bg)",color:"var(--pp-chart-tooltip-text)",fontSize:12}}/><Area connectNulls={false} dot={coverageHistory.missing>0&&trend.length<=120} dataKey="value" name={chartMetric==="total"?"資產淨值":chartMetric==="cost"?"目前成本":"未實現損益"} stroke="#456b58" fill="#456b58" fillOpacity={.12} strokeWidth={2} isAnimationActive={false}/></AreaChart></ResponsiveContainer>:<div className="grid h-full place-items-center text-center text-xs opacity-65">累積兩筆日期快照後顯示走勢。</div>}</div>
      {!hidden&&selectedAsset&&<div className="text-xs" data-testid="asset-selected-value"><p>{selectedAsset.date} · <strong>{exactMoney(selectedAsset.value)}</strong>{current.find(s=>s.date===selectedAsset.date)?.origin==="reconstructed"?(current.find(s=>s.date===selectedAsset.date)?.inventoryBasis==="confirmed_inventory"?" · 歷史收盤回推（庫存已確認）":" · 歷史收盤回推"):current.find(s=>s.date===selectedAsset.date)?.provisional?" · 暫估（待收盤）":""} · 刻度 {formatAxis(scale.step,scale.step)} 元</p>{trend.length>1&&<input aria-label="查看資產日期" type="range" className="w-full min-h-11 accent-[#54836c]" min={0} max={trend.length-1} value={trend.indexOf(selectedAsset)} onChange={e=>setAssetDate(trend[Number(e.target.value)]?.date??null)}/>}</div>}
      <div className="grid grid-cols-3 gap-2 border-t border-current/10 pt-3">{[["目前成本",summary.cost],["未實現損益",summary.gain],["現金水位",cash.cash]].map(([label,value])=><div key={String(label)} className="min-w-0"><p className="text-xs opacity-65">{label}</p><strong className={"block break-all text-sm tabular-nums "+(!hidden&&label==="未實現損益"?(Number(value)>0?"wb-price-up":Number(value)<0?"wb-price-down":""):"")}>{mask(Number(value))}</strong></div>)}</div>
      {!hidden&&coverageHistory.missing>0&&<p role="status" data-testid="snapshot-gap-notice" className="text-xs text-amber-700 dark:text-amber-300">缺 {coverageHistory.missing} 日資產淨值；以當日官方收盤價逐檔補算，不使用插值。</p>}
      {!hidden&&coverageHistory.missing>0&&<button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4" onClick={()=>{const target=document.getElementById("daily-nav-recovery");if(target){target.scrollIntoView({block:"center"});target.focus({preventScroll:true});}else window.alert("目前無可執行的自動補算（網頁版最近 90 日、台幣資產且本機可寫入）。請確認資料狀態或重新整理。");}}>補算缺漏日期／查看原因</button>}
      {current.length!==state.snapshots.length?<p role="status" className="text-xs text-amber-700 dark:text-amber-300">已排除未來日期的淨值快照。</p>:null}
      <button type="button" data-action-id="portfolio.performance" onClick={()=>onAsset("performance")} className="min-h-11 text-left text-xs underline underline-offset-2">查看扣除入出金影響的投資報酬</button>
      {!state.holdings.length?<button type="button" onClick={()=>onAsset("holdings")} className="min-h-11 w-full rounded-lg border border-current/15 text-sm font-semibold">新增第一筆持股 <ArrowRight className="inline" size={14}/></button>:null}
    </CardContent></Card>
    
    {homePrefs.order.filter(id=>!homePrefs.hidden.includes(id)).map(id=><Fragment key={id}>{modules[id]}</Fragment>)}
  </div>;
}
