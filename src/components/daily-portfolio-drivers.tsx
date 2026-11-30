"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import type { AppState } from "@/lib/types";
import { localDateKey } from "@/lib/calc";
import { money, percent } from "@/lib/utils";
import { buildDailyHoldingDrivers, externalCashFlowForDate, summarizeDailyHoldingDrivers } from "@/lib/daily-drivers";
import { researchQuotes,researchRevenue,researchMaterialEvents } from "@/lib/research-data";
import {heldEventDigest} from "@/lib/held-event-digest";
import { type TwQuoteCache } from "@/lib/market-data";
import { type MaterialEventCache } from "@/lib/material-events-data";
import { type RevenueCache } from "@/lib/revenue-data";
import { buildMarketSectorPulse, heldMarketIndustries } from "@/lib/market-sector-pulse";
import { Badge, Card, CardContent, CardHeader, GhostButton, InfoDisclosure } from "./ui";
import { PortfolioContributionChart } from "./portfolio-contribution-chart";

export function DailyPortfolioDrivers({
  state,onNavigate,onOpenEvents
}: {
  state: AppState;
  onOpenEvents?:()=>void;
  onNavigate?: (section: "portfolio" | "research", researchKey?: string,type?: "stock"|"etf") => void;
}) {
  const [quotes, setQuotes] = useState<TwQuoteCache | null>(null);
  const [events, setEvents] = useState<MaterialEventCache | null>(null);
  const [revenue, setRevenue] = useState<RevenueCache | null>(null);
  const [loading, setLoading] = useState(true);
  const [quoteError, setQuoteError] = useState("");

  async function reload() {
    setLoading(true);
    setQuoteError("");

    const [quoteResult, eventResult, revenueResult] = await Promise.allSettled([
      researchQuotes(true),
      researchMaterialEvents(true),
      researchRevenue(true)
    ]);

    if (quoteResult.status === "fulfilled") setQuotes(quoteResult.value);
    else {
      setQuotes(null);
      setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
    }

    setEvents(eventResult.status === "fulfilled" ? eventResult.value : null);
    setRevenue(revenueResult.status === "fulfilled" ? revenueResult.value : null);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;

    void Promise.allSettled([
      researchQuotes(),
      researchMaterialEvents(),
      researchRevenue()
    ]).then(([quoteResult, eventResult, revenueResult]) => {
      if (!active) return;

      if (quoteResult.status === "fulfilled") {
        setQuotes(quoteResult.value);
        setQuoteError("");
      } else {
        setQuotes(null);
        setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
      }

      setEvents(eventResult.status === "fulfilled" ? eventResult.value : null);
      setRevenue(revenueResult.status === "fulfilled" ? revenueResult.value : null);
      setLoading(false);
    });

    return () => { active = false; };
  }, []);

  const today = localDateKey();
  const drivers = useMemo(
    () => quotes ? buildDailyHoldingDrivers(state.holdings, quotes) : null,
    [quotes, state.holdings]
  );
  const cashFlow = useMemo(
    () => externalCashFlowForDate(state.activities, today),
    [state.activities, today]
  );
  const digest=useMemo(()=>heldEventDigest(events,state.holdings,today),[events,state.holdings,today]);
  const eventCount=digest.seeded?"—":digest.todayRows.length.toString();
  const eventStatus=digest.seeded?"官方資料暫不可用":digest.complete?"已取得今日快取，非即時":digest.unknown?"部分持股市場未確認":"來源日期待核對";
  const visibleCount=digest.complete?eventCount:digest.todayRows.length?eventCount+"（部分）":"—";
  const heldSectorRows = useMemo(() => {
    if (!quotes || !revenue) return [];
    const held = heldMarketIndustries(revenue, state.holdings);
    return buildMarketSectorPulse(quotes, revenue).filter((row) => held.has(row.industry));
  }, [quotes, revenue, state.holdings]);

  const strongestHeldSector = heldSectorRows[0] ?? null;
  const weakestHeldSector = heldSectorRows.at(-1) ?? null;
  const contribution = useMemo(
    () => summarizeDailyHoldingDrivers(drivers?.rows ?? []),
    [drivers?.rows]
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="mt-1 text-lg font-semibold">今日資產變動</h2>
          </div>
          <GhostButton disabled={loading} onClick={() => void reload()}>
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            {loading ? "同步中" : "重新同步"}
          </GhostButton>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {quoteError ? (
          <div className="flex gap-2 rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] p-4 text-sm text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>{quoteError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2" data-ux-role="daily-key-metrics">
          <div className="rounded-xl border border-black/8 px-3 py-2.5 text-xs dark:border-white/10">
            <span className="text-black/50 dark:text-white/50">當日持倉影響估算</span>
            <strong className={"mt-1 block text-base tabular-nums "+((drivers?.totalImpactTwd??0)>0?"wb-price-up":(drivers?.totalImpactTwd??0)<0?"wb-price-down":"")}>{drivers?.latestDate ? money(drivers.totalImpactTwd) : "—"}</strong>
            <span className="mt-1 block text-[11px] text-black/40 dark:text-white/40">{drivers?.latestDate ?? "等待官方收盤資料"} · 非實際損益</span>
          </div>
          <div className="rounded-xl border border-black/8 px-3 py-2.5 text-xs dark:border-white/10">
            <span className="text-black/50 dark:text-white/50">今日持股重大訊息</span>
            <strong className="mt-1 block text-base tabular-nums">{visibleCount} 筆</strong>
            <span className="mt-1 block text-xs opacity-90">{eventStatus}</span>
          </div>
        </div>
        {(digest.knownCount>0||digest.unknown>0)&&<section aria-label="持股公告摘要" className="rounded-xl border border-current/10 p-3" data-testid="held-event-digest"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{digest.todayRows.length?"今日已取得公告":"近期已取得公告"}</h3>{onOpenEvents&&<button type="button" className="min-h-11 text-xs underline" onClick={onOpenEvents}>查看完整公告</button>}</div>{digest.preview.map(row=><div key={JSON.stringify([row.market,row.code,row.publishedDate,row.publishedTime,row.subject,row.detail])} className="border-t border-current/10 py-2"><p className="text-xs opacity-90">{row.code} {row.name} · {row.market} · {row.publishedDate} {row.publishedTime.slice(0,5)}</p><p className="mt-1 line-clamp-2 break-words text-sm font-medium">{row.subject}</p></div>)}{!digest.preview.length&&<p className="text-xs opacity-90">{digest.complete?"目前快取未列出持股公告，非即時監控。":"資料不足，不能判定沒有公告。"}</p>}<p className="mt-2 text-xs opacity-90">{digest.sourceDates.map(x=>x.market+" "+(x.day??"未知")).join(" · ")||"來源日期未知"}{digest.unknown?" · "+digest.unknown+" 個部位市場未確認":""}</p></section>}
        {drivers?.excludedDifferentDate ? (
          <p className="flex items-start gap-1.5 text-[11px] leading-5 text-[#8b6538] dark:text-[#d4ad7c]">
            <AlertTriangle className="mt-0.5 shrink-0" size={13} />
            {drivers.excludedDifferentDate} 檔報價日期不同，已排除計算。
          </p>
        ) : null}

        {drivers?.unmatchedHoldings ? (
          <p className="text-[11px] leading-5 text-black/35 dark:text-white/35">
            另有 {drivers.unmatchedHoldings} 檔資料不足，未納入估算。
          </p>
        ) : null}


        {!!drivers?.rows.length&&<div className="divide-y divide-current/10" data-testid="home-holding-drivers">{drivers.rows.slice(0,3).map(r=><button key={r.holdingId} type="button" onClick={()=>onNavigate?.("research",r.venue+":"+r.symbol,r.holdingType)} className="flex w-full min-h-11 items-center gap-2 text-left text-sm"><span className="min-w-0 flex-1 break-words">{r.symbol} {r.name}</span><span className={"shrink-0 tabular-nums "+(r.impactTwd>0?"wb-price-up":r.impactTwd<0?"wb-price-down":"")}>{r.impactTwd>0?"+":""}{money(r.impactTwd)}</span></button>)}</div>}
        <details className="rounded-xl border border-black/8 px-3 py-2.5 text-xs dark:border-white/10" data-ux-role="daily-drivers-details">
          <summary className="min-h-8 cursor-pointer font-semibold">查看變動明細與計算依據</summary>
          <div className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#edf2ee] p-4 dark:bg-[#17201b]">
            <span className="text-xs text-black/45 dark:text-white/45">台股持倉影響估算</span>
            <strong className="mt-1 block text-xl tabular-nums">
              {drivers?.latestDate ? money(drivers.totalImpactTwd) : "—"}
            </strong>
            <span className="mt-1 block text-[11px] leading-5 text-black/38 dark:text-white/38">
              {drivers?.latestDate
                ? `${drivers.latestDate} 官方收盤 · ${drivers.matchedHoldings}/${drivers.eligibleHoldings} 檔納入`
                : "等待可比較的官方收盤資料"}
            </span>
          </div>

          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <span className="text-xs text-black/45 dark:text-white/45">今日外部現金流</span>
            <strong className="mt-1 block text-xl tabular-nums">{money(cashFlow.netTwd)}</strong>
            <span className="mt-1 block text-[11px] leading-5 text-black/38 dark:text-white/38">
              {cashFlow.count ? `${cashFlow.count} 筆入金／出金，與投資損益分開` : "今天沒有記錄入金／出金"}
            </span>
          </div>

          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <span className="text-xs text-black/45 dark:text-white/45">今日持股重大訊息</span>
            <strong className="mt-1 block text-xl tabular-nums">{visibleCount}</strong>
            <span className="mt-1 block text-[11px] leading-5 text-black/38 dark:text-white/38">
              {eventStatus}
            </span>
          </div>

          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <span className="text-xs text-black/45 dark:text-white/45">持股相關族群</span>
            <strong className="mt-1 block truncate text-sm">
              {strongestHeldSector ? `${strongestHeldSector.industry} ${percent(strongestHeldSector.medianChangePct, 2)}` : "—"}
            </strong>
            <span className="mt-1 block text-[11px] leading-5 text-black/38 dark:text-white/38">
              {weakestHeldSector && weakestHeldSector !== strongestHeldSector
                ? `相對較弱：${weakestHeldSector.industry} ${percent(weakestHeldSector.medianChangePct, 2)}`
                : revenue ? "依官方日行情中位數描述" : "族群資料暫時不可用"}
            </span>
          </div>
        </div>

        {drivers?.rows.length ? (
          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">今日持倉貢獻</p>
                <p className="mt-1 text-xs text-black/40 dark:text-white/40">
                  {drivers.latestDate} · 依當日官方收盤漲跌 × 目前持有數量估算
                </p>
              </div>
              <Badge>{drivers.matchedHoldings}/{drivers.eligibleHoldings} 檔覆蓋</Badge>
            </div>
            <PortfolioContributionChart rows={drivers.rows} />
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div className="mini-metric"><span>推升合計</span><strong>{money(contribution.positiveImpactTwd)}</strong></div>
              <div className="mini-metric"><span>拖累合計</span><strong>{money(contribution.negativeImpactTwd)}</strong></div>
              <div className="mini-metric"><span>淨影響</span><strong>{money(contribution.netImpactTwd)}</strong></div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-black/[.025] p-3 text-xs dark:bg-white/[.035]">
                <span className="text-black/40 dark:text-white/40">最大推升</span>
                <strong className="mt-1 block">
                  {contribution.topPositive
                    ? `${contribution.topPositive.symbol} · ${contribution.topPositive.name} · ${money(contribution.topPositive.impactTwd)}`
                    : "—"}
                </strong>
              </div>
              <div className="rounded-xl bg-black/[.025] p-3 text-xs dark:bg-white/[.035]">
                <span className="text-black/40 dark:text-white/40">最大拖累</span>
                <strong className="mt-1 block">
                  {contribution.topNegative
                    ? `${contribution.topNegative.symbol} · ${contribution.topNegative.name} · ${money(contribution.topNegative.impactTwd)}`
                    : "—"}
                </strong>
              </div>
            </div>
            <InfoDisclosure summary="這張貢獻圖怎麼算" className="mt-3">
              使用目前持有數量 × 官方最新同日收盤漲跌估算每個台股股票／台灣 ETF 的當日持倉影響。它不是券商逐筆損益，也不把入金、出金混進投資表現；不同交易日或缺乏可比報價的標的不會被硬塞進合計。
            </InfoDisclosure>
          </div>
        ) : null}


          </div>
        </details>
      </CardContent>
    </Card>
  );
}
