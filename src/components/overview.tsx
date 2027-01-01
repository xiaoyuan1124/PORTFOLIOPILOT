"use client";
import type {Density} from "@/lib/app-density";

import { useMemo,useState,type ReactNode } from "react";
import {DEFAULT_HOME,homePriorityPresentation,type HomePreferences,type HomeModule} from "@/lib/home-modules";
import {MarketStatusCenter} from "./market-status-center";
import {DailyPriority} from "./daily-priority";
import {dailyPriorityTasks,type PriorityTask} from "@/lib/daily-priority";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle } from "lucide-react";
import type { AppState } from "@/lib/types";
import {
  dailySnapshotDelta,
  localDateKey,
  officialPriceCoverage,
  portfolioStateSummary,
  snapshotPeriodDelta,
  snapshotsForRange,
  snapshotsThroughDate,
  type SnapshotRange
} from "@/lib/calc";
import { money, percent } from "@/lib/utils";
import { calculatePortfolioRisk } from "@/lib/portfolio-risk";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import { Card, CardContent, Metric } from "./ui";
import { DailyPortfolioDrivers } from "./daily-portfolio-drivers";
import {chartScale,formatAxis,exactMoney} from "@/lib/chart-scale";
import {WorkbenchMarket} from "./workbench-market";
import {snapshotCoverage,snapshotPlot,snapshotDateTicks,snapshotComparisonLabel} from "@/lib/snapshot-history";
import {NavAxisTick} from "./nav-axis-tick";
import {NavSelection} from "./nav-selection";
import {useNavChartTap} from "./use-nav-chart-tap";
import {HomeFocus,useHomeQuotes} from "./home-focus";
import {HomeModuleStack} from "./home-module-stack";

const ranges: Array<{ key: SnapshotRange; label: string }> = [
  { key: "1M", label: "1月" },
  { key: "3M", label: "3月" },
  { key: "YTD", label: "今年" },
  { key: "1Y", label: "1年" },
  { key: "ALL", label: "全部" }
];

export function Overview({
  state,
  onNavigate,homePrefs=DEFAULT_HOME,onOpenEvents,onTask,navRecovery,density="standard"
}: {
  state: AppState;
  onChange:(state:AppState)=>boolean;
  navRecovery?:ReactNode;
  homePrefs?:HomePreferences;density?:Density;onOpenEvents?:()=>void;onTask:(target:PriorityTask["target"]|"performance")=>void;
  onNavigate?: (section: "portfolio" | "research" | "lab", researchKey?: string, researchType?: "stock" | "etf") => void;
}) {
  const [range, setRange] = useState<SnapshotRange>("3M");
  const [chartRequested,setChartRequested]=useState(false);
  const showTrend=homePriorityPresentation(density).chartInitiallyExpanded||chartRequested;
  const summary = portfolioStateSummary(state);
  const securitiesOnly=state.activities.some(a=>a.settlement?.status==="untracked");
  const shared=useSharedExposure();
  const risk = calculatePortfolioRisk(state.holdings, shared?.compositions??state.etfCompositions, state.usdTwd);
  const quoteData=useHomeQuotes(true);
  const priorityTasks=dailyPriorityTasks(state,risk,quoteData.quotes,new Date(),shared?.compositions??state.etfCompositions);
  const today = localDateKey();
  const currentSnapshots = useMemo(() => snapshotsThroughDate(state.snapshots, today), [state.snapshots, today]);
  const futureSnapshotCount = state.snapshots.length - currentSnapshots.length;
  const snapshots = useMemo(() => snapshotsForRange(currentSnapshots, range), [currentSnapshots, range]);
  const daily = dailySnapshotDelta(currentSnapshots);
  const period = snapshotPeriodDelta(snapshots);
  const priceCoverage = officialPriceCoverage(state.holdings);

  const trend = snapshots.map((snapshot) => ({
    label: snapshot.date.slice(5).replace("-", "/"),
    date: snapshot.date,
    value: snapshot.total
  }));

  const scale=chartScale(trend.map(p=>p.value),6,1);
  const plot=snapshotPlot(trend), coverageHistory=snapshotCoverage(snapshots);
  const [assetDate,setAssetDate]=useState<string|null>(null);
  const navTap=useNavChartTap(trend,setAssetDate);
  const selectedAsset=trend.find(p=>p.date===assetDate)??trend.at(-1);
  const modules:Record<HomeModule,ReactNode>={drivers:(<DailyPortfolioDrivers state={state} quoteData={quoteData} density={density} onNavigate={onNavigate} onOpenEvents={onOpenEvents}/>),priority:(<Card className="min-w-0" data-ux-role="home-priority">
        <CardContent className="space-y-2.5 p-3.5 md:p-5">
          <DailyPriority tasks={priorityTasks} risk={risk} onTask={onTask} density={density}/><SharedExposureNote/>
          <details className="rounded-xl border border-black/8 px-3 py-2 dark:border-white/10" data-ux-role="home-trust-details">
            <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold">計算依據</summary>
            <div className="mt-2 space-y-2 text-xs leading-5 text-black/55 dark:text-white/55">
              <p>曝險包含直接持股與 ETF 已知成分股。</p>
              <p>台股資料來源：TWSE／TPEx／MOPS。資產依輸入部位與匯率估算。</p>
              <p>研究數據不代表買賣訊號。</p>
            </div>
          </details>

        </CardContent>
      </Card>),market:(<WorkbenchMarket/>)};
  return (
    <div className="pp-home-page" data-testid="classic-home">
      {state.dataMode === "demo" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] px-4 py-3 text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
          <div>
            <p className="text-sm font-semibold">目前是 DEMO 示範資料</p>
            <p className="mt-0.5 text-xs opacity-75">以下為示範數據，非真實資產。</p>
          </div>
          
        </div>
      ) : null}

      <MarketStatusCenter/>
      <div className="pp-home-core"><section className="grid min-w-0 gap-2" data-testid="classic-asset-summary">
        <Card className="min-w-0">
          <CardContent className="p-4 md:p-6">
            <div className="space-y-1">
              {securitiesOnly&&<p className="text-xs pp-readable-muted">未追蹤的銀行餘額不納入；淨值差額含成交投入，非投資報酬。</p>}
              <Metric label={securitiesOnly?"投資資產淨值":"總資產淨值"} value={money(summary.total)} helper={daily ? snapshotComparisonLabel(currentSnapshots) : "依目前輸入價格估算"} />
               {priceCoverage.total>0&&<p className="mt-1 text-xs pp-readable-muted">台股估值：{priceCoverage.newestDate?(priceCoverage.aligned?priceCoverage.newestDate:priceCoverage.oldestDate+" 至 "+priceCoverage.newestDate)+" 收盤":"尚無官方收盤價"}{priceCoverage.manualOrUnknown>0?" · "+priceCoverage.manualOrUnknown+" 檔手動／未匹配":""}{currentSnapshots.at(-1)?.provisional?" · 今日暫估":""}</p>}
            </div>

            <div data-testid="asset-key-metrics" className="mt-3 grid grid-cols-2 gap-2 border-t border-current/10 pt-3"><div><p className="text-xs pp-readable-muted">最近兩筆淨值差額</p><strong className="tabular-nums">{daily?money(daily.amount):"—"}</strong></div><div><p className="text-xs pp-readable-muted">淨值變動率</p><strong className="tabular-nums">{daily?percent(daily.pct):"—"}</strong></div></div>

      <HomeFocus state={state} quoteData={quoteData} tasks={priorityTasks} onTask={onTask} showImpact={!homePrefs.hidden.includes("drivers")}/>
            {density==="comfortable"&&<button type="button" aria-expanded={showTrend} className="mt-2 min-h-11 text-left text-xs underline underline-offset-2" onClick={()=>setChartRequested(v=>!v)}>{showTrend?"收起資產走勢":"查看資產走勢"}</button>}
            {showTrend&&<div data-testid="home-nav-details">
            <div className={trend.length>1?"mt-3 flex max-w-full gap-1 overflow-x-auto rounded-xl bg-black/[.025] p-1 dark:bg-white/[.035]":"hidden"}>
              {ranges.map((item) => <button key={item.key} aria-pressed={range===item.key} onClick={() => {setRange(item.key);setAssetDate(null);}} className={`min-h-11 min-w-11 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${range === item.key ? "bg-white text-[#1f332a] shadow-sm dark:bg-white/10 dark:text-white" : "pp-readable-muted"}`}>{item.label}</button>)}
            </div>

            <div {...navTap} className={trend.length>1?"pp-nav-chart mt-3 h-40":"mt-2 py-1"}>
              {trend.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={plot} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="networth" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--pp-nav-stroke)" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="var(--pp-nav-stroke)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="time" type="number" domain={["dataMin","dataMax"]} ticks={snapshotDateTicks(trend)} interval={0} padding={{left:12,right:12}} tickFormatter={v=>new Date(Number(v)).toISOString().slice(5,10)} axisLine={false} tickLine={false} tick={<NavAxisTick/>} minTickGap={24} />
                    <YAxis width={76} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11,fill:"var(--pp-chart-muted)"}} axisLine={false} tickLine={false}/>
                    <Tooltip
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
                      formatter={(value) => [exactMoney(Number(value)),"資產淨值"]}
                      contentStyle={{
                        borderRadius: 14,
                        border: "1px solid rgba(0,0,0,.08)",
                        background: "var(--pp-chart-tooltip-bg)",
                        color: "var(--pp-chart-tooltip-text)",
                        fontSize: 12
                      }}
                      labelStyle={{ color: "var(--pp-chart-tooltip-text)", fontWeight: 500 }}
                      itemStyle={{ color: "var(--pp-chart-tooltip-text)" }}
                    />
                    <Area connectNulls={false} dot={coverageHistory.missing>0&&trend.length<=120} isAnimationActive={false} type="linear" dataKey="value" stroke="var(--pp-nav-stroke)" strokeWidth={2.5} fill="url(#networth)" />
                  {selectedAsset&&<ReferenceLine x={Date.parse(selectedAsset.date+"T00:00:00Z")} stroke="var(--pp-chart-muted)" strokeDasharray="4 3" strokeOpacity={.85} ifOverflow="discard"/>}</AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="rounded-xl border border-dashed border-current/15 px-3 py-2 text-xs">
                  累積兩筆估值後顯示走勢；重開網站會檢查可補算的歷史日期。
                </div>
              )}
            </div>
            <NavSelection points={trend} date={assetDate} onSelect={setAssetDate} snapshots={snapshots} step={scale.step}/>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs pp-readable-muted">
              <span>{snapshots.length} 筆快照 · {range === "ALL" ? "全部期間" : ranges.find((item) => item.key === range)?.label}</span>
              {period ? <span className="tabular-nums">{period.firstDate} 起淨值變動：{percent(period.pct)}</span> : null}
            </div>
            </div>}
            {coverageHistory.missing>0&&<p role="status" data-testid="snapshot-gap-notice" className="mt-2 text-xs text-amber-700 dark:text-amber-300">缺 {coverageHistory.missing} 日資產淨值；以當日官方收盤價逐檔補算，不使用插值。</p>}
            {navRecovery}
            <p className="mt-1 text-xs pp-readable-muted">淨值含入出金；<button type="button" className="min-h-11 underline underline-offset-2" onClick={()=>onTask("performance")}>查看投資報酬</button></p>
            {futureSnapshotCount > 0 ? (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5 text-[#8b6538] dark:text-[#d4ad7c]">
                <AlertTriangle className="mt-0.5 shrink-0" size={13} />
                已排除 {futureSnapshotCount} 筆晚於今天（{today}）的未來淨值快照，避免污染目前趨勢與變動數字。
              </p>
            ) : null}
          </CardContent>
        </Card>

      </section></div>

      <HomeModuleStack prefs={homePrefs} modules={modules} density={density}/>
    </div>
  );
}
