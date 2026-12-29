"use client";
import {OptionalResearchCard} from "./optional-research-card";
import {RESEARCH_COLLAPSE_KEY,parseResearchCollapse,collapseResearchCard} from "@/lib/research-card-collapse";
import {researchEtfs as loadBundledEtfCompositions, researchQuotes as loadBundledTwQuotes} from "@/lib/research-data";

import { Fragment, useEffect, useMemo, useState } from "react";
import {ETF_CARD_ORDER_KEY,ETF_RESEARCH_CARDS,parseEtfCardOrder,etfCardOrder,moveEtfCard,type EtfResearchCard} from "@/lib/etf-card-order";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowDownRight, ArrowUpRight, RefreshCw } from "lucide-react";
import type { AppState, EtfComposition } from "@/lib/types";
import { normalizeEtfCompositionNames, type EtfCompositionCache } from "@/lib/etf-composition-data";
import { chooseCurrentEtfCompositions } from "@/lib/etf-composition-catalog";
import { analyzeEtf } from "@/lib/etf-research";
import { cacheMarketFreshness, type TwQuoteCache } from "@/lib/market-data";
import { Badge, Card, CardContent, GhostButton, InfoDisclosure } from "./ui";
import { EtfDeepAnalysis } from "./etf-deep-analysis";
import {EtfGlobalDisclosure,loadEtfDisclosures,type EtfDisclosureCache} from "./etf-global-disclosure";
import {taipeiDate} from "@/lib/stock-decision";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
import {additionalEtfSources} from "@/lib/etf-source-links";
import {overseasEtfSources} from "@/lib/overseas-etf-nport";
import {officialEtfDisclosureLink} from "@/lib/official-etf-links";
import {issuerObservationFor} from "@/lib/issuer-etf-observations";
import type {Density} from "@/lib/app-density";
import {etfResearchPresentation,ETF_RESEARCH_DEFAULT_KEY,ETF_RESEARCH_SECTIONS,parseEtfResearchDefault,preferredEtfResearchSection,availableEtfResearchSection,type EtfResearchSection} from "@/lib/etf-research-presentation";
import {toast} from "sonner";
import {OverseasEtfResearch} from "./overseas-etf-research";
import { EtfCompositionTracker } from "./etf-composition-tracker";
import {etfDirectory,resolveRequestedEtf} from "@/lib/research-priority";
import {ResearchCost,EtfDirectorySelect} from "./research-cost";
import {SecurityPriceHistoryCard} from "./security-price-history-card";



function compositionKey(composition: EtfComposition) {
  return `${composition.etfMarket}:${composition.etfSymbol.trim().toUpperCase()}`;
}

function fmtPct(value: number, digits = 2) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

function fmtPoint(value: number, digits = 3) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}pt`;
}

import {SecurityTradeActions} from "./security-trade-actions";

export function EtfResearch({
  state,onChange,
  onOpenStock,
  requestedKey,onRecentSecurity,onClearSelection,density="standard"
}: {
  state: AppState;
  onChange?:(state:AppState)=>boolean;
  onOpenStock?: (researchKey: string) => void;
  requestedKey?:string;density?:Density;
  onRecentSecurity?:(key:string,type:"stock"|"etf")=>void;onClearSelection?:()=>void;
}) {
  const [quotes, setQuotes] = useState<TwQuoteCache | null>(null);
  const [loading, setLoading] = useState(true);
  const [quoteError, setQuoteError] = useState("");
  const [compositionHistory, setCompositionHistory] = useState<EtfComposition[]>([]);
  const [officialCache, setOfficialCache] = useState<EtfCompositionCache | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [disclosures,setDisclosures]=useState<EtfDisclosureCache|null>(null),[disclosureError,setDisclosureError]=useState("");
  const resume=useResumeRefreshKey(120_000);
  const validDisclosures=useMemo(()=>disclosures?.history.filter(s=>s.asOf<=taipeiDate())??[],[disclosures,resume]);
  const quoteDates = useMemo(() => quotes ? cacheMarketFreshness(quotes) : null, [quotes]);
  const heldEtfKeys = useMemo(
    () => new Set(
      state.holdings
        .filter((holding) => holding.type === "etf")
        .map((holding) => `${holding.market}:${holding.symbol.trim().toUpperCase()}`)
    ),
    [state.holdings]
  );
  const compositions = useMemo(() => {
    // Research is read-only: permit browsing issuer-supported ETFs even when
    // the user has not bought them or synchronized local holdings.
    const current = chooseCurrentEtfCompositions([
      ...state.etfCompositions,
      ...(officialCache?.compositions.filter((item) => item.sourceType !== "user_import") ?? [])
    ]);
    return current.map(normalizeEtfCompositionNames).sort((a, b) => {
      const aHeld = heldEtfKeys.has(compositionKey(a)) ? 1 : 0;
      const bHeld = heldEtfKeys.has(compositionKey(b)) ? 1 : 0;
      return bHeld - aHeld || a.etfSymbol.localeCompare(b.etfSymbol);
    });
  }, [heldEtfKeys, state.etfCompositions, officialCache]);
  const [manualSelectedKey, setManualSelectedKey] = useState<string | null>(null);
  const [constituentQuery,setConstituentQuery]=useState("");
  const presentation=etfResearchPresentation(density);
  const [savedCardOrder,setSavedCardOrder]=useState<EtfResearchCard[]>(()=>{try{return parseEtfCardOrder(typeof window==="undefined"?null:window.localStorage.getItem(ETF_CARD_ORDER_KEY));}catch{return parseEtfCardOrder(null);}});
  const cardOrder=etfCardOrder(density,savedCardOrder);
  const [collapsedCards]=useState(()=>{try{return parseResearchCollapse(typeof window==="undefined"?null:window.localStorage.getItem(RESEARCH_COLLAPSE_KEY));}catch{return [];}});
  function saveCardOrder(next:EtfResearchCard[],reset=false){
    try{
      if(reset)window.localStorage.removeItem(ETF_CARD_ORDER_KEY);
      else window.localStorage.setItem(ETF_CARD_ORDER_KEY,JSON.stringify(next));
      setSavedCardOrder(next);
      toast.success(reset?"已恢復 ETF 卡片排序":"已保存 ETF 卡片排序");
    }catch{toast.error("無法保存本機卡片排序，原設定未變更");}
  }
  const [constituentLimit,setConstituentLimit]=useState(presentation.initialRows);
  const [savedSection,setSavedSection]=useState<EtfResearchSection|null>(()=>{if(density!=="professional"||typeof window==="undefined")return null;try{return parseEtfResearchDefault(window.localStorage.getItem(ETF_RESEARCH_DEFAULT_KEY));}catch{return null;}});
  const [requestedFocus,setRequestedFocus]=useState(()=>preferredEtfResearchSection(density,savedSection));
  const [scrollPrice,setScrollPrice]=useState(false);
  function setFocus(section:string){setRequestedFocus(section);setScrollPrice(section==="etf-history-price");}
  function saveDefaultSection(next:EtfResearchSection|null){
    try{
      if(next===null)window.localStorage.removeItem(ETF_RESEARCH_DEFAULT_KEY);
      else window.localStorage.setItem(ETF_RESEARCH_DEFAULT_KEY,next);
      setSavedSection(next);
      toast.success(next===null?"已恢復預設 ETF 研究區段":"已保存預設 ETF 研究區段");
    }catch{toast.error("無法保存本機研究偏好，原設定未變更");}
  }
  // The requested ETF might only appear after the issuer bundle loads.
  // Resolve the requested symbol after loading, unless the user chose a tab.
  const directory=useMemo(()=>etfDirectory(state.holdings,state.watchlist??[],compositions,quotes,validDisclosures,overseasEtfSources),[state.holdings,state.watchlist,compositions,quotes,validDisclosures]);
  const selectedKey=manualSelectedKey??(resolveRequestedEtf(directory,requestedKey)??directory.find(x=>!x.ambiguous&&x.held)?.key??directory.find(x=>!x.ambiguous&&x.watched)?.key??directory.find(x=>!x.ambiguous&&(x.hasComposition||x.disclosureKind))?.key??directory.find(x=>!x.ambiguous)?.key??"");
  const selectedEntry=directory.find(x=>x.key===selectedKey)??null;
  function selectEtf(key:string){setRequestedFocus(preferredEtfResearchSection(density,savedSection));setScrollPrice(false);setConstituentQuery("");setConstituentLimit(presentation.initialRows);setManualSelectedKey(key);const entry=directory.find(x=>x.key===key);if(entry?.venue)onRecentSecurity?.(entry.venue+":"+entry.symbol,"etf");else onClearSelection?.();}
  const selectedQuote=selectedEntry?.venue?quotes?.quotes.filter(q=>q.market===selectedEntry.venue&&q.code===selectedEntry.symbol):undefined;
  const quote=selectedQuote?.length===1?selectedQuote[0]:null;

  async function reload() {
    setLoading(true);
    setQuoteError("");
    setHistoryError("");
    const [quoteResult, compositionResult,disclosureResult] = await Promise.allSettled([
      loadBundledTwQuotes(true),
      loadBundledEtfCompositions(true),loadEtfDisclosures(true)
    ]);
    if(disclosureResult.status==="fulfilled"){setDisclosures(disclosureResult.value);setDisclosureError("");}else setDisclosureError(String(disclosureResult.reason));

    if (quoteResult.status === "fulfilled") {
      setQuotes(quoteResult.value);
    } else {
      setQuotes(null);
      setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
    }

    if (compositionResult.status === "fulfilled") {
      setOfficialCache(compositionResult.value);
      setCompositionHistory(compositionResult.value.history);
    } else {
      setHistoryError(compositionResult.reason instanceof Error ? compositionResult.reason.message : "無法載入 ETF 成份歷史快照。");
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      loadBundledTwQuotes(),
      loadBundledEtfCompositions(),loadEtfDisclosures()
    ]).then(([quoteResult, compositionResult,disclosureResult]) => {
      if (!active) return;
      if(disclosureResult.status==="fulfilled"){setDisclosures(disclosureResult.value);setDisclosureError("");}else setDisclosureError(String(disclosureResult.reason));
      if (quoteResult.status === "fulfilled") {
        setQuotes(quoteResult.value);
        setQuoteError("");
      } else {
        setQuoteError(quoteResult.reason instanceof Error ? quoteResult.reason.message : "無法載入官方台股收盤資料。");
      }

      if (compositionResult.status === "fulfilled") {
        setOfficialCache(compositionResult.value);
        setCompositionHistory(compositionResult.value.history);
        setHistoryError("");
      } else {
        setHistoryError(compositionResult.reason instanceof Error ? compositionResult.reason.message : "無法載入 ETF 成份歷史快照。");
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [resume]);

  const selected=selectedEntry&&!selectedEntry.ambiguous?compositions.find(composition=>compositionKey(composition)===selectedKey)??null:null;
  const focus=availableEtfResearchSection(requestedFocus,Boolean(selected),Boolean(quotes));
  const show=(id:string)=>focus==="all"||focus===id;
  useEffect(()=>{if(!scrollPrice||focus!=="etf-history-price")return;const frame=requestAnimationFrame(()=>{const target=document.getElementById("etf-history-price");target?.focus({preventScroll:true});target?.scrollIntoView({block:"start",behavior:"instant"});});return()=>cancelAnimationFrame(frame);},[focus,scrollPrice]);
  // Concentration, sector weights and overlaps require composition data,
  // not a live quote cache; only daily contribution depends on quotes.
  const result = selected
    ? analyzeEtf(selected, state.holdings, quotes, state.usdTwd)
    : null;
  const positive = result?.rows.filter((row) => row.contributionPctPoints > 0).slice(0, 8) ?? [];
  const negative = result?.rows.filter((row) => row.contributionPctPoints < 0).slice(0, 8) ?? [];
  const quoteByCode=useMemo(()=>{const map=new Map<string,TwQuoteCache["quotes"]>();for(const q of quotes?.quotes??[]){const list=map.get(q.code)??[];list.push(q);map.set(q.code,list);}return map;},[quotes]);
  const sortedConstituents = selected
    ? [...selected.constituents].sort((a, b) => b.weightPct - a.weightPct)
    : [];

  return (
    <div className="pp-etf-research w-full min-w-0 max-w-full space-y-3" data-etf-research-density={density}>
      <div className="rounded-[24px] border border-black/6 bg-[#1f332a] p-3.5 md:p-5 text-white shadow-sm dark:border-white/8 dark:bg-[#dce9e2] dark:text-[#122018]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold">ETF 成分與績效</h3>
            <InfoDisclosure summary="資料來源與同步方式" className="mt-3 border-white/15 bg-white/[.06] dark:border-black/10 dark:bg-black/[.04]">
              成份權重使用目前保存的可追溯資料；支援的持有台灣 ETF 會在「同步最新資料」時同步官方發行人成份。當日歸因只使用同一最新交易日、可唯一匹配的官方台股收盤漲跌，缺資料不補猜。
            </InfoDisclosure>
          </div>
          <GhostButton disabled={loading} onClick={() => void reload()} className="border-white/20 bg-white/10 text-white dark:border-black/10 dark:bg-black/5 dark:text-[#122018]">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            {loading ? "同步中" : "重新整理"}
          </GhostButton>
        </div>
      </div>

      <div className="pp-etf-workspace" data-testid="etf-responsive-workspace">
      <div className="pp-etf-browser min-w-0 space-y-3" data-testid="etf-browser-pane">
      <EtfDirectorySelect entries={directory} value={selectedKey} onChange={selectEtf}/>
      {density!=="standard"&&<p className="text-xs pp-readable-muted">{presentation.description}</p>}

      {quoteError || historyError ? (
        <div className="flex gap-2 rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] p-4 text-sm text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <span>{[quoteError, historyError].filter(Boolean).join("；")}</span>
        </div>
      ) : null}

      <div role="status" aria-label="ETF 官方資料狀態" className="rounded-xl border border-black/6 bg-white/50 px-3 py-2 text-xs leading-5 text-black/55 dark:border-white/8 dark:bg-white/4 dark:text-white/55">
        {officialCache
          ? `官方成份目錄 ${officialCache.compositions.length} 檔 · 快取產生 ${officialCache.generatedAt.slice(0, 10)}${officialCache.offlineFallback ? " · 離線舊快取（非最新更新）" : ""}。`
          : loading ? "正在讀取官方 ETF 成份目錄…" : "官方 ETF 目錄未載入，僅能查看本機已有的資料。"}
        {officialCache?.sources.some((source) => source.status !== "ok")
          ? ` · ${officialCache.sources.filter((source) => source.status !== "ok").length} 檔來源本次異常，部分官方資料可能是保留的舊快取。`
          : ""}
        {" "}瀏覽不會修改持股或覆寫本機成份。
        <p className="mt-1 border-t border-black/5 pt-1 dark:border-white/8">
          {quoteDates
            ? `官方收盤交易日：上市 ${quoteDates.TWSE ?? "無有效資料"} · 上櫃 ${quoteDates.TPEx ?? "無有效資料"}。${quotes?.offlineFallback ? " 目前讀取的是離線快取，可能不是最新資料。" : ""} 非盤中即時行情。`
            : loading ? "正在確認官方台股收盤資料日…" : "台股官方收盤行情未載入；最近交易日歸因暫時不可用。"}
        </p>
      </div>


      <p className="text-xs pp-readable-muted" data-testid="etf-coverage-count">目錄 {directory.length} 檔 · 有成分分析 {directory.filter(x=>x.hasComposition).length} 檔（{directory.length?(directory.filter(x=>x.hasComposition).length/directory.length*100).toFixed(1):"0"}%，不代表完整基金資產） · 另有股票／PCF 揭露 {directory.filter(x=>!x.hasComposition&&x.disclosureKind).length} 檔。另有部分持股／定審參考 {directory.filter(x=>!x.ambiguous&&!x.hasComposition&&!x.disclosureKind&&issuerObservationFor(x.key,taipeiDate())).length} 檔；其餘為僅行情或待接來源。</p>
      {disclosureError&&<p role="status" className="text-xs">官方股票揭露讀取失敗：{disclosureError}。{disclosures?"保留上次讀取資料。":"請重新整理。"} </p>}
      </div>
      <div className="pp-etf-detail min-w-0 space-y-3" data-testid="etf-detail-pane">
      {selectedEntry?.ambiguous&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">同代號存在市場身分衝突，暫不顯示成本、報價或成分分析。請核對持股及自選市場。</p>}{selectedEntry&&!selectedEntry.ambiguous&&<><ResearchCost holdings={state.holdings} symbol={selectedEntry.symbol} market={selectedEntry.market} venue={selectedEntry.venue??undefined} identities={(quotes?.quotes??[]).map(q=>({market:q.market,code:q.code}))} close={quote?.close}/><p className="text-xs">{selectedEntry.symbol} {selectedEntry.name} · 官方收盤 {quote?.close??"—"} · {quote?.date??"資料不足"}</p></>}
      {onChange&&selectedEntry?.venue&&quote&&!selectedEntry.ambiguous&&<SecurityTradeActions key={selectedKey} state={state} onChange={onChange} candidate={{code:selectedEntry.symbol,name:selectedEntry.name,venue:selectedEntry.venue,close:quote.close,date:quote.date,industry:"ETF",type:"etf"}}/>}
      {!selected && !selectedEntry?.disclosureKind && !overseasEtfSources.some(s=>s.key===selectedEntry?.key) ? (
        <Card className="min-w-0 max-w-full">
          <CardContent className="py-10 text-center">
            <p className="text-sm font-semibold">{selectedEntry?selectedEntry.symbol+(issuerObservationFor(selectedEntry.key,taipeiDate())?" 尚無完整成份資料，下方有日期明確的部分研究資料":" 尚無官方成份資料"):"目前沒有 ETF 成份資料"}</p>
            <p className="mt-2 text-xs leading-5 text-black/45 dark:text-white/45">
              {requestedKey&&!selectedEntry?"指定標的尚未辨識，請從選單選擇；不會自動顯示其他ETF。":"成分權重尚無可靠來源，仍可查看已取得的台股價格歷史。可至「ETF 穿透」匯入 CSV。"}
            </p>
            {selectedEntry&&officialEtfDisclosureLink(selectedEntry.key)&&<a className="inline-flex min-h-11 items-center px-2 text-xs underline" href={officialEtfDisclosureLink(selectedEntry.key)!} target="_blank" rel="noreferrer">前往發行人官方資料（尚未同步）</a>}
          </CardContent>
        </Card>
      ) : null}

      {selected&&result&&<Card className="min-w-0 max-w-full" data-testid="etf-summary"><CardContent className="p-3 md:p-5">
        <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
          <div className="min-w-0"><p className="text-xs pp-readable-muted">成份權重覆蓋</p><strong className="block text-lg tabular-nums">{result.compositionCoveragePct.toFixed(1)}%</strong><p className="text-xs pp-readable-muted">{result.constituentCount} 檔成份</p></div>
          <div className="min-w-0"><p className="text-xs pp-readable-muted">Top 10 集中度</p><strong className="block text-lg tabular-nums">{result.top10WeightPct.toFixed(1)}%</strong><p className="text-xs pp-readable-muted">Top 1 {result.top1WeightPct.toFixed(1)}%</p></div>
          <div className="min-w-0"><p className="text-xs pp-readable-muted">最大產業</p><strong className="block break-words text-sm">{result.topSector?.sector??"—"}</strong><p className="text-xs pp-readable-muted">{result.topSector?result.topSector.weightPct.toFixed(1)+"% 權重":"無產業資料"}</p></div>
          <div className="min-w-0"><p className="text-xs pp-readable-muted">直接持股重疊</p><strong className="block text-lg tabular-nums">{result.directPortfolioOverlapWeightPct.toFixed(1)}%</strong><p className="break-words text-xs pp-readable-muted">{result.directPortfolioOverlapSymbols.length?result.directPortfolioOverlapSymbols.join("、"):"沒有直接持股重疊"}</p></div>
        </div>
        {quotes&&<button type="button" className="mt-2 flex min-h-11 w-full items-center justify-between rounded-xl border border-current/15 px-3 text-sm font-semibold" onClick={()=>setFocus("etf-history-price")}>查看歷史價格走勢 <ArrowDownRight size={16}/></button>}
      </CardContent></Card>}
      {selected&&<div role="group" aria-label="ETF 研究區段" className="flex gap-1 overflow-x-auto rounded-xl border border-current/10 p-1">{ETF_RESEARCH_SECTIONS.filter(item=>quotes||!["etf-history-price","etf-analysis-panel"].includes(item.key)).map(({key,label})=><button type="button" key={key} aria-pressed={focus===key} className={"min-h-11 shrink-0 rounded-lg px-3 text-xs font-medium "+(focus===key?"bg-black/8 dark:bg-white/10":"pp-readable-muted")} onClick={()=>setFocus(key)}>{label}</button>)}</div>}
      {density==="professional"&&(selected||savedSection!==null)&&<details className="min-w-0 rounded-lg border border-current/10 px-3" data-testid="etf-research-settings"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">研究設定</summary><p className="pb-2 text-xs pp-readable-muted">僅儲存於本機，不影響投資資料。</p>
      {density==="professional"&&(selected||savedSection!==null)&&<div className="min-w-0 border-t border-current/10 pt-2" data-testid="etf-research-default"><p className="pb-2 text-sm font-medium">預設區段：{ETF_RESEARCH_SECTIONS.find(t=>t.key===(savedSection??presentation.initialFocus))?.label}</p><div className="flex flex-wrap items-center gap-2 pb-3"><p className="w-full text-xs pp-readable-muted">切換區段不會改寫預設。</p>{focus!==requestedFocus&&<p role="status" className="w-full text-xs pp-readable-muted">此基金暫缺所選區段資料，先顯示總覽；保留原偏好。</p>}{selected&&<button type="button" disabled={savedSection===focus||focus!==requestedFocus} className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium disabled:opacity-50" onClick={()=>saveDefaultSection(parseEtfResearchDefault(focus))}>將目前區段設為預設</button>}{savedSection!==null&&<button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium" onClick={()=>saveDefaultSection(null)}>恢復預設區段</button>}</div></div>}
      {density==="professional"&&selected&&<div className="min-w-0 border-t border-current/10 pt-2" data-testid="etf-card-order"><p className="pb-2 text-sm font-medium">自訂 ETF 進階卡片順序</p><div className="space-y-1 pb-3"><p className="text-xs pp-readable-muted">僅調整四組進階研究；成分股、來源與缺漏警告位置不變。</p>{cardOrder.map((id,index)=>{const label=ETF_RESEARCH_CARDS.find(c=>c.key===id)!.label;return <div key={id} className="flex items-center gap-2 border-b border-current/10 py-1"><span className="min-w-0 flex-1 text-sm">{label}</span><button type="button" disabled={index===0} aria-label={"上移 "+label} onClick={()=>saveCardOrder(moveEtfCard(cardOrder,id,-1))} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-50"><ArrowUp size={16}/></button><button type="button" disabled={index===cardOrder.length-1} aria-label={"下移 "+label} onClick={()=>saveCardOrder(moveEtfCard(cardOrder,id,1))} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-50"><ArrowDown size={16}/></button></div>;})}<button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-xs font-medium" onClick={()=>saveCardOrder(parseEtfCardOrder(null),true)}>恢復 ETF 卡片排序</button></div></div>}
      </details>}
      {selected&&show("etf-constituent-list")&&<Card id="etf-constituent-list" className="pp-section-anchor min-w-0 max-w-full" data-testid="etf-constituents-primary"><CardContent className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">成份股與 ETF 的關聯（{sortedConstituents.length} 檔）</h3><span className="text-xs pp-readable-muted">{selected.asOf} · {selected.sourceName}</span></div>
        <input className="field mt-2" aria-label="搜尋 ETF 成份股" placeholder="搜尋成份股名稱、代號或產業" value={constituentQuery} onChange={ev=>{setConstituentQuery(ev.target.value);setConstituentLimit(30);}}/>
        {(()=>{
          const needle=constituentQuery.trim().toLowerCase(),filtered=sortedConstituents.filter(item=>!needle||`${item.symbol} ${item.name} ${item.sector}`.toLowerCase().includes(needle));
          const renderRow=(item:EtfComposition["constituents"][number],index:number)=>{
            const matches=item.market==="TW"?quoteByCode.get(item.symbol)??[]:[];
            const venue=matches.length===1?matches[0]?.market:null;
            return <div key={`${item.market}:${item.symbol}:${index}`} data-testid="etf-constituent-row" className="grid min-h-11 grid-cols-[24px_minmax(0,1fr)_80px] items-center gap-2 py-1 text-sm">
              <span className="text-xs pp-readable-muted">{index+1}</span><span className="min-w-0">{venue&&onOpenStock?<button type="button" className="block min-h-11 w-full text-left" onClick={()=>onOpenStock(venue+":"+item.symbol)}><strong className="block break-words underline underline-offset-2">{item.symbol} · {item.name}</strong><span className="block text-xs pp-readable-muted">{item.sector||"未分類"} · {item.market}</span></button>:<><strong className="block break-words">{item.symbol} · {item.name}</strong><span className="block text-xs pp-readable-muted">{item.sector||"未分類"} · {item.market}</span></>}</span><strong className="text-right tabular-nums">{item.weightPct.toFixed(2)}%</strong>
            </div>;
          };
          return <><div className="mt-2 flex justify-between border-b border-current/10 py-1 text-xs pp-readable-muted"><span>標的 · {filtered.length} 檔</span><span>權重由高至低</span></div><div className="divide-y divide-current/10">{filtered.slice(0,constituentLimit).map(renderRow)}</div>{!filtered.length&&<p role="status" className="py-2 text-xs pp-readable-muted">沒有符合的成份股。</p>}{filtered.length>constituentLimit&&<button type="button" className="mt-2 min-h-11 w-full rounded-lg border border-current/15 text-sm" onClick={()=>setConstituentLimit(v=>v+50)}>顯示更多成份股（{Math.min(constituentLimit,filtered.length)} / {filtered.length}）</button>}{constituentLimit>presentation.initialRows&&filtered.length>presentation.initialRows&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>setConstituentLimit(presentation.initialRows)}>收合至前 {presentation.initialRows} 檔</button>}</>;
        })()}
      </CardContent></Card>}
      {show("etf-constituent-list")&&selectedEntry?.market==="TW"&&!selectedEntry.ambiguous&&(selectedEntry.disclosureKind||disclosures?.sources.some(s=>s.symbol===selectedEntry.symbol))&&<EtfGlobalDisclosure key={selectedEntry.symbol} symbol={selectedEntry.symbol} data={disclosures} error={disclosureError} quotes={quotes?.quotes}/>}
      {show("etf-constituent-list")&&selectedEntry&&!selectedEntry.ambiguous&&overseasEtfSources.some(s=>s.key===selectedEntry.key)&&<OverseasEtfResearch key={selectedEntry.key} fundKey={selectedEntry.key}/>}
      {!selected&&selectedEntry?.market==="TW"&&!selectedEntry.ambiguous&&!overseasEtfSources.some(s=>s.key===selectedEntry.key)&&additionalEtfSources[selectedEntry.symbol]&&<p className="text-xs">可查詢原始官方資料：<a className="inline-flex min-h-11 min-w-11 items-center underline" href={additionalEtfSources[selectedEntry.symbol]!.url} target="_blank" rel="noreferrer">{additionalEtfSources[selectedEntry.symbol]!.name}</a> 可查詢原始揭露。海外持股不會被錯認為台股。</p>}
      {!selected&&selectedEntry?.venue&&<SecurityPriceHistoryCard market={selectedEntry.venue} symbol={selectedEntry.symbol}/>}
      {selected && result ? (
        <>
          {(()=>{const cards={
            change: show("etf-change-panel") ? (
        <div data-etf-research-card="change" id="etf-change-panel" className="pp-section-anchor"><EtfCompositionTracker key={compositionKey(selected)}
          selected={selected}
          snapshots={[...compositions, ...compositionHistory]}
          loading={loading}
          error={historyError}
        /></div>
      ) : null,
            contribution: show("etf-contribution-panel")&&<div data-etf-research-card="contribution" id="etf-contribution-panel" className="pp-section-anchor">{quotes ? (
          <Card className="min-w-0 max-w-full">
            <CardContent>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="mt-1 text-lg font-semibold">{selected.etfSymbol} 當日成分貢獻</h3>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-semibold tabular-nums">{result.attributionDate ? fmtPct(result.estimatedEtfReturnPct) : "—"}</p>
                  <p className="mt-1 text-[11px] text-black/38 dark:text-white/38">
                    {result.attributionDate
                      ? `${result.attributionDate} · 已涵蓋權重 ${result.attributionCoveredWeightPct.toFixed(1)}%`
                      : "尚無可比較官方行情"}
                  </p>
                </div>
              </div>

              {result.attributionUnresolvedWeightPct > 0 ? (
                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-[#8b6538] dark:text-[#d4ad7c]">
                  <AlertTriangle className="mt-0.5 shrink-0" size={13} />
                  {result.attributionUnresolvedWeightPct.toFixed(1)}% 權重因缺行情或日期／代號無法匹配，未納入歸因。
                </p>
              ) : null}

              <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="min-w-0 max-w-full rounded-2xl border border-black/6 p-3 md:p-4 dark:border-white/8">
                  <div className="mb-3 flex items-center gap-2"><ArrowUpRight size={16} /><h4 className="text-sm font-semibold">主要拉抬</h4></div>
                  <div className="space-y-2">
                    {positive.map((row) => (
                      <button
                        key={row.symbol}
                        onClick={() => onOpenStock?.(`${row.venue}:${row.symbol}`)}
                        className="flex min-h-11 w-full min-w-0 max-w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left transition hover:bg-black/[.025] dark:hover:bg-white/[.035]"
                      >
                        <span className="min-w-0">
                          <strong className="block break-words text-sm [overflow-wrap:anywhere]">{row.symbol} · {row.name}</strong>
                          <span className="text-[11px] text-black/38 dark:text-white/38">權重 {row.weightPct.toFixed(2)}% · 當日 {fmtPct(row.changePct)}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <strong className="block text-sm tabular-nums">{fmtPoint(row.contributionPctPoints)}</strong>
                          {result.heldEtfValueTwd > 0 ? <span className="text-[10px] text-black/35 dark:text-white/35">約 NT$ {Math.round(row.estimatedHoldingImpactTwd).toLocaleString()}</span> : null}
                        </span>
                      </button>
                    ))}
                    {!positive.length ? <p className="text-xs text-black/38 dark:text-white/38">目前沒有可辨識的正向成份貢獻。</p> : null}
                  </div>
                </div>

                <div className="min-w-0 max-w-full rounded-2xl border border-black/6 p-3 md:p-4 dark:border-white/8">
                  <div className="mb-3 flex items-center gap-2"><ArrowDownRight size={16} /><h4 className="text-sm font-semibold">主要拖累</h4></div>
                  <div className="space-y-2">
                    {negative.map((row) => (
                      <button
                        key={row.symbol}
                        onClick={() => onOpenStock?.(`${row.venue}:${row.symbol}`)}
                        className="flex min-h-11 w-full min-w-0 max-w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left transition hover:bg-black/[.025] dark:hover:bg-white/[.035]"
                      >
                        <span className="min-w-0">
                          <strong className="block break-words text-sm [overflow-wrap:anywhere]">{row.symbol} · {row.name}</strong>
                          <span className="text-[11px] text-black/38 dark:text-white/38">權重 {row.weightPct.toFixed(2)}% · 當日 {fmtPct(row.changePct)}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <strong className="block text-sm tabular-nums">{fmtPoint(row.contributionPctPoints)}</strong>
                          {result.heldEtfValueTwd > 0 ? <span className="text-[10px] text-black/35 dark:text-white/35">約 NT$ {Math.round(row.estimatedHoldingImpactTwd).toLocaleString()}</span> : null}
                        </span>
                      </button>
                    ))}
                    {!negative.length ? <p className="text-xs text-black/38 dark:text-white/38">目前沒有可辨識的負向成份貢獻。</p> : null}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          ) : (
            <Card className="min-w-0 max-w-full">
              <CardContent>
                <h3 className="text-sm font-semibold">目前無法計算每日 ETF 成份貢獻</h3>
                <p className="mt-2 text-xs leading-5 text-black/45 dark:text-white/45">
                  官方收盤行情尚未載入；成份權重、產業分布與歷史異動仍可查看。
                  系統不會拿舊行情猜測今天的上漲／下跌來源。
                </p>
              </CardContent>
            </Card>
          )}</div>,
            sector: show("etf-sector-panel")&&<section data-etf-research-card="sector" id="etf-sector-panel" className="pp-section-anchor min-w-0">
            <Card className="min-w-0 max-w-full">
              <CardContent>
                <h3 className="font-semibold">產業權重</h3>
                <div className="mt-4 space-y-3">
                  {result.sectorWeights.slice(0, 12).map((sector) => (
                    <div key={sector.sector}>
                      <div className="mb-1.5 flex justify-between gap-3 text-xs"><span>{sector.sector}</span><strong>{sector.weightPct.toFixed(1)}%</strong></div>
                      <div className="h-2 overflow-hidden rounded-full bg-black/5 dark:bg-white/8"><div className="pp-exposure-bar h-full rounded-full bg-[#456b58]" style={{ width: `${Math.min(100, sector.weightPct)}%` }} /></div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </section>,
            analysis: quotes&&(show("etf-analysis-panel")||show("etf-history-price")) ? <div data-etf-research-card="analysis" id="etf-analysis-panel" data-etf-focus={focus} className="pp-section-anchor"><EtfDeepAnalysis composition={selected} compositions={[...compositions, ...compositionHistory]} quotes={quotes} mode={focus==="etf-history-price"?"price":focus==="etf-analysis-panel"?"risk":"all"} /></div> : null
          };return cardOrder.map(id=><Fragment key={id}>{cards[id]&&(collapseResearchCard(density,focus==="all",collapsedCards,id)?<OptionalResearchCard label={ETF_RESEARCH_CARDS.find(card=>card.key===id)!.label}>{cards[id]}</OptionalResearchCard>:cards[id])}</Fragment>);})()}
          <Card className="min-w-0 max-w-full">
            <CardContent>
              <InfoDisclosure summary="資料邊界與官方來源">
                成份資料來源：{selected.sourceName} · 資料日 {selected.asOf}。目前每日歸因只涵蓋可唯一比對的台股成份；US 成份股尚未接免費且授權清楚的日行情來源。估算報酬也不含基金現金、期貨、借券、費用、匯率與申贖影響，因此不能當成官方 ETF NAV 報酬。
              </InfoDisclosure>
            </CardContent>
          </Card>
        </>
      ) : null}
      </div>
      </div>
    </div>
  );
}
