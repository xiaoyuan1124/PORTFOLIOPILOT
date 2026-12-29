"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { AppState } from "@/lib/types";
import { availableStrategyWatchStocks,watchlistKey,watchlistContains } from "@/lib/watchlist";
import type { TwQuoteCache } from "@/lib/market-data";
import {researchQuotes,researchStrategyOhlcv} from "@/lib/research-data";
import { loadTwPriceHistory, type TwPriceHistorySeries } from "@/lib/price-history-data";
import { selectVerifiedStrategyDataset, type StrategyOhlcvCache } from "@/lib/strategy-ohlcv-data";
import {
  closeOnlyCandles, DEFAULT_STRATEGY_LAB,
  evaluateOversoldStrategy, evaluateWatchZone, newestVerifiedClose, strategyLabStateSchema,
  type StrategyLabState, type StrategyLabTarget, type StrategyProfile
} from "@/lib/strategy-lab";
import { Badge, Card, CardContent } from "./ui";
import { StrategyBacktest } from "./strategy-backtest";
import { QuantResearchPanel } from "./quant-research-panel";
import { PersonalStrategyCoach, PersonalStrategyLink } from "./personal-strategy-coach";

function number(value: number | null | undefined, digits = 2) {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "資料不足"
    : value.toLocaleString("zh-TW", { maximumFractionDigits: digits });
}
function taipeiToday() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
const fieldLabel = "block space-y-1 text-xs font-medium text-black/55 dark:text-white/55";
type Save = (next: StrategyLabState) => boolean;

function TargetEditor({
  target, onSave, onRemove
}: { target: StrategyLabTarget; onSave: (target: StrategyLabTarget) => void; onRemove: () => void }) {
  const [draft, setDraft] = useState(target);
  return (
    <details className="mt-3 rounded-xl border border-black/8 p-3 dark:border-white/10">
      <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold">編輯觀察價</summary>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className={fieldLabel}>第一階段（TWD）
          <input className="field" type="number" min="0.01" step="0.01" value={draft.firstPrice} onChange={(e) => setDraft({ ...draft, firstPrice: Number(e.target.value) })} />
        </label>
        <label className={fieldLabel}>第二階段（TWD）
          <input className="field" type="number" min="0.01" step="0.01" value={draft.secondPrice} onChange={(e) => setDraft({ ...draft, secondPrice: Number(e.target.value) })} />
        </label>
        <label className={fieldLabel}>建立日期
          <input className="field" type="date" value={draft.createdAt} onChange={(e) => setDraft({ ...draft, createdAt: e.target.value })} />
        </label>
        <label className={fieldLabel}>標的名稱
          <input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label className={fieldLabel + " col-span-2"}>研究備註
          <textarea className="field" rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => onSave(draft)} className="min-h-11 rounded-xl bg-[#1f332a] px-4 text-sm font-semibold text-white">儲存變更</button>
        <button type="button" onClick={onRemove} className="min-h-11 rounded-xl border border-black/10 px-4 text-sm dark:border-white/10">移除</button>
      </div>
    </details>
  );
}

export function StrategyLab({
  state, onChange, onOpenResearch, onOpenRisk, quantRequestedKey, personalRequested, onOpenStock
}: {
  state: AppState;
  onChange: (next: AppState) => boolean;
  onOpenResearch: () => void;
  onOpenRisk: () => void;
  quantRequestedKey?: string;
  personalRequested?:boolean;
  onOpenStock?: (key: string) => void;
 }) {
  const config = state.strategyLab ?? DEFAULT_STRATEGY_LAB;
  const profile = config.profiles.find((item) => item.id === config.activeProfileId) ?? config.profiles[0]!;
  const [quoteCache, setQuoteCache] = useState<TwQuoteCache | null>(null);
  const [ohlcv, setOhlcv] = useState<StrategyOhlcvCache | null>(null);
  const [ohlcvError, setOhlcvError] = useState("");
  const [quotesError, setQuotesError] = useState("");
  const [histories, setHistories] = useState<Record<string, TwPriceHistorySeries | null>>({});
  const [historyErrors, setHistoryErrors] = useState<Record<string, string>>({});
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [saveFeedback,setSaveFeedback]=useState("");
  const [personalOpen,setPersonalOpen]=useState((Boolean(state.personalStrategy)||Boolean(personalRequested))&&!quantRequestedKey);
  const [quantOpen, setQuantOpen] = useState(Boolean(quantRequestedKey));
  const [quantKey, setQuantKey] = useState(quantRequestedKey);
  const [selectedWatchKey,setSelectedWatchKey]=useState("");
  const availableWatchStocks=availableStrategyWatchStocks(state.watchlist??[],config.targets);
  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [venue, setVenue] = useState<"TWSE" | "TPEx">("TWSE");
  const [firstPrice, setFirstPrice] = useState("");
  const [secondPrice, setSecondPrice] = useState("");
  const targetKeys = config.targets.map((item) => item.venue + ":" + item.symbol).join("|");

  useEffect(() => {
    if(quantOpen||personalOpen)return;
    let active = true;
    researchQuotes(refreshIndex>0).then((cache) => {
      if (active) { setQuoteCache(cache); setQuotesError(""); }
    }).catch((error) => {
      if (active) { setQuoteCache(null); setQuotesError(error instanceof Error ? error.message : "行情不可用"); }
    });
    return () => { active = false; };
  }, [refreshIndex,quantOpen,personalOpen]);

  useEffect(() => {
    if(quantOpen||personalOpen)return;
    let active = true;
    researchStrategyOhlcv(refreshIndex>0).then((cache) => {
      if (active) { setOhlcv(cache); setOhlcvError(""); }
    }).catch((error) => {
      if (active) { setOhlcv(null); setOhlcvError(error instanceof Error ? error.message : "無法讀取 OHLCV"); }
    });
    return () => { active = false; };
  }, [refreshIndex,quantOpen,personalOpen]);

  useEffect(() => {
    if(quantOpen||personalOpen)return;
    let active = true;
    const keys = targetKeys ? targetKeys.split("|") : [];
    void Promise.all(keys.map(async (key) => {
      const [market, stock] = key.split(":") as ["TWSE" | "TPEx", string];
      try {
        const history = await loadTwPriceHistory(market, stock);
        return { key, history, error: "" };
      } catch (error) {
        return { key, history: null, error: error instanceof Error ? error.message : "讀取失敗" };
      }
    })).then((rows) => {
      if (!active) return;
      setHistories(Object.fromEntries(rows.map(({ key, history }) => [key, history])));
      setHistoryErrors(Object.fromEntries(rows.map(({ key, error }) => [key, error])));
    });
    return () => { active = false; };
  }, [targetKeys, refreshIndex,quantOpen,personalOpen]);

  const quotes = useMemo(() => new Map(
    (quoteCache?.quotes ?? []).map((item) => [item.market + ":" + item.code, item])
  ), [quoteCache]);
  const today = taipeiToday();
  const watched = useMemo(() => (quantOpen||personalOpen)?[]:config.targets.map((target) => {
    const key = target.venue + ":" + target.symbol;
    const quote = quotes.get(key);
    const history = histories[key];
    const latestHistory = history?.points.at(-1);
    const selected=selectVerifiedStrategyDataset(history,ohlcv,target.venue,target.symbol,today);
    const completeOhlcv=selected.source!=="none";
    const candles=completeOhlcv?selected.candles:(history?closeOnlyCandles(history.points):[]);
    const missingMonths=completeOhlcv?[]:[selected.reason];
    const latest = newestVerifiedClose([
      ...(quote ? [{ date: quote.date, close: quote.close, source: "quote" as const }] : []),
      ...(latestHistory ? [{ date: latestHistory[0], close: latestHistory[1], source: "history" as const }] : [])
    ], today);
    const close = latest?.close ?? null;
    const asOf = latest?.date ?? null;
    const evaluated = candles.length ? evaluateOversoldStrategy(candles, profile, completeOhlcv ? selected.reason : "TWSE／TPEx · 歷史收盤價快取") : null;
    // Prevent a validated signal from appearing current when the official quote
    // cache has moved beyond the final OHLCV observation.
    const signal = evaluated && missingMonths.length > 0
      ? { ...evaluated, status: "insufficient" as const, source: evaluated.source + " · 官方 OHLCV 尚未驗證 " + missingMonths.join("、") + "，訊號暫停" }
      : evaluated && asOf && evaluated.asOf && evaluated.asOf < asOf
        ? { ...evaluated, status: "insufficient" as const, source: evaluated.source + " · 落後於最新官方收盤資料，訊號暫停" }
        : evaluated;
    const metrics = evaluated?.indicators ?? null;
    return { target, close, asOf, history, signal, metrics, key, isQuote: latest?.source === "quote", completeOhlcv, missingMonths, zone: evaluateWatchZone(close, target.firstPrice, target.secondPrice) };
  }), [config.targets, quotes, histories, ohlcv, profile, today,quantOpen,personalOpen]);
  const inZone = watched.filter((item) => item.zone === "first" || item.zone === "second").length;

  const save: Save = (next) => {
    const parsed = strategyLabStateSchema.safeParse(next);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "策略設定格式不正確");
      return false;
    }
    if (!onChange({ ...state, strategyLab: parsed.data })) return false;
    setSaveFeedback("策略研究設定已儲存於本機");
    return true;
  };
  function updateProfile(next: StrategyProfile) {
    save({ ...config, profiles: config.profiles.map((p) => p.id === next.id ? next : p) });
  }
  function addTarget() {
    const selectedWatch=selectedWatchKey?availableWatchStocks.find(item=>watchlistKey(item)===selectedWatchKey):null;
    if(selectedWatchKey&&!selectedWatch){toast.error("自選標的已變更，請重新選擇。");return;}
    const code = (selectedWatch?.symbol??symbol).trim().toUpperCase(), market=selectedWatch?.venue??venue, key = market + ":" + code;
    const saved = save({ ...config, targets: [...config.targets, {
      id: key, venue:market, symbol: code, name: (selectedWatch?.name??name).trim(),
      firstPrice: Number(firstPrice), secondPrice: Number(secondPrice),
      createdAt: taipeiToday(), note: "研究觀察，非下單指示。"
    }] });
    // Retain the draft if validation or local persistence fails.
    if (saved) { setSelectedWatchKey(""); setSymbol(""); setName(""); setFirstPrice(""); setSecondPrice(""); }
  }

  function switchQuantTab(next: boolean) {
    setPersonalOpen(false);
    setQuantOpen(next);
    // In-page tab changes do not go through the AppShell navigation scroll reset.
    // Reset explicitly after the panel swaps so a shorter page never opens halfway down.
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "auto" }));
  }

  function openPersonal(){setQuantOpen(false);setPersonalOpen(true);window.requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"auto"}));}
  if(personalOpen)return <div className="space-y-4"><div className="flex flex-wrap gap-2" role="group" aria-label="策略實驗室分頁"><button type="button" aria-pressed className="min-h-11 rounded-full bg-[#1f332a] px-4 text-xs font-semibold text-white dark:bg-[#dce9e2] dark:text-[#122018]">我的投資策略</button><button type="button" className="min-h-11 rounded-full border border-current/15 px-4 text-xs" onClick={()=>switchQuantTab(false)}>觀察價與舊策略</button><button type="button" className="min-h-11 rounded-full border border-current/15 px-4 text-xs" onClick={()=>switchQuantTab(true)}>PilotQuant 量化研究</button></div><PersonalStrategyCoach state={state} onChange={onChange} onOpenRisk={onOpenRisk} onOpenStock={onOpenStock}/></div>;
  if (quantOpen) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="策略實驗室分頁">
          <button type="button" className="min-h-11 rounded-full border border-black/10 px-4 text-xs font-semibold dark:border-white/10" onClick={openPersonal}>我的投資策略</button>
          <button type="button" className="min-h-11 rounded-full border border-black/10 px-4 text-xs font-semibold dark:border-white/10" onClick={() => switchQuantTab(false)}>觀察價與舊策略</button>
          <button type="button" aria-pressed className="min-h-11 rounded-full bg-[#1f332a] px-4 text-xs font-semibold text-white dark:bg-[#dce9e2] dark:text-[#122018]">PilotQuant 量化研究</button>
        </div>
        <QuantResearchPanel key={quantKey ?? "default"} requestedKey={quantKey} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="策略實驗室分頁">
        <button type="button" aria-pressed className="min-h-11 rounded-full bg-[#1f332a] px-4 text-xs font-semibold text-white dark:bg-[#dce9e2] dark:text-[#122018]">觀察價與舊策略</button>
        <button type="button" className="min-h-11 rounded-full border border-black/10 px-4 text-xs font-semibold dark:border-white/10" onClick={() => switchQuantTab(true)}>PilotQuant 量化研究</button>
      </div>
      <PersonalStrategyLink state={state} onOpen={openPersonal}/>
      {saveFeedback?<p role="status" className="text-xs pp-readable-muted">{saveFeedback}</p>:null}
      <div className="rounded-[24px] bg-[#1f332a] p-3 text-white dark:bg-[#dce9e2] dark:text-[#122018] sm:p-5">
        <h2 className="text-lg font-semibold sm:text-2xl">投資策略實驗室</h2>
        <p className="mt-1 text-xs leading-5">觀察價非買進建議；資料不足不產生訊號。</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div><p className="text-xl font-bold">{config.targets.length}</p><p className="text-xs">觀察標的</p></div>
          <div><p className="text-xl font-bold">{inZone}</p><p className="text-xs">進入觀察價區</p></div>
          <div><p className="text-xl font-bold">{watched.filter((item) => item.signal?.status === "triggered").length}</p><p className="text-xs">完整策略訊號</p></div>
        </div>
      </div>

      <details className="rounded-2xl border border-black/8 p-2 dark:border-white/10" data-ux-section="strategy-parameters">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between px-2 text-sm font-semibold">
          <span>策略參數與延伸工具</span>
          <span className="text-xs font-normal pp-readable-muted">調整 RSI、KD、停損停利</span>
        </summary>
      <Card className="mt-2"><CardContent className="space-y-3 p-4 md:p-5">
        <div className="flex flex-wrap justify-between gap-2">
          <div><h3 className="font-semibold">策略 B · 超跌反彈</h3><p className="mt-1 text-xs pp-readable-muted">僅供策略研究，績效無保證</p></div>
          <button className="min-h-11 rounded-xl border border-black/10 px-3 text-xs dark:border-white/10" onClick={() => setRefreshIndex((v) => v + 1)}>重新讀取官方快取</button>
        </div>
        <label className={fieldLabel}>儲存的策略版本
          <select className="field" value={config.activeProfileId} onChange={(e) => save({ ...config, activeProfileId: e.target.value })}>
            {config.profiles.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="min-h-11 rounded-xl border border-black/10 px-3 text-xs dark:border-white/10" onClick={() => {
            const id = "profile-" + Date.now();
            save({ ...config, profiles: [...config.profiles, { ...profile, id, name: "策略實驗 " + (config.profiles.length + 1) }], activeProfileId: id });
          }}>複製為新策略</button>
          {config.profiles.length > 1 && <button className="min-h-11 rounded-xl border border-black/10 px-3 text-xs dark:border-white/10" onClick={() => {
            const profiles = config.profiles.filter((item) => item.id !== profile.id);
            save({ ...config, profiles, activeProfileId: profiles[0]!.id });
          }}>刪除目前策略</button>}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ["rsiPeriod", "RSI 週期"], ["rsiBelow", "RSI 低於"], ["volumeMultiple", "量比大於"], ["kdPeriod", "KD 週期"],
            ["kdCrossAbove", "K 向上突破"], ["stopLossPct", "停損 %"], ["takeProfitPct", "停利 %"]
          ] as Array<[keyof StrategyProfile, string]>).map(([key, label]) => (
            <label className={fieldLabel} key={key}>{label}
              <input className="field" type="number" min="0" step={key === "volumeMultiple" || key.endsWith("Pct") ? "0.1" : "1"}
                value={profile[key]} onChange={(e) => updateProfile({ ...profile, [key]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <p className="text-xs leading-5 text-[#7b592f] dark:text-[#e3c18e]">技術指標以官方歷史資料計算；缺資料不產生訊號，價格未還原權息。</p>
        <div className="flex flex-wrap gap-2">
          <button className="min-h-11 rounded-xl bg-[#1f332a] px-4 text-sm font-semibold text-white" onClick={onOpenResearch}>前往官方 Scanner</button>
          <button className="min-h-11 rounded-xl border border-black/10 px-4 text-sm dark:border-white/10" onClick={onOpenRisk}>檢查持股風險</button>
        </div>
      </CardContent></Card>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">自訂股票研究清單</h3>
        <span className="text-xs pp-readable-muted">台股盤後快取 · 非即時推播</span>
      </div>
      {quotesError && <p className="rounded-xl border border-amber-400/30 p-3 text-xs">官方收盤資料不可用：{quotesError}。歷史快取若存在仍會標示資料日期。</p>}
      {quoteCache?.offlineFallback && <p className="rounded-xl border border-amber-400/30 p-3 text-xs">目前使用離線快取，行情日期可能落後。</p>}
      {ohlcvError && <p className="rounded-xl border border-amber-400/30 p-3 text-xs">專用六檔 OHLCV 尚未取得：{ohlcvError}；全市場已驗證連續日 K 仍可使用。</p>}
      {ohlcv?.failed.length ? <p className="rounded-xl border border-amber-400/30 p-3 text-xs">專用快取有 {ohlcv.failed.length} 個失敗月份；依各標的全市場連續日 K 重新核對。</p> : null}

      <details className="rounded-2xl border border-black/8 p-2 dark:border-white/10" data-ux-section="add-watch">
        <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold">＋ 新增觀察股票</summary>
        <Card className="mt-2"><CardContent className="space-y-3 p-4 md:p-5">
        <div data-testid="strategy-watch-picker" className="space-y-2">
          <label className={fieldLabel}>從自選股票挑選
            <select className="field w-full" value={selectedWatchKey} onChange={e=>setSelectedWatchKey(e.target.value)}><option value="">手動輸入其他股票</option>{availableWatchStocks.map(item=><option key={watchlistKey(item)} value={watchlistKey(item)}>{item.symbol} · {item.name} · {item.venue==="TWSE"?"上市":"上櫃"}</option>)}</select>
          </label>
          <p className="text-xs pp-readable-muted">{availableWatchStocks.length?"沿用自選的代號、名稱及市場，只需設定觀察價。":"目前沒有尚未設定觀察價的自選個股，仍可手動新增。"}</p>
          <p className="text-xs pp-readable-muted">移除自選不會刪除已設定的觀察價；ETF 不列入此個股策略選單。</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {!selectedWatchKey&&<>
          <label className={fieldLabel}>股票代號
            <input className="field" placeholder="例：2330" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
          </label>
          <label className={fieldLabel}>公司名稱
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className={fieldLabel}>交易市場
            <select className="field" value={venue} onChange={(e) => setVenue(e.target.value as "TWSE" | "TPEx")}><option value="TWSE">上市</option><option value="TPEx">上櫃</option></select>
          </label>
          </>}
          <label className={fieldLabel}>第一觀察價
            <input className="field" type="number" min="0.01" value={firstPrice} onChange={(e) => setFirstPrice(e.target.value)} />
          </label>
          <label className={fieldLabel}>第二觀察價
            <input className="field" type="number" min="0.01" value={secondPrice} onChange={(e) => setSecondPrice(e.target.value)} />
          </label>
          <div className="flex items-end"><button className="min-h-[46px] w-full rounded-xl bg-[#1f332a] px-3 text-sm font-semibold text-white" onClick={addTarget}>加入研究清單</button></div>
        </div>
        <p className="text-xs pp-readable-muted">新增標的需有官方歷史資料才能計算指標。</p>
      </CardContent></Card>
      </details>

      <div className="grid gap-2 lg:grid-cols-2">
        {watched.map(({ target, key, close, asOf, zone, history, signal, metrics, isQuote, completeOhlcv, missingMonths }) => (
          <Card key={key}><CardContent className="p-2.5 md:p-4" data-testid="watch-target-card">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0"><h4 className="truncate text-sm font-semibold">{target.symbol} · {target.name}</h4>{watchlistContains(state.watchlist??[],target)?<span className="text-xs pp-readable-muted">已在自選清單</span>:null}</div>
              <Badge tone={zone === "second" || zone === "first" ? "warn" : "neutral"}>
                {zone === "second" ? "第二階段觀察" : zone === "first" ? "第一階段觀察" : zone === "outside" ? "未進入觀察價" : "行情不足"}
              </Badge>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-black/65 dark:text-white/65">
              <span>收盤 <strong className="tabular-nums">{number(close)}</strong></span>
              <span>一階 {number(target.firstPrice)}</span><span>二階 {number(target.secondPrice)}</span>
              <span>資料日 {asOf ?? "不足"}</span>
            </p>
            <p className="mt-1 text-xs font-semibold">
              {signal?.status === "triggered" ? "符合實驗條件 · 非買進訊號"
                : signal?.status === "not_triggered" ? "目前未觸發策略" : "資料不足 · 暫不產生策略訊號"}
            </p>
            {missingMonths.length ? <p role="status" className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              官方日 K 缺漏 {missingMonths.join("、")}，策略訊號暫停
            </p> : null}
            <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 [&:has(details[open])]:grid-cols-1" data-testid="watch-target-actions">
            <button type="button" onClick={() => { setQuantKey(key); switchQuantTab(true); }}
              className="min-h-11 rounded-xl border border-[#315f49]/25 bg-[#e7f1e9] px-3 text-xs font-semibold text-[#245238] dark:bg-[#173426] dark:text-[#a9d7b7]">
              回測 {target.symbol} <span aria-hidden="true">→</span>
            </button>
            <details className="min-w-0 rounded-xl border border-black/8 px-2 text-xs dark:border-white/10" data-testid="watch-target-details">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">指標與編輯</summary>
              <div className="mt-2 space-y-2 pb-2">
                <p className="pp-readable-muted">市場 {target.venue} · 建立 {target.createdAt} · {isQuote ? "TWSE／TPEx 官方收盤快取" : "歷史收盤快取"} · {completeOhlcv ? "完整未還原權息日 K" : "僅收盤資料／日 K 不足"}</p>
                <p>RSI {number(metrics?.rsi)} · KD-K {number(metrics?.kdK)} · KD-D {number(metrics?.kdD)} · MACD {number(metrics?.macdHistogram, 3)} · SMA20 {number(metrics?.sma20)} · EMA20 {number(metrics?.ema20)}</p>
                <p className="text-black/55 dark:text-white/55">訊號資料日 {signal?.asOf ?? "—"} · 來源 {signal?.source ?? "—"}</p>
                {historyErrors[key] && !history ? <p className="text-amber-700 dark:text-amber-300">{historyErrors[key]}</p> : null}
                {signal ? <ul className="list-disc space-y-1 pl-4 text-black/65 dark:text-white/65">
                  <li>RSI：{signal.rules.rsi.status} · {signal.rules.rsi.reason}</li>
                  <li>成交量：{signal.rules.volume.status} · {signal.rules.volume.reason}</li>
                  <li>KD：{signal.rules.kd.status} · {signal.rules.kd.reason}</li>
                </ul> : null}
                {target.note ? <p>研究註記：{target.note}</p> : null}
                <TargetEditor key={key} target={target} onSave={(changed) => save({ ...config, targets: config.targets.map((row) => row.id === target.id ? changed : row) })} onRemove={() => save({ ...config, targets: config.targets.filter((row) => row.id !== target.id) })} />
              </div>
            </details>
            </div>
          </CardContent></Card>
        ))}
      </div>

      <details className="rounded-2xl border border-black/8 p-2 dark:border-white/10" data-ux-section="legacy-backtest">
        <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold">策略 B 回測明細</summary>
        <div className="mt-2"><StrategyBacktest targets={config.targets} profile={profile} ohlcv={ohlcv} histories={histories} /></div>
      </details>
    </div>
  );
}
