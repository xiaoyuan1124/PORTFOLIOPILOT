"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import type { AppState } from "@/lib/types";
import type {Density} from "@/lib/app-density";
import {homeDailyMoveLimit} from "@/lib/home-modules";
import { localDateKey } from "@/lib/calc";
import { money, percent } from "@/lib/utils";
import { buildDailyHoldingDrivers, externalCashFlowForDate, summarizeDailyHoldingDrivers } from "@/lib/daily-drivers";
import { researchQuotes,researchRevenue,researchMaterialEventSummary } from "@/lib/research-data";
import {heldEventDigest} from "@/lib/held-event-digest";
import { type TwQuoteCache } from "@/lib/market-data";
import { type MaterialEventSummaryCache } from "@/lib/material-events-data";
import { type RevenueCache } from "@/lib/revenue-data";
import { buildMarketSectorPulse, heldMarketIndustries } from "@/lib/market-sector-pulse";
import { Badge, Card, CardContent, CardHeader, GhostButton, InfoDisclosure } from "./ui";
import { PortfolioContributionChart } from "./portfolio-contribution-chart";

export function DailyPortfolioDrivers({
  state,onNavigate,onOpenEvents,density="standard"
}: {
  state: AppState;
  density?:Density;
  onOpenEvents?:()=>void;
  onNavigate?: (section: "portfolio" | "research", researchKey?: string,type?: "stock"|"etf") => void;
}) {
  const [quotes, setQuotes] = useState<TwQuoteCache | null>(null);
  const [events, setEvents] = useState<MaterialEventSummaryCache | null>(null);
  const [revenue, setRevenue] = useState<RevenueCache | null>(null);
  const [detailsOpen,setDetailsOpen]=useState(false);
  const [expandedMode,setExpandedMode]=useState<Density|null>(null);
  const moveLimit=homeDailyMoveLimit(density);
  const showAllMoves=expandedMode===density;
  const [revenueLoading,setRevenueLoading]=useState(false);
  const [revenueRefresh,setRevenueRefresh]=useState(0);
  const [loading, setLoading] = useState(true);
  const [quoteError, setQuoteError] = useState("");

  async function reload() {
    setLoading(true);
    setQuoteError("");

    if(detailsOpen){setRevenueLoading(true);setRevenueRefresh(v=>v+1);}
    const [quoteResult, eventResult] = await Promise.allSettled([
      researchQuotes(true),
      researchMaterialEventSummary(true)
    ]);

    if (quoteResult.status === "fulfilled") setQuotes(quoteResult.value);
    else {
      setQuotes(null);
      setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
    }

    setEvents(eventResult.status === "fulfilled" ? eventResult.value : null);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;

    void Promise.allSettled([
      researchQuotes(),
      researchMaterialEventSummary()
    ]).then(([quoteResult, eventResult]) => {
      if (!active) return;

      if (quoteResult.status === "fulfilled") {
        setQuotes(quoteResult.value);
        setQuoteError("");
      } else {
        setQuotes(null);
        setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
      }

      setEvents(eventResult.status === "fulfilled" ? eventResult.value : null);
      setLoading(false);
    });

    return () => { active = false; };
  }, []);

  useEffect(()=>{
    if(!detailsOpen)return;
    let active=true;
    void researchRevenue(revenueRefresh>0).then(value=>{if(active)setRevenue(value);},()=>{if(active)setRevenue(null);}).finally(()=>{if(active)setRevenueLoading(false);});
    return ()=>{active=false;};
  },[detailsOpen,revenueRefresh]);

  const today = localDateKey();
  const drivers = useMemo(
    () => quotes ? buildDailyHoldingDrivers(state.holdings.filter(h=>h.quantity>0), quotes) : null,
    [quotes, state.holdings]
  );
  const dailyMoves=useMemo(()=>{
    const matched=new Map((drivers?.rows??[]).map(row=>[row.holdingId,row]));
    const unique=new Map<string,{name:string;symbol:string;market:string;change:number|null;pct:number|null;date:string|null}>();
    for(const holding of state.holdings){
      if(holding.type==="cash"||holding.quantity<=0)continue;
      const row=matched.get(holding.id);
      const symbol=holding.symbol.trim().toUpperCase();
      const key=holding.market+":"+(row?.venue??holding.priceSource??"unknown")+":"+symbol;
      if(!unique.has(key)||row)unique.set(key,{name:holding.name,symbol,market:holding.market,change:row?.change??null,pct:row?.changePct??null,date:row?.date??null});
    }
    return [...unique.values()].sort((a,b)=>Math.abs(b.pct??-0)-Math.abs(a.pct??-0)||a.symbol.localeCompare(b.symbol));
  },[state.holdings,drivers]);
  const cashFlow = useMemo(
    () => externalCashFlowForDate(state.activities, today),
    [state.activities, today]
  );
  const digest=useMemo(()=>heldEventDigest(events,state.holdings,today),[events,state.holdings,today]);
  const eventCount=digest.seeded?"—":digest.todayRows.length.toString();
  const eventStatus=digest.seeded?"官方資料暫不可用":events?.offlineFallback?"離線舊快取，未確認最新公告":digest.complete?"已取得今日快取，非即時":digest.unknown?"部分持股市場未確認":"來源日期待核對";
  const visibleCount=digest.complete?eventCount:digest.todayRows.length?eventCount+"（部分）":"—";
  const heldSectorRows = useMemo(() => {
    if (!detailsOpen || !quotes || !revenue) return [];
    const held = heldMarketIndustries(revenue, state.holdings);
    return buildMarketSectorPulse(quotes, revenue).filter((row) => held.has(row.industry));
  }, [detailsOpen,quotes, revenue, state.holdings]);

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

      <CardContent className="space-y-2 pt-2">
        {quoteError ? (
          <div className="flex gap-2 rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] p-4 text-sm text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>{quoteError}</span>
          </div>
        ) : null}

        <div className="grid gap-1" data-ux-role="daily-key-metrics">
          <div className="rounded-lg border border-black/8 px-2 py-2 text-xs dark:border-white/10">
            <span className="pp-readable-muted">當日持倉影響估算</span>
            <strong className={"mt-1 block text-base tabular-nums "+((drivers?.totalImpactTwd??0)>0?"wb-price-up":(drivers?.totalImpactTwd??0)<0?"wb-price-down":"")}>{drivers?.latestDate ? money(drivers.totalImpactTwd) : "—"}</strong>
            <span className="mt-1 block text-[11px] pp-readable-muted">{drivers?.latestDate ?? "等待官方收盤資料"} · 非實際損益</span>
          </div>
        </div>
        {drivers?.excludedDifferentDate ? (
          <p className="flex items-start gap-1.5 text-[11px] leading-5 text-[#8b6538] dark:text-[#d4ad7c]">
            <AlertTriangle className="mt-0.5 shrink-0" size={13} />
            {drivers.excludedDifferentDate} 檔報價日期不同，已排除計算。
          </p>
        ) : null}

        {drivers?.unmatchedHoldings ? (
          <p className="text-[11px] leading-5 pp-readable-muted">
            另有 {drivers.unmatchedHoldings} 檔資料不足，未納入估算。
          </p>
        ) : null}


        <section data-testid="home-daily-moves" data-initial-limit={moveLimit} className="space-y-2">
          <div><h3 className="text-base font-semibold">持有標的單日漲跌</h3><p className="text-xs pp-readable-muted">{drivers?.latestDate?"最近有效交易日 "+drivers.latestDate:"尚無可驗證交易日"} · 非即時報價；無資料不補猜。</p></div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(70px,.6fr)_minmax(65px,.6fr)] gap-2 border-b border-current/10 py-1 text-xs pp-readable-muted"><span>標的</span><span className="text-right">股價漲跌</span><span className="text-right">漲跌幅</span></div>
          {dailyMoves.slice(0,showAllMoves?dailyMoves.length:moveLimit).map(row=><div key={row.market+":"+row.symbol+":"+row.name+":"+dailyMoves.indexOf(row)} data-testid="home-daily-move-row" className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(70px,.6fr)_minmax(65px,.6fr)] items-center gap-2 border-b border-current/10 py-1 text-xs"><span className="min-w-0"><strong className="block truncate">{row.symbol} {row.name}</strong><span className="pp-readable-muted">{row.date??(row.market==="US"?"美股日行情未接入":"日漲跌資料不足")}</span></span><span className={"text-right tabular-nums "+((row.change??0)>0?"wb-price-up":(row.change??0)<0?"wb-price-down":"")}>{row.change===null?"—":(row.change>0?"+":"")+row.change.toLocaleString("zh-TW",{maximumFractionDigits:4})}</span><span className={"text-right tabular-nums "+((row.pct??0)>0?"wb-price-up":(row.pct??0)<0?"wb-price-down":"")}>{row.pct===null?"—":percent(row.pct,2)}</span></div>)}
          {!dailyMoves.length&&<p className="py-2 text-xs pp-readable-muted">尚無持有標的。</p>}
          {dailyMoves.length>moveLimit&&<button type="button" aria-expanded={showAllMoves} className="min-h-11 text-xs underline" onClick={()=>setExpandedMode(showAllMoves?null:density)}>{showAllMoves?"收合至前 "+moveLimit+" 檔":"顯示全部 "+dailyMoves.length+" 檔"}</button>}
        </section>
        {!!drivers?.rows.length&&<div className="grid grid-cols-2 gap-2" data-testid="home-driver-summary">{([["最大推升",contribution.topPositive],["最大拖累",contribution.topNegative]] as const).map(([label,row])=><div key={label} className="min-w-0 rounded-lg border border-current/10 p-2"><p className="text-xs pp-readable-muted">{label}</p>{row&&onNavigate?<button type="button" className="min-h-11 w-full text-left" onClick={()=>onNavigate("research",row.venue+":"+row.symbol,row.holdingType)}><strong className="block truncate text-sm">{row.symbol} {row.name}</strong><span className={"text-xs tabular-nums "+(row.impactTwd>0?"wb-price-up":"wb-price-down")}>{money(row.impactTwd)}</span></button>:<strong className="block text-sm">{row?row.symbol+" "+money(row.impactTwd):"—"}</strong>}</div>)}</div>}
        {<details aria-label="持股公告摘要" className="rounded-lg border border-current/10 px-2" data-testid="held-event-digest"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">持股公告 · {visibleCount} 筆 · {eventStatus}</summary><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{digest.todayRows.length?"今日已取得公告":"近期已取得公告"}</h3>{onOpenEvents&&<button type="button" className="min-h-11 text-xs underline" onClick={onOpenEvents}>查看完整公告</button>}</div>{digest.preview.map(row=><div key={JSON.stringify([row.market,row.code,row.publishedDate,row.publishedTime,row.subject,"eventId" in row?row.eventId:row.detail])} className="border-t border-current/10 py-2"><p className="text-xs opacity-90">{row.code} {row.name} · {row.market} · {row.publishedDate} {row.publishedTime.slice(0,5)}</p><p className="mt-1 line-clamp-2 break-words text-sm font-medium">{row.subject}</p></div>)}{!digest.preview.length&&<p className="text-xs opacity-90">{digest.complete?"目前快取未列出持股公告，非即時監控。":"資料不足，不能判定沒有公告。"}</p>}<p className="mt-2 text-xs opacity-90">{digest.sourceDates.map(x=>x.market+" "+(x.day??"未知")).join(" · ")||"來源日期未知"}{digest.unknown?" · "+digest.unknown+" 個部位市場未確認":""}</p></details>}
        <details className="rounded-lg border border-black/8 px-2 text-xs dark:border-white/10" data-ux-role="daily-drivers-details" onToggle={e=>{const open=e.currentTarget.open;setDetailsOpen(open);if(open)setRevenueLoading(true);}}>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">查看變動明細與計算依據</summary>
          {detailsOpen&&<div className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <span className="text-xs pp-readable-muted">今日外部現金流</span>
            <strong className="mt-1 block text-xl tabular-nums">{money(cashFlow.netTwd)}</strong>
            <span className="mt-1 block text-[11px] leading-5 pp-readable-muted">
              {cashFlow.count ? `${cashFlow.count} 筆入金／出金，與投資損益分開` : "今天沒有記錄入金／出金"}
            </span>
          </div>

          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <span className="text-xs pp-readable-muted">持股相關族群</span>
            <strong className="mt-1 block truncate text-sm">
              {strongestHeldSector ? `${strongestHeldSector.industry} ${percent(strongestHeldSector.medianChangePct, 2)}` : "—"}
            </strong>
            <span className="mt-1 block text-[11px] leading-5 pp-readable-muted">
              {weakestHeldSector && weakestHeldSector !== strongestHeldSector
                ? `相對較弱：${weakestHeldSector.industry} ${percent(weakestHeldSector.medianChangePct, 2)}`
                : revenueLoading ? "正在載入族群資料" : revenue ? "依官方日行情中位數描述" : "族群資料暫時不可用"}
            </span>
          </div>
        </div>

        {drivers?.rows.length ? (
          <div className="rounded-2xl border border-black/6 p-4 dark:border-white/8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">今日持倉貢獻</p>
                <p className="mt-1 text-xs pp-readable-muted">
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
                <span className="pp-readable-muted">最大推升</span>
                <strong className="mt-1 block">
                  {contribution.topPositive
                    ? `${contribution.topPositive.symbol} · ${contribution.topPositive.name} · ${money(contribution.topPositive.impactTwd)}`
                    : "—"}
                </strong>
              </div>
              <div className="rounded-xl bg-black/[.025] p-3 text-xs dark:bg-white/[.035]">
                <span className="pp-readable-muted">最大拖累</span>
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


          </div>}
        </details>
      </CardContent>
    </Card>
  );
}
