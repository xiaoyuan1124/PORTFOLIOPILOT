"use client";

import { useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { benchmarkById, type BenchmarkCache } from "@/lib/benchmark";
import {researchHistory as loadTwPriceHistory,researchBenchmarks as loadBundledBenchmarks} from "@/lib/research-data";
import { type TwPriceHistorySeries } from "@/lib/price-history-data";
import {chartScale,formatAxis} from "@/lib/chart-scale";
import { priceHistoryMetrics, exactRelativePricePerformancePct } from "@/lib/price-history";
import { Card, CardContent, InfoDisclosure } from "./ui";
import { useResumeRefreshKey } from "./use-resume-refresh-key";
import {WorkbenchPriceChart} from "./workbench-price-chart";

function signedPct(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function SecurityPriceHistoryCard({
  market,
  symbol,
  workbench=false
}: {
  market: "TWSE" | "TPEx";
  symbol: string;
  workbench?:boolean;
}) {
  const requestKey = `${market}:${symbol.trim().toUpperCase()}`;
  const [loadState, setLoadState] = useState<{
    key: string;
    history: TwPriceHistorySeries | null;
    error: string;
  }>({ key: "", history: null, error: "" });
  const [benchmarkCache, setBenchmarkCache] = useState<BenchmarkCache | null>(null);
  const resumeRefreshKey = useResumeRefreshKey();

  useEffect(() => {
    let active = true;
    const controller=new AbortController();
    const request=loadTwPriceHistory(market,symbol,controller.signal);
    void request
      .then((value) => {
        if (!active) return;
        setLoadState({ key: requestKey, history: value, error: "" });
      })
      .catch((cause) => {
        if (!active) return;
        setLoadState({
          key: requestKey,
          history: null,
          error: cause instanceof Error ? cause.message : "歷史行情暫時不可用。"
        });
      });
    return () => { active = false;controller.abort(); };
  }, [market, requestKey, resumeRefreshKey, symbol]);

  useEffect(() => {
    let active = true;
    void loadBundledBenchmarks()
      .then((cache) => {
        if (active) setBenchmarkCache(cache);
      })
      .catch(() => {
        if (active) setBenchmarkCache(null);
      });
    return () => { active = false; };
  }, [resumeRefreshKey]);

  const current = loadState.key === requestKey ? loadState : null;
  const history = current?.history ?? null;
  const loading = !current;
  const error = current?.error ?? "";
  const metrics = useMemo(
    () => history ? priceHistoryMetrics(history.points) : null,
    [history]
  );

  const legacyScale=useMemo(()=>metrics&&!workbench?chartScale(metrics.points.map(p=>p[1])):null,[metrics,workbench]);
  const legacyPlot=useMemo(()=>metrics&&!workbench?metrics.points.map(([date,close])=>({date,close})):[],[metrics,workbench]);
  const priceBenchmark = benchmarkCache ? benchmarkById(benchmarkCache, "TWSE:TAIEX-PRICE") : null;

  function relativeFor(period: { startDate: string; endDate: string; returnPct: number } | null | undefined) {
    return exactRelativePricePerformancePct(period,priceBenchmark);
  }

  const relative = metrics ? {
    oneMonth: relativeFor(metrics.oneMonth),
    threeMonth: relativeFor(metrics.threeMonth),
    sixMonth: relativeFor(metrics.sixMonth),
    oneYear: relativeFor(metrics.oneYear)
  } : null;

  return (
    <Card>
      <CardContent className="p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-semibold">官方歷史價格</h4>
            <p className="mt-1 text-xs pp-readable-muted">1M / 3M / 6M / 1Y 價格報酬、回撤與波動度</p>
          </div>
          {metrics ? <span className="text-[11px] pp-readable-muted">{metrics.latestDate}</span> : null}
        </div>

        {metrics ? (
          <>
            {(metrics.extremeGapDates.length>0||metrics.conflictingDates.length>0||metrics.invalidObservationCount>0)&&<p role="status" className="mt-2 rounded-lg border border-amber-500/30 p-2 text-xs text-amber-700 dark:text-amber-300">{metrics.extremeGapDates.length>0?"原始收盤存在逾30%相鄰觀測斷層（"+metrics.extremeGapDates.slice(0,3).join("、")+"）；可能為公司行動、缺漏或異常。跨斷層報酬、全期回撤與波動度暫不提供。":""}{(metrics.conflictingDates.length>0||metrics.invalidObservationCount>0)?" 行情日期或價格有衝突／無效紀錄，暫不計算。":""}</p>}
            {workbench&&history?<WorkbenchPriceChart key={requestKey} history={history}/>:null}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="mini-metric"><span>1M</span><strong>{metrics.oneMonth?signedPct(metrics.oneMonth.returnPct):"期間不足／待核對"}</strong>{metrics.oneMonth&&<small className="block font-normal pp-readable-muted">{metrics.oneMonth.startDate} – {metrics.oneMonth.endDate}</small>}<small className="mt-1 block font-normal pp-readable-muted">相對加權 {signedPct(relative?.oneMonth)}</small></div>
              <div className="mini-metric"><span>3M</span><strong>{metrics.threeMonth?signedPct(metrics.threeMonth.returnPct):"期間不足／待核對"}</strong>{metrics.threeMonth&&<small className="block font-normal pp-readable-muted">{metrics.threeMonth.startDate} – {metrics.threeMonth.endDate}</small>}<small className="mt-1 block font-normal pp-readable-muted">相對加權 {signedPct(relative?.threeMonth)}</small></div>
              <div className="mini-metric"><span>6M</span><strong>{metrics.sixMonth?signedPct(metrics.sixMonth.returnPct):"期間不足／待核對"}</strong>{metrics.sixMonth&&<small className="block font-normal pp-readable-muted">{metrics.sixMonth.startDate} – {metrics.sixMonth.endDate}</small>}<small className="mt-1 block font-normal pp-readable-muted">相對加權 {signedPct(relative?.sixMonth)}</small></div>
              <div className="mini-metric"><span>1Y</span><strong>{metrics.oneYear?signedPct(metrics.oneYear.returnPct):"期間不足／待核對"}</strong>{metrics.oneYear&&<small className="block font-normal pp-readable-muted">{metrics.oneYear.startDate} – {metrics.oneYear.endDate}</small>}<small className="mt-1 block font-normal pp-readable-muted">相對加權 {signedPct(relative?.oneYear)}</small></div>
              <div className="mini-metric"><span>最大回撤</span><strong>{signedPct(metrics.maxDrawdownPct)}</strong></div>
              <div className="mini-metric"><span>年化波動度</span><strong>{signedPct(metrics.annualizedVolatilityPct)}</strong></div>
            </div>
            {!workbench&&legacyScale?<div className="mt-4 h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={legacyPlot} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="date" axisLine={false} tickLine={false} minTickGap={32} tick={{ fontSize: 10 }} tickFormatter={(value) => String(value).slice(5)} />
                  <YAxis width={62} domain={legacyScale.domain} ticks={legacyScale.ticks} tickFormatter={v=>formatAxis(Number(v),legacyScale.step)} tick={{fontSize:11}}/>
                  <Tooltip
                    labelFormatter={(label) => String(label)}
                    formatter={(value) => [Number(value).toFixed(2), "收盤價"]}
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="close" stroke="#456b58" strokeWidth={2} fill="#456b58" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>:null}
            <p className="mt-2 text-[11px] pp-readable-muted">{metrics.firstDate} → {metrics.latestDate} · {metrics.points.length} 個交易日</p>
            <InfoDisclosure summary="歷史價格口徑" className="mt-3">
              未滿指定期間或缺少鄰近起始日收盤價時，顯示期間不足，不把上市以來報酬充當指定期間。使用 TWSE／TPEx 官方每日收盤價。這是 raw price return，不含現金股利再投資，也沒有自行製作還原價；除權息會直接反映在價格序列，因此不可視為總報酬。「相對加權」使用完全相同起訖日期的 TWSE TAIEX Price Index；日期不對齊時留空，兩邊都採價格報酬口徑；數值代表相對價格表現，不是投資評級。
            </InfoDisclosure>
          </>
        ) : (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-black/[.025] p-4 text-sm dark:bg-white/[.035]">
            <Info size={17} className="mt-0.5 shrink-0 pp-readable-muted" />
            <div>
              <p className="font-semibold">{loading ? "載入歷史行情中" : "歷史行情尚未可用"}</p>
              <p className="mt-1 text-xs leading-5 pp-readable-muted">{loading ? "正在讀取官方歷史價格分桶。" : error || "等待歷史行情快取建立。"}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
