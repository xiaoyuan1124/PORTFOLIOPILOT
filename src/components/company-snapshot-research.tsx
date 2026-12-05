"use client";
import {OptionalResearchCard} from "./optional-research-card";
import {RESEARCH_COLLAPSE_KEY,parseResearchCollapse,collapseResearchCard} from "@/lib/research-card-collapse";
import type {Density} from "@/lib/app-density";
import {stockResearchPresentation,preferredStockResearchTab,parseStockResearchDefault,STOCK_RESEARCH_DEFAULT_KEY,STOCK_RESEARCH_TABS,type StockResearchTab} from "@/lib/stock-research-presentation";
import {researchInstitutional as loadBundledInstitutional10d, researchQuotes as loadBundledTwQuotes, researchQuarterly as loadBundledQuarterlyMargins, researchRevenue as loadBundledRevenue, researchRevenueHistory as loadBundledRevenueHistory, researchValuations as loadBundledValuations} from "@/lib/research-data";

import { Fragment, useEffect, useMemo, useState } from "react";
import { STOCK_CARD_ORDER_KEY, STOCK_RESEARCH_CARDS, parseStockCardOrder, stockCardOrder, moveStockCard, type StockResearchCard } from "@/lib/stock-card-order";
import { useResumeRefreshKey } from "./use-resume-refresh-key";
import { ArrowUp, ArrowDown, ExternalLink, RefreshCw, Search } from "lucide-react";
import type { AppState } from "@/lib/types";
import { buildCompanySnapshots, companySnapshotsForView, isHeldCompanySnapshot } from "@/lib/company-snapshot";
import { type InstitutionalCache } from "@/lib/institutional-data";
import { type TwQuoteCache } from "@/lib/market-data";
import { type GateStatus, type QuarterlyMarginCache } from "@/lib/quarterly-financials";
import { type RevenueCache } from "@/lib/revenue-data";
import { type RevenueHistoryCache } from "@/lib/revenue-history";
import { resolveHeldTwSecurityKeys } from "@/lib/research-holdings";
import { evaluateOfficialStrategy, type SourceRef } from "@/lib/strategy-gates";
import { valuationSource, type ValuationCache } from "@/lib/valuation-data";
import { marketPrice, percent } from "@/lib/utils";
import { Badge, Card, CardContent, GhostButton } from "./ui";
import {SecurityTradeActions} from "./security-trade-actions";
import { ResearchCost } from "./research-cost";
import { SecurityPriceHistoryCard } from "./security-price-history-card";
import { StockDecisionPanel } from "./stock-decision-panel";
import { MaterialEventsResearch } from "./material-events-research";
import { addToWatchlist, watchlistContains } from "@/lib/watchlist";
import { localDateKey } from "@/lib/calc";
import { toast } from "sonner";
import { cacheMarketFreshness, shouldRejectStaleClosingCache } from "@/lib/market-data";

type Caches = {
  quotes: TwQuoteCache;
  revenue: RevenueCache;
  valuations: ValuationCache;
  revenueHistory: RevenueHistoryCache;
  institutional: InstitutionalCache;
  quarterly: QuarterlyMarginCache;
};

const emptyValuations: ValuationCache = { generatedAt: "", sources: [], rows: [] };
const emptyRevenueHistory: RevenueHistoryCache = { generatedAt: "", periods: [], sources: [], rows: [] };
const emptyInstitutional: InstitutionalCache = { generatedAt: "", tradingDates: [], sources: [], rows: [] };
const emptyQuarterly: QuarterlyMarginCache = { generatedAt: "", periods: [], sources: [], rows: [], notApplicable: [] };

async function optionalCache<T>(label: string, loader: () => Promise<T>, fallback: T) {
  try {
    return { value: await loader(), warning: "" };
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "載入失敗";
    return { value: fallback, warning: `${label}：${detail}` };
  }
}

function statusLabel(status: GateStatus) {
  if (status === "pass") return "通過";
  if (status === "fail") return "未通過";
  if (status === "insufficient") return "資料不足";
  return "不適用";
}

function StatusBadge({ status }: { status: GateStatus }) {
  if (status === "pass") return <Badge tone="good">通過</Badge>;
  if (status === "insufficient") return <Badge tone="warn">資料不足</Badge>;
  return <Badge>{statusLabel(status)}</Badge>;
}

function ratio(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `${value.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}x`;
}

function yieldPercent(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `${value.toFixed(2)}%`;
}

function rawNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
}

function shares(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("zh-TW", { maximumFractionDigits: 0 });
}

function SourceLinks({ sources }: { sources: SourceRef[] }) {
  if (!sources.length) return <span>來源：—</span>;
  const unique = [...new Map(sources.map((source) => [`${source.name}:${source.url}`, source])).values()];
  return <span className="inline-flex flex-wrap gap-x-3 gap-y-1">{unique.map((source) => <a key={`${source.name}:${source.url}`} href={source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center gap-1 underline decoration-black/20 underline-offset-2 hover:decoration-current dark:decoration-white/20">{source.name}<ExternalLink size={10} /></a>)}</span>;
}

function SectionHeader({ title, detail }: { title: string; detail: string }) {
  return <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{title}</h4><span className="text-[11px] pp-readable-muted">{detail}</span></div>;
}

export function CompanySnapshotResearch({ state, requestedKey, onQuantResearch, onChange,workbench=false,onRecentSecurity,onClearSelection,density="standard" }: { state: AppState; requestedKey?: string; onQuantResearch?: (key: string) => void; onChange?: (state: AppState) => boolean; workbench?:boolean;density?:Density;onRecentSecurity?:(key:string,type:"stock"|"etf")=>void;onClearSelection?:()=>void }) {
  const [caches, setCaches] = useState<Caches | null>(null);
  const [query, setQuery] = useState("");
  const [browseOpen, setBrowseOpen] = useState(false);
  const presentation=stockResearchPresentation(density,workbench);
  const [savedTab,setSavedTab]=useState<StockResearchTab|null>(()=>{if(density!=="professional"||typeof window==="undefined")return null;try{return parseStockResearchDefault(window.localStorage.getItem(STOCK_RESEARCH_DEFAULT_KEY));}catch{return null;}});
  const [securityTab,setSecurityTab]=useState<StockResearchTab>(()=>preferredStockResearchTab(density,workbench,savedTab));
  function saveDefaultTab(next:StockResearchTab|null){
    try{
      if(next===null)window.localStorage.removeItem(STOCK_RESEARCH_DEFAULT_KEY);
      else window.localStorage.setItem(STOCK_RESEARCH_DEFAULT_KEY,next);
      setSavedTab(next);
      toast.success(next===null?"已恢復預設研究分頁":"已保存預設研究分頁");
    }catch{toast.error("無法保存本機研究偏好，原設定未變更");}
  }
  const showSecurity=(tab:string)=>securityTab==="all"||securityTab===tab;
  const [savedCardOrder,setSavedCardOrder]=useState<StockResearchCard[]>(()=>{try{return parseStockCardOrder(typeof window==="undefined"?null:window.localStorage.getItem(STOCK_CARD_ORDER_KEY));}catch{return parseStockCardOrder(null);}});
  const cardOrder=stockCardOrder(density,savedCardOrder);
  const [collapsedCards]=useState(()=>{try{return parseResearchCollapse(typeof window==="undefined"?null:window.localStorage.getItem(RESEARCH_COLLAPSE_KEY));}catch{return [];}});
  function saveCardOrder(next:StockResearchCard[],reset=false){
    try{
      if(reset)window.localStorage.removeItem(STOCK_CARD_ORDER_KEY);
      else window.localStorage.setItem(STOCK_CARD_ORDER_KEY,JSON.stringify(next));
      setSavedCardOrder(next);
      toast.success(reset?"已恢復研究卡片排序":"已保存研究卡片排序");
    }catch{toast.error("無法保存本機卡片排序，原設定未變更");}
  }
  const [heldOnly, setHeldOnly] = useState(false);
  const [selectedKey, setSelectedKey] = useState(requestedKey ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [refresh,setRefresh]=useState(0);
  const resume=useResumeRefreshKey();

  async function fetchCaches(previous?: Caches | null,force=false) {
    const [quotes, revenue] = await Promise.all([
      loadBundledTwQuotes(force),
      loadBundledRevenue(force)
    ]);

    const [valuationsResult, revenueHistoryResult, institutionalResult, quarterlyResult] = await Promise.all([
      optionalCache("官方估值", ()=>loadBundledValuations(force), previous?.valuations ?? emptyValuations),
      optionalCache("三個月營收歷史", ()=>loadBundledRevenueHistory(force), previous?.revenueHistory ?? emptyRevenueHistory),
      optionalCache("法人 10D", ()=>loadBundledInstitutional10d(force), previous?.institutional ?? emptyInstitutional),
      optionalCache("季度毛利率", ()=>loadBundledQuarterlyMargins(force), previous?.quarterly ?? emptyQuarterly)
    ]);

    return {
      caches: {
        quotes,
        revenue,
        valuations: valuationsResult.value,
        revenueHistory: revenueHistoryResult.value,
        institutional: institutionalResult.value,
        quarterly: quarterlyResult.value
      },
      warnings: [
        valuationsResult.warning,
        revenueHistoryResult.warning,
        institutionalResult.warning,
        quarterlyResult.warning
      ].filter(Boolean)
    };
  }

  useEffect(() => {
    let active = true;
    // Start asynchronous synchronization without a synchronous state cascade in the effect.
    void Promise.resolve().then(async () => {
      if (!active) return null;
      setLoading(true);
      setError("");
      return fetchCaches(null,refresh>0);
    })
      .then((next) => {
        if (!active || !next) return;
        setCaches(next.caches);
        setWarnings(next.warnings);
        setError("");
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "無法載入官方個股資料。");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh,resume]);

  function reload() {setLoading(true);setError("");setRefresh(v=>v+1);}

  const strategies = useMemo(() => caches ? evaluateOfficialStrategy(caches.revenueHistory, caches.institutional, caches.quarterly) : [], [caches]);
  const snapshots = useMemo(() => caches ? buildCompanySnapshots({ quotes: caches.quotes, revenue: caches.revenue, valuations: caches.valuations, strategies }) : [], [caches, strategies]);
  const heldKeys = useMemo(
    () => resolveHeldTwSecurityKeys(state.holdings, snapshots),
    [state.holdings, snapshots]
  );
  const visible = useMemo(() => companySnapshotsForView(snapshots, query, heldKeys, heldOnly, 80), [snapshots, query, heldKeys, heldOnly]);
  const selected = useMemo(() => {
    if (selectedKey) {
      return snapshots.find((row) => `${row.market}:${row.code}` === selectedKey) ?? null;
    }
    return snapshots.find((row) => isHeldCompanySnapshot(row, heldKeys)) ?? visible[0] ?? null;
  }, [snapshots, selectedKey, heldKeys, visible]);
  const watched = selected ? watchlistContains(state.watchlist ?? [], { venue: selected.market, symbol: selected.code }) : false;
  function addSelectedToWatchlist() {
    if (!selected?.quote || !onChange || watched) return;
    const next = addToWatchlist(state.watchlist ?? [], {
      code:selected.code,name:selected.name,venue:selected.market,industry:selected.industry,type:selected.type,
      close:selected.quote.close,date:selected.quote.date
    },localDateKey());
    if (onChange({...state,watchlist:next})) toast.success("已加入自選清單");
  }
  const requestedMissing = Boolean(selectedKey && !loading && !error && snapshots.length && !selected);
  const showBrowse = browseOpen || query.trim().length > 0 || !selected;

  const quoteSource = selected && caches ? caches.quotes.sources.find((source) => source.name.toUpperCase().includes(selected.market.toUpperCase())) ?? null : null;
  const revenueSource = selected?.revenue && caches ? caches.revenue.sources.find((source) => source.name.toUpperCase().includes(selected.market.toUpperCase())) ?? null : null;
  const valuationMeta = selected && caches ? valuationSource(caches.valuations, selected.market) : null;

  return <div className="space-y-3 pp-stock-research" data-testid="company-snapshot-research" data-stock-research-density={density} aria-busy={loading}>
    {!workbench?<div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">標的總覽</h3><span className="text-xs pp-readable-muted">{loading?"讀取官方資料":error&&!caches?"行情暫缺":`${snapshots.length} 檔可研究標的`}</span></div>:null}

    <div className="space-y-2">
      <div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 pp-readable-muted" size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜尋股票／ETF 代號、名稱或產業" className="field pl-11" /></div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {selected ? <button type="button" className="min-h-11 rounded-full border border-current/15 px-3 text-xs font-semibold" aria-expanded={showBrowse} onClick={()=>{if(showBrowse){setBrowseOpen(false);setQuery("");}else setBrowseOpen(true);}}>{showBrowse?"收起標的":"瀏覽標的"}</button> : null}
        {showBrowse ? <div className="inline-flex rounded-full border border-black/7 bg-white/65 p-1 dark:border-white/8 dark:bg-white/4" role="group" aria-label="標的篩選">
          <button type="button" onClick={() => setHeldOnly(false)} className={`min-h-11 rounded-full px-3 text-xs font-semibold transition ${!heldOnly ? "bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]" : "pp-readable-muted"}`}>全部</button>
          <button type="button" onClick={() => setHeldOnly(true)} className={`min-h-11 rounded-full px-3 text-xs font-semibold transition ${heldOnly ? "bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]" : "pp-readable-muted"}`}>持有</button>
        </div> : null}
        <GhostButton className="min-h-11 rounded-full px-3 text-xs" disabled={loading} onClick={() => void reload()} aria-label="重新同步研究資料"><RefreshCw size={15} className={loading ? "animate-spin" : ""} />{loading ? "同步中" : "重新同步"}</GhostButton>
      </div>
    </div>

    {error ? <div className="rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] p-4 text-sm text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">{error}</div> : null}
    {!error && warnings.length ? (
      <div className="rounded-2xl border border-[#b98b57]/20 bg-[#f8f1e8] p-4 text-sm text-[#6f4c26] dark:border-[#b98b57]/15 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
        <p className="font-semibold">部分官方研究資料暫時不可用</p>
        <p className="mt-1 text-xs leading-5 opacity-80">僅顯示已取得的官方資料；缺值不推估。</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5">
          {warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      </div>
    ) : null}

    <div className="pp-stock-split"><div className={"pp-stock-browser "+(showBrowse?"":"pp-stock-browser-compact-hidden")}>
    {!loading && !error ? <div id={showBrowse?"stock-research-browse":"tablet-stock-browse"} data-testid={showBrowse?"stock-research-browse":"tablet-stock-browse"} className="pp-stock-list flex max-w-full gap-2 overflow-x-auto pb-1">
      {visible.slice(0, 16).map((row) => {
        const rowKey = `${row.market}:${row.code}`;
        const active = selected ? `${selected.market}:${selected.code}` === rowKey : false;
        return <button key={rowKey} onClick={() => {setSelectedKey(rowKey);setSecurityTab(density==="professional"&&savedTab?savedTab:"overview");setBrowseOpen(false);setQuery("");onRecentSecurity?.(rowKey,row.type);}} className={`min-w-[150px] rounded-2xl border p-3 text-left transition ${active ? "border-[#315f49]/35 bg-[#e7f1e9] dark:border-[#8ec7a3]/30 dark:bg-[#173426]" : "border-black/6 bg-white/60 hover:bg-white dark:border-white/8 dark:bg-white/4 dark:hover:bg-white/7"}`}><div className="flex items-center justify-between gap-2"><strong className="text-sm">{row.code}</strong>{isHeldCompanySnapshot(row, heldKeys) ? <Badge tone="good">持有</Badge> : null}</div><p className="mt-1 truncate text-sm">{row.name}</p><p className="mt-1 truncate text-[11px] pp-readable-muted">{row.industry || row.market}</p></button>;
      })}
      {visible.length===0?<p role="status" className="py-2 text-sm pp-readable-muted">找不到符合的標的，請修改搜尋或篩選條件。</p>:null}
    </div> : null}

    </div><div className="pp-stock-detail space-y-3">
    {requestedMissing ? (
      <div className="rounded-2xl border border-[#b98b57]/20 bg-[#f8f1e8] p-6 text-center text-[#6f4c26] dark:border-[#b98b57]/15 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
        <Search className="mx-auto opacity-50" size={28} />
        <p className="mt-3 text-sm font-semibold">指定標的目前不在官方研究清單</p>
        <p className="mt-1 text-xs leading-5 opacity-80">{selectedKey} 暫無官方資料；未切換為其他標的。</p>
        <GhostButton className="mt-4 border-current/20 bg-transparent" onClick={() => {setSelectedKey("");onClearSelection?.();}}>改看其他標的</GhostButton>
      </div>
    ) : null}
    {!loading && !error && !selected && !requestedMissing ? <div className="rounded-2xl border border-black/6 p-8 text-center dark:border-white/8"><Search className="mx-auto text-black/25 dark:text-white/25" size={28} /><p className="mt-3 text-sm font-semibold">選一家公司開始研究</p><p className="mt-1 text-xs pp-readable-muted">有台股持倉時會自動優先顯示持有標的；否則請從上方搜尋或快速選擇。</p></div> : null}

    {selected ? <>
      <Card><CardContent className={workbench?"p-3 sm:p-4":"p-5"}><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-xl font-semibold">{selected.name}</h3><span className="text-sm pp-readable-muted">{selected.code}</span>{isHeldCompanySnapshot(selected, heldKeys) ? <Badge tone="good">持有</Badge> : null}</div><p className="mt-1 text-sm pp-readable-muted">{selected.industry || "官方產業分類未帶入"} · {selected.market}</p></div>{selected.type === "etf" ? <Badge>ETF</Badge> : selected.strategy ? <StatusBadge status={selected.strategy.overallStatus} /> : <Badge tone="warn">策略資料不足</Badge>}</div>{<div data-testid="stock-research-price-summary" className="mt-2 flex flex-wrap items-end justify-between gap-2 border-t border-current/10 pt-2"><div><p className="text-xs pp-readable-muted">官方收盤價 · {selected.quote?.date??"資料不足"}</p><strong className="text-3xl font-semibold tabular-nums">{selected.quote?marketPrice(selected.quote.close,"TWD"):"—"}</strong></div><span className="text-sm tabular-nums">{selected.quote?.changePct!=null?percent(selected.quote.changePct):"—"}</span></div>}</CardContent></Card>

      {onChange&&selected.quote&&<SecurityTradeActions key={selected.market+":"+selected.code} state={state} onChange={onChange} candidate={{code:selected.code,name:selected.name,venue:selected.market,close:selected.quote.close,date:selected.quote.date,industry:selected.industry||"未分類",type:selected.type}}/>}
      <ResearchCost holdings={state.holdings} symbol={selected.code} market="TW" venue={selected.market} identities={snapshots} close={selected.quote?.close}/>
       <div className="workbench-tabs" role="group" aria-label="個股研究分類">{STOCK_RESEARCH_TABS.filter(item=>item.key!=="all"||presentation.showAllTab).map(item=><button type="button" key={item.key} aria-pressed={securityTab===item.key} onClick={()=>setSecurityTab(item.key)}>{item.label}</button>)}</div>
      {density==="professional"&&<details className="min-w-0 rounded-lg border border-current/10 px-3" data-testid="stock-research-settings"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">研究設定</summary><p className="pb-2 text-xs pp-readable-muted">僅儲存於本機，不影響投資資料。</p>
       {density==="professional"&&<div className="min-w-0 border-t border-current/10 pt-2" data-testid="stock-research-default"><p className="pb-2 text-sm font-medium">預設分頁：{STOCK_RESEARCH_TABS.find(t=>t.key===(savedTab??presentation.initialTab))?.label}</p><div className="flex flex-wrap items-center gap-2 pb-3"><p className="w-full text-xs pp-readable-muted">切換分頁不會改寫預設。</p><button type="button" disabled={savedTab===securityTab} className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium disabled:opacity-50" onClick={()=>saveDefaultTab(securityTab)}>將目前分頁設為預設</button>{savedTab!==null&&<button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium" onClick={()=>saveDefaultTab(null)}>恢復預設分頁</button>}</div></div>}
       {density==="professional"&&<div className="min-w-0 border-t border-current/10 pt-2" data-testid="stock-card-order"><p className="pb-2 text-sm font-medium">自訂財務與籌碼卡片順序</p><div className="space-y-1 pb-3"><p className="text-xs pp-readable-muted">僅調整六張研究卡片；報價、持倉、決策與來源警告不變。</p>{cardOrder.map((id,index)=>{const label=STOCK_RESEARCH_CARDS.find(c=>c.key===id)!.label;return <div key={id} className="flex items-center gap-2 border-b border-current/10 py-1" data-stock-order-item={id}><span className="min-w-0 flex-1 text-sm">{label}</span><button type="button" disabled={index===0} aria-label={"上移 "+label} onClick={()=>saveCardOrder(moveStockCard(cardOrder,id,-1))} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-50"><ArrowUp size={16}/></button><button type="button" disabled={index===cardOrder.length-1} aria-label={"下移 "+label} onClick={()=>saveCardOrder(moveStockCard(cardOrder,id,1))} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-50"><ArrowDown size={16}/></button></div>;})}<button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium" onClick={()=>saveCardOrder(parseStockCardOrder(null),true)}>恢復研究卡片排序</button></div></div>}
      </details>}
      {showSecurity("overview")&&<div className="space-y-3">
      {!presentation.decisionFirst&&<div data-testid="stock-research-price-history"><SecurityPriceHistoryCard market={selected.market} symbol={selected.code} workbench={workbench}/></div>}
      <StockDecisionPanel onRefresh={reload} onWatch={onChange && selected.quote ? addSelectedToWatchlist : undefined} watched={watched} key={selected.market + ":" + selected.code} snapshot={selected} peers={snapshots} state={state} latestMarketDate={caches ? cacheMarketFreshness(caches.quotes)[selected.market] : null} offline={Boolean(!caches || caches.quotes.offlineFallback || !Number.isFinite(Date.parse(caches.quotes.generatedAt)) || shouldRejectStaleClosingCache(caches.quotes) || error || loading)} />
      {presentation.decisionFirst&&<div data-testid="stock-research-price-history"><SecurityPriceHistoryCard market={selected.market} symbol={selected.code} workbench={workbench}/></div>}

      {onQuantResearch ? (
        <button type="button" onClick={() => onQuantResearch(selected.market + ":" + selected.code)}
          className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-[#315f49]/20 bg-[#e7f1e9] px-4 text-left text-sm font-semibold text-[#245238] dark:border-[#8ec7a3]/25 dark:bg-[#173426] dark:text-[#a9d7b7]">
          <span>使用 PilotQuant 回測 {selected.code}，查看未來價格情境</span>
          <span aria-hidden>→</span>
        </button>
      ) : null}


      </div>}
      {securityTab==="events"?<MaterialEventsResearch state={state} security={{market:selected.market,code:selected.code,name:selected.name}}/>:null}
      <div className={workbench?"workbench-security-data grid gap-3 xl:grid-cols-2":"grid gap-4 xl:grid-cols-2"}>
        {(()=>{const cards={
          valuation: showSecurity("financial")&&<Card data-stock-research-card="valuation"><CardContent className="p-4 md:p-5"><SectionHeader title="市場與估值" detail="官方收盤 / 估值快照" /><div className="mt-3 grid grid-cols-3 gap-2"><div className="mini-metric"><span>PE</span><strong>{ratio(selected.valuation?.pe)}</strong></div><div className="mini-metric"><span>PB</span><strong>{ratio(selected.valuation?.pb)}</strong></div><div className="mini-metric"><span>殖利率</span><strong>{yieldPercent(selected.valuation?.dividendYield)}</strong></div></div><div className="mt-4 space-y-1 text-[11px] leading-5 pp-readable-muted"><p>收盤資料日：{selected.quote?.date ?? "—"} {quoteSource ? <a href={quoteSource.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex min-h-11 min-w-11 items-center gap-1 underline underline-offset-2">{quoteSource.name}<ExternalLink size={10} /></a> : null}</p><p>估值資料日：{selected.valuation?.date ?? "—"} {valuationMeta ? <a href={valuationMeta.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex min-h-11 min-w-11 items-center gap-1 underline underline-offset-2">{valuationMeta.name}<ExternalLink size={10} /></a> : null}</p></div></CardContent></Card>,
          revenue: showSecurity("financial")&&<Card data-stock-research-card="revenue"><CardContent className="p-4 md:p-5"><SectionHeader title="最新月營收" detail={selected.revenue?.period ?? "ETF 不適用"} />{selected.revenue ? <><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="mini-metric"><span>營收原始值</span><strong>{rawNumber(selected.revenue.revenue)}</strong></div><div className="mini-metric"><span>MoM</span><strong>{selected.revenue.momPct === null ? "—" : percent(selected.revenue.momPct, 1)}</strong></div><div className="mini-metric"><span>YoY</span><strong>{selected.revenue.yoyPct === null ? "—" : percent(selected.revenue.yoyPct, 1)}</strong></div><div className="mini-metric"><span>累計 YoY</span><strong>{selected.revenue.cumulativeYoyPct === null ? "—" : percent(selected.revenue.cumulativeYoyPct, 1)}</strong></div></div><p className="mt-4 text-[11px] leading-5 pp-readable-muted">金額沿用官方原始值，不自行猜測或換算單位。{revenueSource ? <a href={revenueSource.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex min-h-11 min-w-11 items-center gap-1 underline underline-offset-2">{revenueSource.name}<ExternalLink size={10} /></a> : null}</p></> : <p className="mt-4 text-sm leading-6 pp-readable-muted">ETF 沒有公司型月營收欄位；本頁不把成分股營收混成 ETF 自身營收。</p>}</CardContent></Card>,
          revenueHistory: showSecurity("financial")&&<Card data-stock-research-card="revenueHistory"><CardContent className="p-4 md:p-5"><SectionHeader title="最近 3 個月營收 YoY" detail={selected.strategy?.revenueGate.dataAsOf ?? "—"} />{selected.strategy ? <><div className="mt-4 grid grid-cols-3 gap-2">{selected.strategy.revenueGate.values.map((value) => <div key={value.period} className="mini-metric"><span>{value.period}</span><strong>{value.yoyPct === null ? "—" : percent(value.yoyPct, 1)}</strong></div>)}</div><div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs pp-readable-muted">{selected.strategy.revenueGate.reason}</p><StatusBadge status={selected.strategy.revenueGate.status} /></div><p className="mt-3 text-[11px] pp-readable-muted"><SourceLinks sources={selected.strategy.revenueGate.sources} /></p></> : <p className="mt-4 text-sm pp-readable-muted">{selected.type === "etf" ? "ETF 不適用於此公司型指標。" : "資料不足。"}</p>}</CardContent></Card>,
          margin: showSecurity("financial")&&<Card data-stock-research-card="margin"><CardContent className="p-4 md:p-5"><SectionHeader title="最近 3 季單季毛利率" detail={selected.strategy?.grossMarginGate.dataAsOf ?? "—"} />{selected.strategy ? <>{selected.strategy.grossMarginGate.values.length ? <div className="mt-4 grid grid-cols-3 gap-2">{selected.strategy.grossMarginGate.values.map((value) => <div key={value.period} className="mini-metric"><span>{value.period}</span><strong>{percent(value.grossMarginPct, 2)}</strong></div>)}</div> : <div className="mt-4 rounded-xl bg-black/[0.025] p-3 text-sm text-black/45 dark:bg-white/[0.03] dark:text-white/45">{selected.strategy.grossMarginGate.reason}</div>}<div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs pp-readable-muted">{selected.strategy.grossMarginGate.reason}</p><StatusBadge status={selected.strategy.grossMarginGate.status} /></div><p className="mt-3 text-[11px] pp-readable-muted"><SourceLinks sources={selected.strategy.grossMarginGate.sources} /></p></> : <p className="mt-4 text-sm pp-readable-muted">{selected.type === "etf" ? "ETF 不適用於此公司型指標。" : "資料不足。"}</p>}</CardContent></Card>,
          institutional: showSecurity("flow")&&<Card data-stock-research-card="institutional"><CardContent className="p-4 md:p-5"><SectionHeader title="法人最近 10 個交易日" detail={selected.strategy?.foreignGate.dataAsOf ?? "—"} />{selected.strategy ? <><div className="mt-4 grid grid-cols-2 gap-2"><div className="mini-metric"><span>外資淨買超（股）</span><strong>{shares(selected.strategy.foreignGate.net10d)}</strong></div><div className="mini-metric"><span>投信淨買超（股）</span><strong>{shares(selected.strategy.trustGate.net10d)}</strong></div></div><div className="mt-3 flex flex-wrap gap-2"><span className="text-xs">外資</span><StatusBadge status={selected.strategy.foreignGate.status} /><span className="ml-2 text-xs">投信</span><StatusBadge status={selected.strategy.trustGate.status} /></div><p className="mt-3 text-[11px] pp-readable-muted"><SourceLinks sources={[...selected.strategy.foreignGate.sources, ...selected.strategy.trustGate.sources]} /></p></> : <p className="mt-4 text-sm pp-readable-muted">{selected.type === "etf" ? "ETF 不適用於此公司型指標。" : "資料不足。"}</p>}</CardContent></Card>,
          scanner: showSecurity("flow")&&<Card data-stock-research-card="scanner"><CardContent className="p-4 md:p-5"><SectionHeader title="四關 Scanner" detail="描述條件，不是買賣建議" />{selected.strategy ? <><div className="mt-4 grid grid-cols-2 gap-2"><div className="rounded-xl border border-black/6 p-3 dark:border-white/8"><p className="text-xs pp-readable-muted">3 月營收</p><div className="mt-2"><StatusBadge status={selected.strategy.revenueGate.status} /></div></div><div className="rounded-xl border border-black/6 p-3 dark:border-white/8"><p className="text-xs pp-readable-muted">3 季毛利率</p><div className="mt-2"><StatusBadge status={selected.strategy.grossMarginGate.status} /></div></div><div className="rounded-xl border border-black/6 p-3 dark:border-white/8"><p className="text-xs pp-readable-muted">外資 10D</p><div className="mt-2"><StatusBadge status={selected.strategy.foreignGate.status} /></div></div><div className="rounded-xl border border-black/6 p-3 dark:border-white/8"><p className="text-xs pp-readable-muted">投信 10D</p><div className="mt-2"><StatusBadge status={selected.strategy.trustGate.status} /></div></div></div><div className="mt-4 flex items-center justify-between rounded-xl bg-black/[0.025] p-3 dark:bg-white/[0.03]"><div><p className="text-xs pp-readable-muted">整體狀態</p><p className="mt-1 text-sm font-semibold">{selected.strategy.passedGateCount} / 4 關通過</p></div><StatusBadge status={selected.strategy.overallStatus} /></div></> : <p className="mt-4 text-sm pp-readable-muted">{selected.type === "etf" ? "ETF 不套用公司型四關 Scanner。" : "策略資料不足。"}</p>}</CardContent></Card>,
        };return cardOrder.map(id=><Fragment key={id}>{cards[id]&&(collapseResearchCard(density,securityTab==="all",collapsedCards,id)?<OptionalResearchCard label={STOCK_RESEARCH_CARDS.find(card=>card.key===id)!.label}>{cards[id]}</OptionalResearchCard>:cards[id])}</Fragment>);})()}
      </div>
    </> : null}
  </div></div>
  </div>;
}
