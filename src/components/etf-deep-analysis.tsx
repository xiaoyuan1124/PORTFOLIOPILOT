"use client";
import {chartScale,formatAxis} from "@/lib/chart-scale";
import {researchBenchmarks as loadBundledBenchmarks, researchHistory as loadTwPriceHistory, researchQuarterly as loadBundledQuarterlyMargins, researchRevenueHistory as loadBundledRevenueHistory, researchValuations as loadBundledValuations} from "@/lib/research-data";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Info } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  analyzeEtfAdvanced,
  overlapProductBand,
  sectorProductBand,
  singleHoldingProductBand,
  top10ProductBand,
  type EtfAttributionExclusionReason,
  type EtfProductBand
} from "@/lib/etf-advanced-analysis";
import { benchmarkById, type BenchmarkCache } from "@/lib/benchmark";
import type { TwQuoteCache } from "@/lib/market-data";
import { type TwPriceHistorySeries } from "@/lib/price-history-data";
import { priceHistoryChartWindow, priceHistoryMetrics, exactRelativePricePerformancePct } from "@/lib/price-history";
import { type QuarterlyMarginCache } from "@/lib/quarterly-financials";
import { type RevenueHistoryCache } from "@/lib/revenue-history";
import type { EtfComposition } from "@/lib/types";
import { type ValuationCache } from "@/lib/valuation-data";
import { Badge, Card, CardContent, InfoDisclosure } from "./ui";
import { useResumeRefreshKey } from "./use-resume-refresh-key";

type Props = {
  composition: EtfComposition;
  compositions: EtfComposition[];
  quotes: TwQuoteCache;
  mode?:"all"|"price"|"risk";
};

type SourceData = {
  valuations: ValuationCache | null;
  revenueHistory: RevenueHistoryCache | null;
  quarterlyMargins: QuarterlyMarginCache | null;
};

const CHART_RANGES = [
  { key: "oneMonth", label: "1M" },
  { key: "threeMonth", label: "3M" },
  { key: "sixMonth", label: "6M" },
  { key: "oneYear", label: "1Y" },
  { key: "all", label: "全部" }
] as const;

type PriceChartRange = (typeof CHART_RANGES)[number]["key"];

const exclusionLabels: Record<EtfAttributionExclusionReason, string> = {
  unsupported_market: "目前未接此市場免費日行情",
  quote_cache_unavailable: "官方行情快取 unavailable",
  missing_quote: "找不到行情",
  ambiguous_quote: "代號對應不唯一",
  invalid_quote: "行情缺少有效收盤／漲跌",
  different_trading_date: "行情交易日與本次歸因日不同"
};

function pct(value: number | null, digits = 2) {
  if (value === null || !Number.isFinite(value)) return "unavailable";
  return (value >= 0 ? "+" : "") + value.toFixed(digits) + "%";
}

function plain(value: number | null, digits = 2) {
  if (value === null || !Number.isFinite(value)) return "unavailable";
  return value.toFixed(digits);
}

function point(value: number | null, digits = 3) {
  if (value === null || !Number.isFinite(value)) return "unavailable";
  return (value >= 0 ? "+" : "") + value.toFixed(digits) + "pt";
}

function bandLabel(band: EtfProductBand, kind: "single" | "top10" | "sector" | "overlap") {
  if (kind === "single") {
    if (band === "low") return "低";
    if (band === "medium") return "中";
    if (band === "high") return "高";
    return "非常集中";
  }
  if (kind === "top10") return band === "low" ? "較分散" : band === "medium" ? "中度集中" : "高集中";
  if (kind === "sector") return band === "low" ? "較分散" : band === "medium" ? "產業偏重" : "高產業集中";
  return band === "low" ? "較低重疊" : band === "medium" ? "中度重疊" : "高度重複曝險";
}

function ruleTone(band: EtfProductBand) {
  return band === "low" ? "good" as const : band === "medium" ? "neutral" as const : "warn" as const;
}

function coverageLabel(value: number) {
  if (value >= 95) return "高覆蓋";
  if (value >= 80) return "部分覆蓋";
  return "資料不足";
}

function NumberCard({ label, value, helper }: { label: string; value: string; helper: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-black/6 p-2.5 md:p-4 dark:border-white/8">
      <p className="text-xs text-black/42 dark:text-white/42">{label}</p>
      <p className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</p>
      <p className="mt-1 break-words text-[11px] leading-5 pp-readable-muted">{helper}</p>
    </div>
  );
}

function SectionTitle({ number, title, status }: { number: number; title: string; status: "available" | "partial" | "unavailable" }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">{number}. {title}</h4>
      <Badge tone={status === "available" ? "good" : status === "partial" ? "neutral" : "warn"}>
        {status === "available" ? "可分析" : status === "partial" ? "部分資料" : "unavailable"}
      </Badge>
    </div>
  );
}

function TopHoldingsChart({ rows }: { rows: Array<{ symbol: string; name: string; weightPct: number }> }) {
  const data = rows.map((row) => ({
    label: row.symbol,
    name: row.name,
    weightPct: row.weightPct
  }));

  return (
    <div className="mt-4 h-[220px] w-full min-w-0 max-w-full overflow-hidden" aria-label="前八大成份股權重圖">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }}>
          <XAxis type="number" domain={[0, "dataMax"]} tick={{fontSize:11}} tickFormatter={v=>Number(v).toFixed(1)+"%"}/>
          <YAxis dataKey="label" type="category" width={54} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
          <Tooltip
            cursor={{ fill: "rgba(69,107,88,.07)" }}
            formatter={(value) => [Number(value).toFixed(2) + "%", "權重"]}
            labelFormatter={(label) => String(label)}
          />
          <Bar dataKey="weightPct" fill="#456b58" radius={[0, 6, 6, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function WeightChangeChart({ rows }: { rows: Array<{ symbol: string; name: string; changePctPoints: number }> }) {
  const data = rows.slice(0, 8).map((row) => ({
    label: row.symbol,
    name: row.name,
    changePctPoints: row.changePctPoints
  }));

  if (!data.length) return null;

  return (
    <div className="mt-3 h-[230px] w-full min-w-0 max-w-full overflow-hidden" aria-label="ETF 成份權重變化圖">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }}>
          <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(value) => (Number(value) >= 0 ? "+" : "") + Number(value).toFixed(1)} />
          <YAxis dataKey="label" type="category" width={54} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
          <ReferenceLine x={0} stroke="rgba(127,127,127,.45)" />
          <Tooltip
            cursor={{ fill: "rgba(69,107,88,.07)" }}
            formatter={(value) => [(Number(value) >= 0 ? "+" : "") + Number(value).toFixed(3) + "pt", "權重變化"]}
            labelFormatter={(label) => String(label)}
          />
          <Bar dataKey="changePctPoints" radius={[4, 4, 4, 4]}>
            {data.map((row) => <Cell key={row.label} fill={row.changePctPoints >= 0 ? "#456b58" : "#9a624f"} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EtfDeepAnalysis({ composition, compositions, quotes,mode="all" }: Props) {
  const showRisk=mode!=="price",showPrice=mode!=="risk";
  const [sourceData, setSourceData] = useState<SourceData>({
    valuations: null,
    revenueHistory: null,
    quarterlyMargins: null
  });
  const [loaded, setLoaded] = useState(false);
  const [benchmarkCache, setBenchmarkCache] = useState<BenchmarkCache | null>(null);
  const [chartRange, setChartRange] = useState<PriceChartRange>("all");
  const [historyState, setHistoryState] = useState<{
    key: string;
    history: TwPriceHistorySeries | null;
    error: string;
  }>({ key: "", history: null, error: "" });
  const resumeRefreshKey = useResumeRefreshKey();

  useEffect(() => {
    if(!showRisk)return;
    let active = true;
    Promise.allSettled([
      loadBundledValuations(),
      loadBundledRevenueHistory(),
      loadBundledQuarterlyMargins()
    ]).then((results) => {
      if (!active) return;
      setSourceData({
        valuations: results[0]?.status === "fulfilled" ? results[0].value : null,
        revenueHistory: results[1]?.status === "fulfilled" ? results[1].value : null,
        quarterlyMargins: results[2]?.status === "fulfilled" ? results[2].value : null
      });
      setLoaded(true);
    });
    return () => { active = false; };
  }, [showRisk]);

  useEffect(() => {
    if(!showPrice)return;
    let active = true;
    void loadBundledBenchmarks()
      .then((cache) => {
        if (active) setBenchmarkCache(cache);
      })
      .catch(() => {
        if (active) setBenchmarkCache(null);
      });
    return () => { active = false; };
  }, [resumeRefreshKey,showPrice]);

  const historyVenue = useMemo(() => {
    if (composition.etfMarket !== "TW") return null;
    const candidates = quotes.quotes.filter((quote) =>
      quote.code.trim().toUpperCase() === composition.etfSymbol.trim().toUpperCase()
    );
    return candidates.length === 1 ? candidates[0]?.market ?? null : null;
  }, [composition.etfMarket, composition.etfSymbol, quotes]);

  const historyKey = historyVenue
    ? `${historyVenue}:${composition.etfSymbol.trim().toUpperCase()}`
    : "";

  useEffect(() => {
    if (!historyVenue||!showPrice) return;
    let active = true;
    void loadTwPriceHistory(historyVenue, composition.etfSymbol)
      .then((history) => {
        if (!active) return;
        setHistoryState({ key: historyKey, history, error: "" });
      })
      .catch((cause) => {
        if (!active) return;
        setHistoryState({
          key: historyKey,
          history: null,
          error: cause instanceof Error ? cause.message : "歷史行情暫時不可用。"
        });
      });
    return () => { active = false; };
  }, [composition.etfSymbol, historyKey, historyVenue, resumeRefreshKey,showPrice]);

  const currentHistoryState = historyKey && historyState.key === historyKey ? historyState : null;
  const priceHistory = currentHistoryState?.history ?? null;
  const historyLoading = Boolean(historyVenue) && !currentHistoryState;
  const historyError = !historyVenue
    ? (composition.etfMarket === "TW" ? "無法唯一判定此 ETF 的上市／上櫃市場。" : "目前歷史行情先支援台灣市場。")
    : currentHistoryState?.error ?? "";

  const analysis = useMemo(
    () => analyzeEtfAdvanced(composition, compositions, { quotes, ...sourceData }),
    [composition, compositions, quotes, sourceData]
  );
  const topContributors = analysis.attributionRows
    .filter((row) => row.contributionPctPoints > 0)
    .slice(0, 5);
  const topDetractors = [...analysis.attributionRows]
    .filter((row) => row.contributionPctPoints < 0)
    .sort((a, b) => a.contributionPctPoints - b.contributionPctPoints)
    .slice(0, 5);

  const historyMetrics = useMemo(
    () => priceHistory ? priceHistoryMetrics(priceHistory.points) : null,
    [priceHistory]
  );

  const activeChartRange: PriceChartRange =
    chartRange === "all" || historyMetrics?.[chartRange] ? chartRange : "all";
  const selectedChartWindow = activeChartRange === "all" ? null : historyMetrics?.[activeChartRange] ?? null;
  const chartPoints = historyMetrics
    ? selectedChartWindow
      ? priceHistoryChartWindow(historyMetrics.points, selectedChartWindow)
      : historyMetrics.points
    : [];
  const chartScaleForRange=chartScale(chartPoints.map(p=>p[1]));
  const chartRangeLabel = CHART_RANGES.find((range) => range.key === activeChartRange)?.label ?? "全部";

  const priceBenchmark = benchmarkCache ? benchmarkById(benchmarkCache, "TWSE:TAIEX-PRICE") : null;

  function relativeFor(period: { startDate: string; endDate: string; returnPct: number } | null | undefined) {
    return exactRelativePricePerformancePct(period,priceBenchmark);
  }

  const relativeHistory = historyMetrics ? {
    oneMonth: relativeFor(historyMetrics.oneMonth),
    threeMonth: relativeFor(historyMetrics.threeMonth),
    sixMonth: relativeFor(historyMetrics.sixMonth),
    oneYear: relativeFor(historyMetrics.oneYear)
  } : null;
  const top10Band = top10ProductBand(analysis.top10WeightPct);
  const singleBand = singleHoldingProductBand(analysis.top1WeightPct);
  const topSector = analysis.sectorWeights[0] ?? null;
  const sectorBand = sectorProductBand(topSector?.weightPct ?? 0);
  const snapshotDates = useMemo(() => [...new Set(
    [composition, ...compositions]
      .filter((item) =>
        item.etfMarket === composition.etfMarket &&
        item.etfSymbol.trim().toUpperCase() === composition.etfSymbol.trim().toUpperCase()
      )
      .map((item) => item.asOf)
  )].sort((a, b) => b.localeCompare(a)), [composition, compositions]);
  const addedRows = analysis.weightChanges.filter((row) => row.changeType === "added");
  const removedRows = analysis.weightChanges.filter((row) => row.changeType === "removed");
  const weightMovementRows = analysis.weightChanges.filter((row) =>
    row.changeType === "increased" || row.changeType === "decreased"
  );
  const changedRows = analysis.weightChanges.filter((row) => row.changeType !== "unchanged");
  const topConstituents = useMemo(
    () => [...composition.constituents].sort((a, b) => b.weightPct - a.weightPct).slice(0, 8),
    [composition.constituents]
  );

  return (
    <div className="w-full min-w-0 max-w-full space-y-4" data-testid="etf-deep-analysis">
      <details className="min-w-0 text-xs"><summary className="min-h-11 flex cursor-pointer items-center font-medium">分析口徑與資料邊界</summary>
          <div className="px-2 pb-2 pp-readable-muted">
            PortfolioPilot 的門檻只描述 ETF 結構與資料完整度，不是買賣建議或投資評級。加權數據會保留覆蓋率；缺資料維持 unavailable，不以 0 補值。
          </div>
      </details>

      <section className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2 items-start">
        {showRisk&&<><Card className="min-w-0 max-w-full">
          <CardContent>
            <SectionTitle number={1} title="成份股結構" status="available" />
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <NumberCard label="成份股數" value={String(analysis.constituentCount)} helper={"權重覆蓋 " + analysis.compositionCoveragePct.toFixed(1) + "%"} />
              <NumberCard label="Top 1" value={analysis.top1WeightPct.toFixed(1) + "%"} helper="最大單一成份" />
              <NumberCard label="Top 5" value={analysis.top5WeightPct.toFixed(1) + "%"} helper="前五大合計" />
              <NumberCard label="Top 10" value={analysis.top10WeightPct.toFixed(1) + "%"} helper="前十大合計" />
            </div>
            <TopHoldingsChart rows={topConstituents} />
            <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-black/42 dark:text-white/42">
              <span>前 8 大成份 · 權重 %</span>
              <span>{composition.asOf}</span>
            </div>
            <details className="group mt-3 min-w-0 max-w-full rounded-2xl border border-black/6 px-2 py-2 sm:px-3 dark:border-white/8">
              <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-black/60 dark:text-white/60">
                展開進階歷史成份異動圖表
              </summary>
            <div className="mt-3 min-w-0 max-w-full rounded-2xl border border-black/6 p-2 sm:p-3 dark:border-white/8 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold">歷史快照與成份異動／調倉線索</p>
                  <p className="mt-1 text-[11px] text-black/40 dark:text-white/40">
                    已保存 {snapshotDates.length} 個資料日{snapshotDates.length > 1 ? ` · ${snapshotDates.at(-1)} → ${snapshotDates[0]}` : ""}
                  </p>
                </div>
                {analysis.previousCompositionAsOf ? <Badge tone="good">可比較前一期</Badge> : <Badge>等待下一期</Badge>}
              </div>

              {analysis.previousCompositionAsOf ? (
                <>
                  <p className="mt-3 text-xs">本期 {composition.asOf} 對比前一期 {analysis.previousCompositionAsOf}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <NumberCard label="新增成份" value={String(analysis.compositionChangeSummary.added)} helper="前期 0% → 本期有權重" />
                    <NumberCard label="刪除成份" value={String(analysis.compositionChangeSummary.removed)} helper="前期有權重 → 本期 0%" />
                    <NumberCard label="權重上升" value={String(analysis.compositionChangeSummary.increased)} helper="兩期皆存在且權重增加" />
                    <NumberCard label="權重下降" value={String(analysis.compositionChangeSummary.decreased)} helper="兩期皆存在且權重減少" />
                  </div>

                  {addedRows.length || removedRows.length ? (
                    <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-xl bg-black/[.025] p-3 dark:bg-white/[.035]">
                        <p className="text-xs font-semibold">新增成份股</p>
                        <div className="mt-2 space-y-1">
                          {addedRows.length ? addedRows.map((row) => (
                            <div key={row.market + ":" + row.symbol} className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                              <span className="min-w-0 break-words">{row.symbol} · {row.name}</span>
                              <strong className="shrink-0 tabular-nums">{row.currentWeightPct.toFixed(2)}%</strong>
                            </div>
                          )) : <p className="text-[11px] pp-readable-muted">本期沒有新增成份。</p>}
                        </div>
                      </div>
                      <div className="rounded-xl bg-black/[.025] p-3 dark:bg-white/[.035]">
                        <p className="text-xs font-semibold">刪除成份股</p>
                        <div className="mt-2 space-y-1">
                          {removedRows.length ? removedRows.map((row) => (
                            <div key={row.market + ":" + row.symbol} className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                              <span className="min-w-0 break-words">{row.symbol} · {row.name}</span>
                              <strong className="shrink-0 tabular-nums">{row.previousWeightPct.toFixed(2)}% → 0%</strong>
                            </div>
                          )) : <p className="text-[11px] pp-readable-muted">本期沒有刪除成份。</p>}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 min-w-0 max-w-full rounded-xl bg-black/[.025] p-2 sm:p-3 dark:bg-white/[.035]">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold">權重變化最大</p>
                      <span className="text-[10px] text-black/35 dark:text-white/35">百分點</span>
                    </div>
                    {weightMovementRows.length ? <WeightChangeChart rows={weightMovementRows} /> : <p className="mt-2 text-[11px] pp-readable-muted">兩期共同成份的權重沒有變化。</p>}
                  </div>

                  {changedRows.length > 8 ? (
                    <details className="mt-3 text-xs">
                      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">查看全部 {changedRows.length} 筆成份變化</summary>
                      <div className="mt-2 space-y-1">
                        {changedRows.map((row) => (
                          <div key={row.market + ":" + row.symbol} className="flex min-w-0 flex-col gap-1 border-b border-black/5 py-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3 dark:border-white/7">
                            <span className="min-w-0 break-words">{row.symbol} · {row.name} · {row.changeType}</span>
                            <span className="break-words tabular-nums sm:shrink-0 sm:text-right">{row.previousWeightPct.toFixed(2)}% → {row.currentWeightPct.toFixed(2)}% · {point(row.changePctPoints)}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}

                  <InfoDisclosure summary="如何解讀權重變化" className="mt-3">
                    權重上升／下降只是兩個官方快照的權重差，可能來自成份股價格相對變動，不等同基金真的買進／賣出；新增／刪除則代表兩期公開成份集合不同。
                  </InfoDisclosure>
                </>
              ) : (
                <p className="mt-3 text-xs leading-5 pp-readable-muted">
                  已開始保存官方歷史快照；目前只有一個資料日，等下一個不同 as-of 的官方快照出現後，就會自動顯示新增、刪除與權重變化。
                </p>
              )}
            </div> 
            </details>
          </CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-2"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={2} title="集中度" status="available" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <NumberCard label="HHI" value={analysis.hhi.toFixed(0)} helper="權重平方和，越高越集中" />
              <NumberCard label="有效持股數" value={analysis.effectiveHoldingCount.toFixed(1)} helper="10000 / HHI" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={ruleTone(top10Band)}>{bandLabel(top10Band, "top10")}</Badge>
              <span className="text-black/45 dark:text-white/45">Top 10 {analysis.top10WeightPct.toFixed(1)}%</span>
            </div>
            <InfoDisclosure summary="集中度門檻" className="mt-3">
              Top 10 &lt;40% 描述為較分散；40–60% 為中度集中；&gt;60% 為高集中。HHI 與有效持股數用來補充觀察整體權重分布。
            </InfoDisclosure>
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-3"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={3} title="產業曝險" status="available" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <div className="mt-4 space-y-3">
              {analysis.sectorWeights.slice(0, 8).map((row) => (
                <div key={row.sector}>
                  <div className="mb-1 flex justify-between gap-3 text-xs"><span>{row.sector}</span><strong>{row.weightPct.toFixed(1)}%</strong></div>
                  <div className="h-2 overflow-hidden rounded-full bg-black/5 dark:bg-white/8"><div className="h-full rounded-full bg-[#456b58]" style={{ width: Math.min(100, row.weightPct) + "%" }} /></div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={ruleTone(sectorBand)}>{bandLabel(sectorBand, "sector")}</Badge>
              <span className="text-black/45 dark:text-white/45">{topSector ? topSector.sector + " " + topSector.weightPct.toFixed(1) + "%" : "—"}</span>
            </div>
            <InfoDisclosure summary="產業集中門檻" className="mt-3">
              單一產業權重超過 50% 時描述為高產業集中。這是結構描述，不代表該產業未來表現。
            </InfoDisclosure>
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-4"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={4} title="單一公司風險" status="available" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <p className="mt-4 text-xl font-semibold">{analysis.topHolding ? analysis.topHolding.symbol + " · " + analysis.topHolding.name : "—"}</p>
            <p className="mt-1 text-sm">{analysis.top1WeightPct.toFixed(1)}% 權重</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={ruleTone(singleBand)}>{bandLabel(singleBand, "single")}</Badge>
            </div>
            <InfoDisclosure summary="單一公司集中門檻" className="mt-3">
              &lt;10% 描述為低；10–20% 為中；20–30% 為高；&gt;30% 為非常集中。
            </InfoDisclosure>
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-5"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={5} title="成份股品質" status="partial" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <NumberCard label="加權營收 YoY" value={pct(analysis.revenueYoY.value)} helper={"覆蓋 " + analysis.revenueYoY.coveredWeightPct.toFixed(1) + "% · " + (analysis.revenueYoY.asOf ?? "unavailable")} />
              <NumberCard label="加權毛利率" value={pct(analysis.grossMargin.value)} helper={"覆蓋 " + analysis.grossMargin.coveredWeightPct.toFixed(1) + "% · " + (analysis.grossMargin.asOf ?? "unavailable")} />
              <NumberCard label="毛利率改善占比" value={pct(analysis.grossMarginImprovingSharePct)} helper={"可比較權重 " + analysis.grossMarginTrendCoveredWeightPct.toFixed(1) + "%"} />
              <NumberCard label="資料邊界" value={loaded ? "partial" : "loading"} helper="EPS / ROE / 自由現金流 / 負債：目前 bundled 官方資料不足" />
            </div>
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-6"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={6} title="估值" status="partial" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <NumberCard label="加權 P/E" value={plain(analysis.weightedPe.value)} helper={"覆蓋 " + analysis.weightedPe.coveredWeightPct.toFixed(1) + "%"} />
              <NumberCard label="加權 P/B" value={plain(analysis.weightedPb.value)} helper={"覆蓋 " + analysis.weightedPb.coveredWeightPct.toFixed(1) + "%"} />
              <NumberCard label="盈餘殖利率" value={pct(analysis.earningsYieldPct.value)} helper={"覆蓋 " + analysis.earningsYieldPct.coveredWeightPct.toFixed(1) + "%"} />
              <NumberCard label="股利殖利率" value={pct(analysis.dividendYieldPct.value)} helper={"覆蓋 " + analysis.dividendYieldPct.coveredWeightPct.toFixed(1) + "%"} />
            </div>
            <InfoDisclosure summary="估值怎麼計算" className="mt-3">
              只聚合可唯一匹配的官方台股估值資料；沒有資料的成份不進分母，並保留實際覆蓋權重。
            </InfoDisclosure>
          </details></CardContent>
        </Card>

        </>}
        {showPrice&&<Card id="etf-history-price" tabIndex={-1} className="min-w-0 max-w-full scroll-mt-4 focus:outline-none" data-testid="etf-history-price">
          <CardContent>
            <SectionTitle
              number={7}
              title="ETF 歷史價格表現"
              status={historyMetrics?.threeMonth ? "available" : priceHistory ? "partial" : "unavailable"}
            />
            {historyMetrics && priceHistory ? (
              <>
                {(historyMetrics.extremeGapDates.length>0||historyMetrics.conflictingDates.length>0||historyMetrics.invalidObservationCount>0)&&<p role="status" className="mt-2 rounded-lg border border-amber-500/30 p-2 text-xs text-amber-700 dark:text-amber-300">{historyMetrics.extremeGapDates.length>0?"原始收盤存在逾30%相鄰觀測斷層（"+historyMetrics.extremeGapDates.slice(0,3).join("、")+"）；跨斷層報酬、全期回撤與波動度暫不提供。":""}{(historyMetrics.conflictingDates.length>0||historyMetrics.invalidObservationCount>0)?" 行情日期或價格有衝突／無效紀錄，暫不計算。":""}</p>}
                <div className="mt-4 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
                  <NumberCard label="1M 價格報酬" value={pct(historyMetrics.oneMonth?.returnPct ?? null)} helper={historyMetrics.oneMonth ? "相對加權 " + pct(relativeHistory?.oneMonth ?? null) + " · " + historyMetrics.oneMonth.startDate + " → " + historyMetrics.oneMonth.endDate : "資料不足"} />
                  <NumberCard label="3M 價格報酬" value={pct(historyMetrics.threeMonth?.returnPct ?? null)} helper={historyMetrics.threeMonth ? "相對加權 " + pct(relativeHistory?.threeMonth ?? null) + " · " + historyMetrics.threeMonth.startDate + " → " + historyMetrics.threeMonth.endDate : "資料不足"} />
                  <NumberCard label="6M 價格報酬" value={pct(historyMetrics.sixMonth?.returnPct ?? null)} helper={historyMetrics.sixMonth ? "相對加權 " + pct(relativeHistory?.sixMonth ?? null) + " · " + historyMetrics.sixMonth.startDate + " → " + historyMetrics.sixMonth.endDate : "資料不足"} />
                  <NumberCard label="1Y 價格報酬" value={pct(historyMetrics.oneYear?.returnPct ?? null)} helper={historyMetrics.oneYear ? "相對加權 " + pct(relativeHistory?.oneYear ?? null) + " · " + historyMetrics.oneYear.startDate + " → " + historyMetrics.oneYear.endDate : "資料不足"} />
                  <NumberCard label="最大回撤" value={pct(historyMetrics.maxDrawdownPct)} helper="原始收盤；存在重大斷層時不計算" />
                  <NumberCard label="年化波動度" value={pct(historyMetrics.annualizedVolatilityPct)} helper="日對數報酬 × √252" />
                </div>
                <div role="group" aria-label="ETF 歷史價格圖表期間" className="relative mt-4 grid w-full min-w-0 grid-cols-5 gap-1.5">
                  {CHART_RANGES.map((range) => (
                    <button
                      key={range.key}
                      type="button"
                      aria-pressed={activeChartRange === range.key}
                      disabled={range.key !== "all" && !historyMetrics[range.key]}
                      onClick={() => setChartRange(range.key)}
                      className={`min-h-11 min-w-0 rounded-xl border px-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                        activeChartRange === range.key
                          ? "border-[#315f49]/30 bg-[#e7f1e9] text-[#245238] dark:border-[#8ec7a3]/25 dark:bg-[#173426] dark:text-[#a9d7b7]"
                          : "border-black/7 bg-white/60 text-black/55 dark:border-white/8 dark:bg-white/4 dark:text-white/55"
                      }`}
                    >
                      {range.label}
                    </button>
                  ))}
                </div>
                <p role="status" aria-label="歷史價格區間摘要" className="mt-2 break-words text-xs leading-5 pp-readable-muted">
                  {selectedChartWindow
                    ? `${chartRangeLabel} · ${selectedChartWindow.startDate} → ${selectedChartWindow.endDate} · 價格報酬 ${pct(selectedChartWindow.returnPct)} · ${chartPoints.length} 個交易日`
                    : `全部 · ${historyMetrics.firstDate ?? "—"} → ${historyMetrics.latestDate ?? "—"} · ${chartPoints.length} 個交易日`}
                </p>
                <div className="mt-3 h-[210px] min-w-0 max-w-full" aria-label="ETF 官方歷史收盤價走勢">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartPoints.map(([date, close]) => ({ date, close }))} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                      <XAxis dataKey="date" axisLine={false} tickLine={false} minTickGap={32} tick={{ fontSize: 10 }} tickFormatter={(value) => String(value).slice(5)} />
                      <YAxis width={64} domain={chartScaleForRange.domain} ticks={chartScaleForRange.ticks} tickFormatter={v=>formatAxis(Number(v),chartScaleForRange.step)} tick={{fontSize:11}}/>
                      <Tooltip
                        labelFormatter={(label) => String(label)}
                        formatter={(value) => [Number(value).toFixed(2), "收盤價"]}
                        contentStyle={{ borderRadius: 12, fontSize: 12 }}
                      />
                      <Area type="linear" dataKey="close" stroke="#456b58" strokeWidth={2} fill="#456b58" fillOpacity={0.12} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-[11px] pp-readable-muted">
                  官方收盤歷史：{historyMetrics.firstDate ?? "—"} → {historyMetrics.latestDate ?? "—"} · {historyMetrics.points.length} 個交易日
                </p>
                <InfoDisclosure summary="價格報酬與風險指標怎麼解讀" className="mt-3">
                  這裡使用 TWSE／TPEx 官方每日收盤價，因此是價格報酬，不含現金配息再投資，也沒有自行製作還原價。ETF 除息會反映在價格序列中，所以不能把這些數字當作總報酬。相對加權使用同期間 TWSE TAIEX Price Index，同樣採價格報酬口徑；相對值描述價格表現差異，不是投資評級。最大回撤與波動度也基於同一 raw close 序列。
                </InfoDisclosure>
              </>
            ) : (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-black/[.025] p-4 text-sm dark:bg-white/[.035]">
                <Info size={17} className="mt-0.5 shrink-0 text-black/35 dark:text-white/35" />
                <div>
                  <p className="font-semibold">{historyLoading ? "正在載入歷史行情" : "歷史行情尚未可用"}</p>
                  <p className="mt-1 text-xs leading-5 text-black/45 dark:text-white/45">{historyLoading ? "正在讀取此 ETF 的官方歷史價格分桶。" : historyError || "等待 GitHub Actions 建立官方歷史價格快取。"}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        }
        {showRisk&&<><Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-8"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={8} title="ETF ↔ 成份股今日漲跌貢獻" status="available" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <InfoDisclosure summary="今日歸因計算方式" className="mt-3">
              依 {composition.asOf} 成份權重估算；Contribution ≈ weight × constituent daily return。這是 PortfolioPilot 的透明估算，不是基金公司正式 attribution。
            </InfoDisclosure>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <NumberCard label="官方 ETF 今日報酬" value={pct(analysis.officialEtfDailyReturnPct)} helper={analysis.officialEtfQuoteDate ?? "unavailable"} />
              <NumberCard label="已涵蓋成份估算" value={pct(analysis.estimatedCoveredReturnPct)} helper={"行情日 " + (analysis.attributionDate ?? "unavailable")} />
              <NumberCard label="歸因 coverage" value={analysis.attributionCoveredWeightPct.toFixed(1) + "%"} helper={coverageLabel(analysis.attributionCoveredWeightPct)} />
              <NumberCard label="官方－估算 residual" value={point(analysis.attributionResidualPctPoints)} helper="可能含未覆蓋成份、現金、期貨、費用、匯率與基金結構差異" />
            </div>

            {analysis.attributionRows.length ? (
              <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border border-[#6c8c79]/20 bg-[#edf2ee]/60 p-3.5 dark:border-[#6c8c79]/18 dark:bg-[#17201b]/65">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">主要推升成份</p>
                    <Badge tone="good">{topContributors.length} 檔</Badge>
                  </div>
                  {topContributors.length ? (
                    <div className="mt-3 space-y-2">
                      {topContributors.map((row, index) => (
                        <div key={row.market + ":" + row.symbol} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-white/65 px-3 py-2.5 dark:bg-white/[.045]">
                          <span className="grid h-7 w-7 place-items-center rounded-lg bg-black/[.04] text-[11px] font-semibold dark:bg-white/[.06]">{index + 1}</span>
                          <span className="min-w-0">
                            <strong className="block truncate text-xs">{row.symbol} · {row.name}</strong>
                            <span className="mt-0.5 block text-[10px] text-black/40 dark:text-white/40">權重 {row.weightPct.toFixed(2)}% · 當日 {pct(row.changePct)}</span>
                          </span>
                          <strong className="text-xs tabular-nums text-[#315f49] dark:text-[#a8dab8]">{point(row.contributionPctPoints)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-3 text-xs text-black/40 dark:text-white/40">本次已涵蓋成份沒有正貢獻。</p>}
                </div>

                <div className="rounded-2xl border border-[#b98b57]/20 bg-[#f5ece1]/60 p-3.5 dark:border-[#b98b57]/18 dark:bg-[#2a2117]/65">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">主要拖累成份</p>
                    <Badge tone={topDetractors.length ? "warn" : "neutral"}>{topDetractors.length} 檔</Badge>
                  </div>
                  {topDetractors.length ? (
                    <div className="mt-3 space-y-2">
                      {topDetractors.map((row, index) => (
                        <div key={row.market + ":" + row.symbol} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-white/65 px-3 py-2.5 dark:bg-white/[.045]">
                          <span className="grid h-7 w-7 place-items-center rounded-lg bg-black/[.04] text-[11px] font-semibold dark:bg-white/[.06]">{index + 1}</span>
                          <span className="min-w-0">
                            <strong className="block truncate text-xs">{row.symbol} · {row.name}</strong>
                            <span className="mt-0.5 block text-[10px] text-black/40 dark:text-white/40">權重 {row.weightPct.toFixed(2)}% · 當日 {pct(row.changePct)}</span>
                          </span>
                          <strong className="text-xs tabular-nums text-[#8b6538] dark:text-[#e0bd8c]">{point(row.contributionPctPoints)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-3 text-xs text-black/40 dark:text-white/40">本次已涵蓋成份沒有負貢獻。</p>}
                </div>
              </div>
            ) : null}

            {analysis.attributionUnimportedWeightPct > 0 ? <p className="mt-3 text-xs text-[#8b6538] dark:text-[#d4ad7c]">尚未匯入成份權重約 {analysis.attributionUnimportedWeightPct.toFixed(1)}%。</p> : null}
            {analysis.attributionExclusions.length ? (
              <div className="mt-3 rounded-2xl border border-[#b98b57]/20 p-3">
                <p className="flex items-center gap-2 text-xs font-semibold"><AlertTriangle size={14} />未納入本次歸因的已匯入成份</p>
                <div className="mt-2 space-y-1">
                  {analysis.attributionExclusions.slice(0, 12).map((row) => (
                    <div key={row.market + ":" + row.symbol} className="flex justify-between gap-3 text-[11px] leading-5">
                      <span className="min-w-0 truncate">{row.symbol} · {row.name} · {exclusionLabels[row.reason]}{row.quoteDate ? " (" + row.quoteDate + ")" : ""}</span>
                      <strong className="shrink-0">{row.weightPct.toFixed(2)}%</strong>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-9"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={9} title="成份股相關性／ETF 重疊" status={analysis.overlapComparisons.length ? "available" : "unavailable"} /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            {analysis.overlapComparisons.length ? (
              <div className="mt-4 space-y-3">
                {analysis.overlapComparisons.slice(0, 6).map((row) => {
                  const band = overlapProductBand(row.overlapWeightPct);
                  return (
                    <div key={row.etfMarket + ":" + row.etfSymbol} className="rounded-2xl border border-black/6 p-3 dark:border-white/8">
                      <div className="flex items-start justify-between gap-3">
                        <span><strong className="block text-sm">{row.etfSymbol} · {row.etfName}</strong><span className="text-[11px] pp-readable-muted">共同成份日 {row.asOf} · 重疊 {row.sharedCount} 檔</span></span>
                        <span className="text-right"><strong className="block">{row.overlapWeightPct.toFixed(1)}%</strong><Badge tone={ruleTone(band)}>{bandLabel(band, "overlap")}</Badge></span>
                      </div>
                      {row.topShared.length ? <p className="mt-2 text-[11px] text-black/40 dark:text-white/40">主要重疊：{row.topShared.slice(0, 5).map((item) => item.symbol + " " + item.overlapWeightPct.toFixed(1) + "%").join(" · ")}</p> : null}
                    </div>
                  );
                })}
                <InfoDisclosure summary="重疊率如何解讀">
                  重疊超過 70% 描述為高度重複曝險。使用不晚於所選成份日的最新共同資料日，按相同股票取較小權重後加總，不把未揭露的資產補成 100%。各比較標的的共同資料日可能不同；並非兩檔 ETF 的歷史績效相關係數。
                </InfoDisclosure>
              </div>
            ) : (
              <p className="mt-4 text-xs text-black/42 dark:text-white/42">尚無共同成份資料日，暫不比較。不同資料日不混算。</p>
            )}
          </details></CardContent>
        </Card>

        <Card className="min-w-0 max-w-full">
          <CardContent className="p-3 md:p-5"><details data-testid="etf-secondary-10"><summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
            <SectionTitle number={10} title="ETF 結構與追蹤品質" status="partial" /><span className="mt-1 block text-xs pp-readable-muted">展開完整分析</span></summary>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between gap-3"><span>Composition as-of</span><strong>{composition.asOf}</strong></div>
              <div className="flex justify-between gap-3"><span>成份來源類型</span><strong>{composition.sourceType}</strong></div>
              <div className="flex items-center justify-between gap-3"><span>來源</span><a className="inline-flex min-h-11 min-w-11 items-center gap-1 font-semibold underline underline-offset-2" href={composition.sourceUrl} target="_blank" rel="noreferrer">{composition.sourceName}<ExternalLink size={12} /></a></div>
              {["費用率", "基金規模 AUM", "成交量／買賣價差", "折溢價", "追蹤誤差", "指數規則", "換股頻率", "配息／累積型態"].map((label) => (
                <div key={label} className="flex justify-between gap-3 border-t border-black/5 pt-2 dark:border-white/6"><span>{label}</span><strong className="text-black/35 dark:text-white/35">unavailable</strong></div>
              ))}
            </div>
            <InfoDisclosure summary="為什麼部分欄位 unavailable" className="mt-3">
              目前 repo 沒有可追溯且穩定更新的免費官方欄位，因此不猜數字；只有找到可驗證公開來源才會接入。
            </InfoDisclosure>
          </details></CardContent>
        </Card>
        </>}
      </section>
    </div>
  );
}

