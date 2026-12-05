"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Search } from "lucide-react";
import type { AppState } from "@/lib/types";
import { cacheMarketFreshness, type TwQuoteCache } from "@/lib/market-data";
import { type RevenueCache } from "@/lib/revenue-data";
import {
  buildMarketSectorPulse,
  filterMarketSectorPulse,
  heldMarketIndustries
} from "@/lib/market-sector-pulse";
import {SectorRotationPanel} from "./sector-rotation-panel";
import {marketBreadth} from "@/lib/market-breadth";
import { percent } from "@/lib/utils";
import { Card, CardContent, GhostButton } from "./ui";
import {SectorRankList} from "./sector-rank-list";
import {researchQuotes,researchRevenue} from "@/lib/research-data";

function share(value: number) {
  return `${value.toFixed(1)}%`;
}

export function MarketSectorPulseResearch({ state }: { state: AppState }) {
  const [quotes, setQuotes] = useState<TwQuoteCache | null>(null);
  const [revenue, setRevenue] = useState<RevenueCache | null>(null);
  const [query, setQuery] = useState("");
  const [heldOnly, setHeldOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function reload() {
    setLoading(true);
    setError("");
    try {
      const [nextQuotes, nextRevenue] = await Promise.all([
        researchQuotes(true),
        researchRevenue(true)
      ]);
      setQuotes(nextQuotes);
      setRevenue(nextRevenue);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "無法載入官方市場族群資料。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.all([researchQuotes(), researchRevenue()])
      .then(([nextQuotes, nextRevenue]) => {
        if (!active) return;
        setQuotes(nextQuotes);
        setRevenue(nextRevenue);
        setError("");
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "無法載入官方市場族群資料。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const allRows = useMemo(
    () => quotes && revenue ? buildMarketSectorPulse(quotes, revenue) : [],
    [quotes, revenue]
  );
  const heldIndustries = useMemo(
    () => revenue ? heldMarketIndustries(revenue, state.holdings) : new Set<string>(),
    [revenue, state.holdings]
  );
  const rows = useMemo(
    () => filterMarketSectorPulse(allRows, query, heldIndustries, heldOnly),
    [allRows, heldIndustries, heldOnly, query]
  );
  const freshness = quotes ? cacheMarketFreshness(quotes) : { TWSE: null, TPEx: null };
  const breadth=quotes&&revenue?marketBreadth(quotes,revenue):null;

  const rankAnchor=useRef<HTMLDivElement>(null);
  function selectIndustry(industry:string){
    setQuery(industry);setHeldOnly(false);
    window.requestAnimationFrame(()=>rankAnchor.current?.scrollIntoView({block:"start",behavior:"auto"}));
  }

  return <div className="space-y-3" data-testid="compact-market-sector">
    <Card><CardContent className="space-y-2 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">市場族群脈動</h3><GhostButton type="button" disabled={loading} onClick={()=>void reload()} className="text-xs"><RefreshCw size={15} className={loading?"animate-spin":""}/>{loading?"讀取中":"重新讀取"}</GhostButton></div>
      <p className="text-xs">上市 {freshness.TWSE??"—"} · 上櫃 {freshness.TPEx??"—"} · {allRows.length} 個符合門檻產業</p>
      <details><summary className="flex min-h-11 items-center cursor-pointer text-xs font-medium">統計口徑與資料來源</summary><p className="text-xs leading-5">官方當日 Change 回推漲跌，按產業中位數排序；至少5家可比較。排除除權息／不比價等缺值；只描述當日，不代表法人資金流、還原權值報酬或買賣建議。</p>{quotes?.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 text-xs underline">{s.name}<ExternalLink size={12}/></a>)}</details>
      {error&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
      {quotes?.offlineFallback&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">離線備援，非最新市場資料。</p>}
    </CardContent></Card>
    {breadth&&<Card><CardContent className="space-y-2 p-3" data-testid="market-breadth"><h3 className="text-sm font-semibold">市場廣度 · 漲跌家數</h3>{breadth.markets.map(m=><div key={m.market} className="space-y-1 text-xs"><p>{m.market} · {m.date??"—"} · 覆蓋 {m.sample}/{m.expected}</p><div className="flex h-3 overflow-hidden rounded" role="img" aria-label={m.up+" 漲 "+m.flat+" 平 "+m.down+" 跌"}>{m.sample>0&&<><div style={{width:m.up/m.sample*100+"%",background:"var(--pp-profit)"}}/><div style={{width:m.flat/m.sample*100+"%",background:"var(--pp-neutral)"}}/><div style={{width:m.down/m.sample*100+"%",background:"var(--pp-loss)"}}/></>}</div><p>上漲 {m.up} · 平盤 {m.flat} · 下跌 {m.down}</p></div>)}{!breadth.aligned&&<p className="text-xs">上市與上櫃日期不同，不合計。</p>}<details><summary className="flex min-h-11 items-center cursor-pointer text-xs">樣本說明</summary><p className="text-xs">僅公司營收名單及同市場當日有效官方漲跌；ETF、缺值及重複列不列入。</p></details></CardContent></Card>}
    <div ref={rankAnchor} className="scroll-mt-28 space-y-2">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none opacity-75" size={18}/><input aria-label="搜尋市場產業" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜尋產業，例如：半導體、電子零組件" className="field pl-11"/></div>
        <GhostButton type="button" aria-pressed={heldOnly} onClick={()=>setHeldOnly(v=>!v)}>{heldOnly?"顯示全部族群":"只看持股相關族群"}</GhostButton>
      </div>
      {query&&<GhostButton type="button" onClick={()=>setQuery("")} className="text-xs">清除產業篩選</GhostButton>}
      {!loading&&!error&&heldOnly&&heldIndustries.size===0?<p className="py-3 text-xs">目前持股沒有可對應到官方產業分類的台股。</p>:null}
      <SectorRankList key={query+":"+heldOnly} title="當日產業排行" metric="漲跌中位數" loading={loading} rows={rows.map(row=>({id:row.industry,title:row.industry,subtitle:row.sampleCount+" 家 · "+(row.twseDate??row.tpexDate??"—"),held:heldIndustries.has(row.industry),value:row.medianChangePct,valueText:percent(row.medianChangePct,2),detail:<div className="grid grid-cols-2 gap-2 text-xs"><p>上漲家數 {share(row.upSharePct)}</p><p>下跌家數 {share(row.downSharePct)}</p><p>平盤 {share(row.flatSharePct)}</p><p>上市 {row.twseCount}／上櫃 {row.tpexCount}</p><p className="col-span-2">上市資料日 {row.twseDate??"—"}；上櫃 {row.tpexDate??"—"}。</p></div>}))}/>
    </div>
    {!!allRows.length&&<details className="rounded-xl border border-current/15 px-3" data-testid="sector-heatmap"><summary className="flex min-h-11 items-center cursor-pointer text-sm font-semibold">產業熱力圖 · {allRows.length} 個產業</summary><p className="text-xs pb-2">紅漲綠跌；點選產業即可查看同一份排行明細，不等同法人資金流。</p><div className="grid grid-cols-2 gap-2 pb-3 sm:grid-cols-4">{allRows.map(r=><button type="button" key={r.industry} data-sector={r.industry} onClick={()=>selectIndustry(r.industry)} className="min-h-11 min-w-0 rounded-md border border-current/15 p-2 text-left text-xs" style={{background:r.medianChangePct>0?"rgba(214,90,90,"+Math.min(.25,.06+Math.abs(r.medianChangePct)*.03)+")":r.medianChangePct<0?"rgba(38,156,118,"+Math.min(.25,.06+Math.abs(r.medianChangePct)*.03)+")":"rgba(128,128,128,.08)"}}><strong className="block break-words">{r.industry}</strong><span className="tabular-nums">{percent(r.medianChangePct,2)} · {r.sampleCount} 家</span></button>)}</div></details>}
    <SectorRotationPanel expectedDate={freshness.TWSE===freshness.TPEx?freshness.TWSE:null} onSelect={selectIndustry}/>
  </div>;
}
