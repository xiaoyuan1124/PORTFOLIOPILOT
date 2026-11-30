"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw, Search } from "lucide-react";
import type { AppState } from "@/lib/types";
import { latestRevenuePeriod, type RevenueCache } from "@/lib/revenue-data";
import {
  buildRevenueSectorPulse,
  filterRevenueSectorPulse,
  heldRevenueIndustries
} from "@/lib/sector-pulse";
import { percent } from "@/lib/utils";
import { Card, CardContent, GhostButton } from "./ui";
import {SectorRankList} from "./sector-rank-list";
import {researchRevenue} from "@/lib/research-data";
import { MarketSectorPulseResearch } from "./market-sector-pulse-research";

function share(value: number) {
  return `${value.toFixed(1)}%`;
}

function RevenueSectorPulseResearch({ state }: { state: AppState }) {
  const [cache, setCache] = useState<RevenueCache | null>(null);
  const [query, setQuery] = useState("");
  const [heldOnly, setHeldOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const heldCodes = useMemo(
    () => new Set(
      state.holdings
        .filter((holding) => holding.market === "TW" && holding.type !== "cash")
        .map((holding) => holding.symbol.toUpperCase())
    ),
    [state.holdings]
  );

  useEffect(() => {
    let active = true;
    void researchRevenue()
      .then((next) => {
        if (!active) return;
        setCache(next);
        setError("");
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "無法載入官方月營收資料。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function reload() {
    setLoading(true);
    setError("");
    try {
      setCache(await researchRevenue(true));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "無法載入官方月營收資料。");
    } finally {
      setLoading(false);
    }
  }

  const period = cache ? latestRevenuePeriod(cache) : null;
  const allRows = useMemo(() => cache ? buildRevenueSectorPulse(cache) : [], [cache]);
  const heldIndustries = useMemo(() => cache ? heldRevenueIndustries(cache, heldCodes) : new Set<string>(), [cache, heldCodes]);
  const rows = useMemo(
    () => filterRevenueSectorPulse(allRows, query, heldIndustries, heldOnly),
    [allRows, heldIndustries, heldOnly, query]
  );

  return <div className="space-y-3" data-testid="compact-revenue-sector">
    <Card><CardContent className="space-y-2 p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">營收族群脈動</h3><GhostButton disabled={loading} onClick={()=>void reload()} className="text-xs"><RefreshCw size={15} className={loading?"animate-spin":""}/>{loading?"讀取中":"重新讀取"}</GhostButton></div><p className="text-xs">資料月份 {period??"—"} · {allRows.length} 個符合門檻產業</p><details><summary className="flex min-h-11 items-center cursor-pointer text-xs font-medium">統計口徑與資料來源</summary><p className="text-xs leading-5">使用最新官方月營收，至少5家有 YoY，按中位數 YoY 排序；不代表股價強弱或買賣建議。</p>{cache?.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 text-xs underline">{s.name}<ExternalLink size={12}/></a>)}</details>{error&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}</CardContent></Card>
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none opacity-75" size={18}/><input aria-label="搜尋營收產業" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜尋產業，例如：半導體、電子零組件" className="field pl-11"/></div><GhostButton type="button" aria-pressed={heldOnly} onClick={()=>setHeldOnly(v=>!v)}>{heldOnly?"顯示全部族群":"只看持股相關族群"}</GhostButton></div>
    {!loading&&!error&&heldOnly&&heldIndustries.size===0?<p className="py-3 text-xs">目前持股沒有可對應到官方最新營收產業分類的台股。</p>:null}
    <SectorRankList key={query+":"+heldOnly} title="產業營收排行" metric="YoY 中位數" loading={loading} rows={rows.map(row=>({id:row.industry,title:row.industry,subtitle:row.yoyCount+" 家 · "+row.period,held:heldIndustries.has(row.industry),value:row.medianYoyPct,valueText:percent(row.medianYoyPct,1),detail:<div className="grid grid-cols-2 gap-2 text-xs"><p>YoY 正成長 {share(row.positiveYoySharePct)}</p><p>YoY &gt;20% {share(row.over20YoySharePct)}</p><p>MoM 中位數 {row.medianMomPct===null?"—":percent(row.medianMomPct,1)}</p><p>上市 {row.twseCount}／上櫃 {row.tpexCount}</p><p className="col-span-2">公司數 {row.companyCount}；僅描述最新營收橫截面。</p></div>}))}/>
  </div>;
}


export function SectorPulseResearch({ state }: { state: AppState }) {
  const [view, setView] = useState<"market" | "revenue">("market");

  return (
    <div className="space-y-4">
      <div className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-black/6 bg-white/70 p-1 dark:border-white/8 dark:bg-white/4">
        <button
          type="button"
          onClick={() => setView("market")}
          aria-pressed={view==="market"}
          className={`min-h-11 whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition ${view === "market" ? "bg-[#1f332a] text-white shadow-sm dark:bg-[#dce9e2] dark:text-[#122018]" : "text-black/70 hover:text-black dark:text-white/80 dark:hover:text-white"}`}
        >
          市場日行情
        </button>
        <button
          type="button"
          onClick={() => setView("revenue")}
          aria-pressed={view==="revenue"}
          className={`min-h-11 whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition ${view === "revenue" ? "bg-[#1f332a] text-white shadow-sm dark:bg-[#dce9e2] dark:text-[#122018]" : "text-black/70 hover:text-black dark:text-white/80 dark:hover:text-white"}`}
        >
          月營收基本面
        </button>
      </div>

      {view === "market"
        ? <MarketSectorPulseResearch state={state} />
        : <RevenueSectorPulseResearch state={state} />}
    </div>
  );
}
