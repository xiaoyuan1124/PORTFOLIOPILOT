"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDownCircle, ArrowRightLeft, ArrowUpCircle, Banknote, Layers3, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { ActivityType, AppState, Currency, Market, PortfolioActivity } from "@/lib/types";
import { isCashFxActivityType, isCashTransferActivityType, isExternalActivityType, isPositionTransferActivityType, isTradeActivityType } from "@/lib/activity-data";
import { localDateKey, localTimeKey, portfolioStateSummary } from "@/lib/calc";
import {
  buildHoldingLookupCatalog,
  searchHoldingLookupCatalog,
  type HoldingLookupCandidate
} from "@/lib/holding-autofill";
import { loadBundledTwQuotes } from "@/lib/market-data";
import { loadBundledRevenue } from "@/lib/revenue-data";
import {
  applyCashLinkedActivity,
  applyCashTransfer,
  recordHistoricalCashActivity,
  revertCashLinkedActivity,
  revertCashTransfer,
  type CashLinkedActivityInput,
  type CashTransferInput,
  type HistoricalCashActivityInput
} from "@/lib/cash-account";
import {
  applyShareAdjustment,
  revertCorporateAction,
  type ShareAdjustmentInput
} from "@/lib/corporate-actions";
import {
  applyCashFxConversion,
  revertCashFxConversion,
  type CashFxConversionInput
} from "@/lib/cash-fx";
import { accountName } from "@/lib/local-data";
import {suggestedTradeCash} from "@/lib/trade-prefill";
import {readRecurringBuys,readValidatedRecurringBuys,sameRecurringBuy,editRecurringBuy,matchingRecurringBuy,templateIdentity,type RecurringBuyTemplate} from "@/lib/recurring-buy-template";
import {readTradeDraft,writeTradeDraft,clearTradeDraft,canResumeTradeDraft,holdingDraftStamp,type TradeDraft} from "@/lib/trade-draft";
import {
  applySecurityAccountTransfer,
  revertSecurityAccountTransfer,
  type SecurityAccountTransferInput
} from "@/lib/security-transfer";
import {
  recordHistoricalTrade,
  type HistoricalTradeInput
} from "@/lib/historical-trade";
import { activityAmountTwd } from "@/lib/performance";
import { canOfferTradeCorrection } from "@/lib/trade-correction";
import { TradeCorrectionForm } from "./trade-correction-form";
import { SettlementReconciliation } from "./settlement-reconciliation";
import {isTaiwanSecuritiesOnly,settledTaiwanTradeIds} from "@/lib/settlement-links";
import {revertTaiwanSettlement} from "@/lib/tw-trade-settlement";
import { HistoricalTradeReconciliation } from "./historical-trade-reconciliation";
import { DecisionReview } from "./decision-review";
import { HistoricalTradeCorrectionForm } from "./historical-trade-correction-form";
import { canCorrectManualHistory } from "@/lib/historical-trade-correction";
import {
  applyManagedTrade,
  applyOpeningBuy,
  realizedManagedTradePnlTwd,
  revertManagedTrade,
  type ManagedTradeInput,
  type NewPositionBuyInput
} from "@/lib/trade-inventory";
import { money } from "@/lib/utils";
import { Badge, Button, Card, CardContent, GhostButton, Modal } from "./ui";

const labels: Record<ActivityType, string> = {
  deposit: "入金",
  withdrawal: "出金",
  buy: "買進",
  sell: "賣出",
  dividend: "股息",
  fee: "費用",
  transfer: "內部轉帳",
  fx_conversion: "內部換匯",
  position_transfer: "持股移轉",
  corporate_action: "股數調整",
  settlement:"交割核銷"
};

const icons: Record<ActivityType, typeof Banknote> = {
  deposit: ArrowDownCircle,
  withdrawal: ArrowUpCircle,
  buy: Banknote,
  sell: Banknote,
  dividend: ReceiptText,
  fee: ReceiptText,
  transfer: ArrowRightLeft,
  fx_conversion: ArrowRightLeft,
  position_transfer: ArrowRightLeft,
  corporate_action: Layers3,
  settlement:ReceiptText
};

function nextActivityId(activities: PortfolioActivity[], date: string) {
  const prefix = `activity-${date}-`;
  const used = new Set(activities.map((activity) => activity.id));
  let sequence = activities.length + 1;
  while (used.has(`${prefix}${sequence}`)) sequence += 1;
  return `${prefix}${sequence}`;
}

function OpeningBuyForm({
  state,
  onSave
}: {
  state: AppState;
  onSave: (input: NewPositionBuyInput) => boolean;
}) {
  const today = localDateKey();
  const [market, setMarket] = useState<"TW" | "US">("TW");
  const currency: Currency = market === "TW" ? "TWD" : "USD";
  const compatibleCash = useMemo(
    () => state.holdings.filter((holding) => holding.type === "cash" && holding.currency === currency),
    [currency, state.holdings]
  );
  const [cashHoldingId, setCashHoldingId] = useState("");
  const brokerAccounts=[...new Set(["預設帳戶",...state.holdings.map(h=>accountName(h.account))])];
  const [brokerAccount,setBrokerAccount]=useState(brokerAccounts.length===2?brokerAccounts[1]!:"預設帳戶");
  const deferred=market==="TW";
  const selectedCash = compatibleCash.find((holding) => holding.id === cashHoldingId) ?? compatibleCash[0] ?? null;
  const [catalog, setCatalog] = useState<HoldingLookupCandidate[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<"loading" | "ready" | "error">("loading");
  const [query, setQuery] = useState("");
  const [candidate, setCandidate] = useState<HoldingLookupCandidate | null>(null);
  const [usSymbol, setUsSymbol] = useState("");
  const [usName, setUsName] = useState("");
  const [usType, setUsType] = useState<"stock" | "etf">("stock");
  const [usSector, setUsSector] = useState("");
  const [usCurrentPrice, setUsCurrentPrice] = useState(0);
  const [quantity, setQuantity] = useState(0);
  const [executionPrice, setExecutionPrice] = useState(0);
  const [fee, setFee] = useState(0);
  const [tax, setTax] = useState(0);
  const [fxRate, setFxRate] = useState(state.usdTwd);
  const [note, setNote] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadBundledTwQuotes(), loadBundledRevenue()])
      .then(([quotes, revenue]) => {
        if (cancelled) return;
        setCatalog(buildHoldingLookupCatalog(quotes, revenue));
        setCatalogStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setCatalog([]);
        setCatalogStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const lookupResults = useMemo(
    () => market === "TW" && query.trim() ? searchHoldingLookupCatalog(catalog, query) : [],
    [catalog, market, query]
  );

  const gross = quantity * executionPrice;
  const totalOutflow = gross + fee + tax;
  const currentPrice = market === "TW" ? (candidate?.close ?? 0) : usCurrentPrice;
  const symbol = market === "TW" ? (candidate?.code ?? "") : usSymbol.trim().toUpperCase();
  const name = market === "TW" ? (candidate?.name ?? "") : usName.trim();
  const sector = market === "TW" ? (candidate?.industry ?? "") : usSector.trim();
  const assetType = market === "TW" ? (candidate?.type ?? "stock") : usType;
  const sufficientCash = deferred || (selectedCash !== null && totalOutflow <= selectedCash.price + 1e-9);
  const valid = (deferred || Boolean(selectedCash)) &&
    quantity > 0 &&
    executionPrice > 0 &&
    currentPrice > 0 &&
    fee >= 0 &&
    tax >= 0 &&
    Boolean(symbol) &&
    Boolean(name) &&
    Boolean(sector) &&
    (currency === "TWD" || fxRate > 0) &&
    sufficientCash;

  function switchMarket(next: "TW" | "US") {
    setMarket(next);
    setCandidate(null);
    setQuery("");
    setQuantity(0);
    setExecutionPrice(0);
    setFee(0);
    setTax(0);
    if (next === "US") setFxRate(state.usdTwd);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || (!deferred&&!selectedCash)) return;

    const activityId = nextActivityId(state.activities, today);
    const saved = onSave({
      id: activityId,
      date: today,
      cashHoldingId: deferred?"":selectedCash!.id,
      deferTaiwanSettlement:deferred,
      securitiesOnly:deferred&&isTaiwanSecuritiesOnly(state,{market,currency,account:brokerAccount}),
      position: {
        id: `holding-${activityId}`,
        symbol,
        name,
        market,
        type: assetType,
        price: currentPrice,
        currency,
        sector,
        account: deferred?accountName(brokerAccount):accountName(selectedCash!.account),
        ...(market === "TW" && candidate
          ? { priceSource: candidate.venue, priceAsOf: candidate.date }
          : { priceSource: "manual" as const })
      },
      quantity,
      price: executionPrice,
      fee,
      tax,
      fxRate: currency === "USD" ? fxRate : 1,
      note
    });
    if (!saved) return;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${market === "TW" ? "border-[#1f332a] bg-[#edf2ee] dark:border-[#dce9e2] dark:bg-[#17201b]" : "border-black/7 dark:border-white/9"}`}
          onClick={() => switchMarket("TW")}
        >
          台股
        </button>
        <button
          type="button"
          className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${market === "US" ? "border-[#1f332a] bg-[#edf2ee] dark:border-[#dce9e2] dark:bg-[#17201b]" : "border-black/7 dark:border-white/9"}`}
          onClick={() => switchMarket("US")}
        >
          美股
        </button>
      </div>

      {market === "TW" ? (
        <div className="space-y-2">
          <input
            className="field"
            placeholder="輸入台股代號或名稱，例如 2330、台積電"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCandidate(null);
            }}
          />
          {catalogStatus === "loading" ? <p className="px-1 text-xs pp-readable-muted">正在載入 TWSE／TPEx 官方標的快取…</p> : null}
          {catalogStatus === "error" ? <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">官方標的快取載入失敗；為避免猜測標的，台股首次買進暫不允許送出。</p> : null}
          {lookupResults.length ? (
            <div className="overflow-hidden rounded-2xl border border-black/7 bg-white dark:border-white/8 dark:bg-white/4">
              {lookupResults.map((item) => (
                <button
                  key={`${item.venue}:${item.code}`}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 border-b border-black/5 px-3 py-3 text-left last:border-b-0 dark:border-white/6"
                  onClick={() => {
                    setCandidate(item);
                    setQuery(`${item.code} ${item.name}`);
                    if (!executionPrice) setExecutionPrice(item.close);
                  }}
                >
                  <span><strong>{item.code}</strong> · {item.name}</span>
                  <span className="text-xs pp-readable-muted">{item.venue} · {item.date}</span>
                </button>
              ))}
            </div>
          ) : null}
          {candidate ? (
            <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/50 dark:border-white/8 dark:bg-white/[.025] dark:text-white/50">
              <strong>{candidate.code} {candidate.name}</strong> · {candidate.type === "etf" ? "ETF" : "股票"} · {candidate.industry}<br />
              官方目前價 {candidate.close.toLocaleString()} · {candidate.venue} · {candidate.date}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input className="field" placeholder="美股代號，例如 QQQM" value={usSymbol} onChange={(event) => setUsSymbol(event.target.value)} />
            <select className="field" value={usType} onChange={(event) => setUsType(event.target.value as "stock" | "etf")}>
              <option value="stock">股票</option>
              <option value="etf">ETF</option>
            </select>
          </div>
          <input className="field" placeholder="標的名稱" value={usName} onChange={(event) => setUsName(event.target.value)} />
          <input className="field" placeholder="分類／產業，例如 ETF、半導體" value={usSector} onChange={(event) => setUsSector(event.target.value)} />
          <input className="field" type="number" min="0.000001" step="any" placeholder="目前價格（USD，手動）" value={usCurrentPrice || ""} onChange={(event) => setUsCurrentPrice(Number(event.target.value))} />
          <p className="px-1 text-[11px] leading-5 pp-readable-muted">目前尚未接免費官方美股收盤來源，因此美股目前價格標記為 manual；成交價仍獨立保存。</p>
        </div>
      )}

      {deferred?<label className="block text-xs">券商／帳戶<select aria-label="首次買進券商" className="field mt-1" value={brokerAccount} onChange={e=>setBrokerAccount(e.target.value)}>{brokerAccounts.map(a=><option key={a}>{a}</option>)}</select></label>:<>      <select className="field" value={selectedCash?.id ?? ""} onChange={(event) => setCashHoldingId(event.target.value)}>
        <option value="">選擇 {currency} 現金帳戶</option>
        {compatibleCash.map((holding) => (
          <option key={holding.id} value={holding.id}>
            {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
          </option>
        ))}
      </select>
      {!compatibleCash.length ? <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">沒有 {currency} 現金帳戶，請先到「持股」新增對應幣別現金。</p> : null}</>}

      <div className="grid grid-cols-2 gap-3">
        <input className="field" type="number" min="0.000001" step="any" placeholder="買進數量" value={quantity || ""} onChange={(event) => setQuantity(Number(event.target.value))} />
        <input className="field" type="number" min="0.000001" step="any" placeholder={`成交價（${currency}）`} value={executionPrice || ""} onChange={(event) => setExecutionPrice(Number(event.target.value))} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <input className="field" type="number" min="0" step="any" placeholder="手續費" value={fee || ""} onChange={(event) => setFee(Number(event.target.value))} />
        <input className="field" type="number" min="0" step="any" placeholder="交易稅／其他稅費" value={tax || ""} onChange={(event) => setTax(Number(event.target.value))} />
      </div>

      {currency === "USD" ? (
        <input className="field" type="number" min="0.0001" step="0.01" placeholder="當日 USD/TWD 匯率" value={fxRate || ""} onChange={(event) => setFxRate(Number(event.target.value))} />
      ) : null}

      <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
        <div className="flex justify-between gap-3"><span>含費稅總支出</span><strong>{currency} {Number.isFinite(totalOutflow) ? totalOutflow.toLocaleString() : "—"}</strong></div>
        {!deferred&&selectedCash ? <div className="mt-1 flex justify-between gap-3"><span>現金餘額</span><strong>{selectedCash.price.toLocaleString()} → {(selectedCash.price - totalOutflow).toLocaleString()}</strong></div> : null}
        {!deferred&&selectedCash && !sufficientCash ? <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">現金不足，首次買進不會寫入任何資料。</p> : null}
      </div>

      <textarea className="field resize-none" rows={3} placeholder="備註（選填）" value={note} onChange={(event) => setNote(event.target.value)} />
      <p className="text-xs leading-5 pp-readable-muted">
        {deferred?"首次買進建立持股與待交割款項，不變更銀行現金。":"首次買進會同時建立新持股、扣現金並寫入交易。"}之後加碼請使用一般「買進」，避免重複建立相同部位。
      </p>
      <Button type="submit" disabled={!valid} className="w-full"><Plus size={16} />建立部位並買進</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

function FxConversionForm({
  state,
  onSave
}: {
  state: AppState;
  onSave: (input: CashFxConversionInput) => boolean;
}) {
  const today = localDateKey();
  const cashHoldings = useMemo(
    () => state.holdings.filter((holding) => holding.type === "cash"),
    [state.holdings]
  );
  const sources = useMemo(
    () => cashHoldings.filter((source) =>
      cashHoldings.some((target) =>
        target.id !== source.id && target.currency !== source.currency
      )
    ),
    [cashHoldings]
  );
  const [fromCashHoldingId, setFromCashHoldingId] = useState("");
  const [toCashHoldingId, setToCashHoldingId] = useState("");
  const [fromAmount, setFromAmount] = useState(0);
  const [toAmount, setToAmount] = useState(0);
  const [note, setNote] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  const selectedFrom =
    sources.find((holding) => holding.id === fromCashHoldingId) ??
    sources[0] ??
    null;
  const compatibleTargets = selectedFrom
    ? cashHoldings.filter((holding) =>
        holding.id !== selectedFrom.id &&
        holding.currency !== selectedFrom.currency
      )
    : [];
  const selectedTo =
    compatibleTargets.find((holding) => holding.id === toCashHoldingId) ??
    compatibleTargets[0] ??
    null;

  const executionRate =
    selectedFrom && fromAmount > 0 && toAmount > 0
      ? selectedFrom.currency === "TWD"
        ? fromAmount / toAmount
        : toAmount / fromAmount
      : null;
  const sourceValueTwd = selectedFrom
    ? fromAmount * (selectedFrom.currency === "USD" ? state.usdTwd : 1)
    : 0;
  const destinationValueTwd = selectedTo
    ? toAmount * (selectedTo.currency === "USD" ? state.usdTwd : 1)
    : 0;
  const valuationDeltaTwd = destinationValueTwd - sourceValueTwd;
  const sufficient = selectedFrom !== null && fromAmount <= selectedFrom.price + 1e-9;
  const valid = Boolean(selectedFrom) &&
    Boolean(selectedTo) &&
    fromAmount > 0 &&
    toAmount > 0 &&
    Number.isFinite(fromAmount) &&
    Number.isFinite(toAmount) &&
    sufficient;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !selectedFrom || !selectedTo) return;

    const saved = onSave({
      id: nextActivityId(state.activities, today),
      date: today,
      fromCashHoldingId: selectedFrom.id,
      toCashHoldingId: selectedTo.id,
      fromAmount,
      toAmount,
      note
    });
    if (!saved) return;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm leading-6 pp-readable-muted">
        只記錄你實際被扣掉與實際收到的兩個金額。系統由這兩個值推導成交 TWD/USD，不猜銀行 spread、手續費或優惠匯率。
      </p>

      <select
        className="field"
        value={selectedFrom?.id ?? ""}
        onChange={(event) => {
          setFromCashHoldingId(event.target.value);
          setToCashHoldingId("");
        }}
      >
        <option value="">選擇轉出現金帳戶</option>
        {sources.map((holding) => (
          <option key={holding.id} value={holding.id}>
            {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
          </option>
        ))}
      </select>

      <select
        className="field"
        value={selectedTo?.id ?? ""}
        onChange={(event) => setToCashHoldingId(event.target.value)}
      >
        <option value="">選擇轉入現金帳戶</option>
        {compatibleTargets.map((holding) => (
          <option key={holding.id} value={holding.id}>
            {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
          </option>
        ))}
      </select>

      {!sources.length ? (
        <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">
          至少需要一個 TWD 現金帳戶與一個 USD 現金帳戶才能記錄內部換匯。
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <input
          className="field"
          type="number"
          min="0.000001"
          step="any"
          placeholder={selectedFrom ? `實際轉出（${selectedFrom.currency}）` : "實際轉出"}
          value={fromAmount || ""}
          onChange={(event) => setFromAmount(Number(event.target.value))}
        />
        <input
          className="field"
          type="number"
          min="0.000001"
          step="any"
          placeholder={selectedTo ? `實際收到（${selectedTo.currency}）` : "實際收到"}
          value={toAmount || ""}
          onChange={(event) => setToAmount(Number(event.target.value))}
        />
      </div>

      {selectedFrom && selectedTo ? (
        <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
          <div className="flex justify-between gap-3">
            <span>{accountName(selectedFrom.account)} · {selectedFrom.currency}</span>
            <strong>{selectedFrom.price.toLocaleString()} → {(selectedFrom.price - fromAmount).toLocaleString()}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>{accountName(selectedTo.account)} · {selectedTo.currency}</span>
            <strong>{selectedTo.price.toLocaleString()} → {(selectedTo.price + toAmount).toLocaleString()}</strong>
          </div>
          <div className="mt-2 flex justify-between gap-3">
            <span>推導成交 TWD/USD</span>
            <strong>{executionRate && Number.isFinite(executionRate) ? executionRate.toFixed(4) : "—"}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>目前估值匯率</span>
            <strong>{state.usdTwd.toFixed(4)}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>按目前估值匯率的淨值差異</span>
            <strong>{money(valuationDeltaTwd)}</strong>
          </div>
          {fromAmount > selectedFrom.price + 1e-9 ? (
            <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">轉出帳戶現金不足，換匯不會寫入任何資料。</p>
          ) : null}
          <p className="mt-2 pp-readable-muted">
            上述差異只是以目前 PortfolioPilot 匯率重新估值後的差額，可能包含成交匯率、spread 或費用效果；它不是外部現金流，也不會建立 TWR 邊界。
          </p>
        </div>
      ) : null}

      <textarea className="field resize-none" rows={3} placeholder="備註（選填）" value={note} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" disabled={!valid} className="w-full"><ArrowRightLeft size={16} />完成換匯</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

function SecurityTransferForm({
  state,
  onSave
}: {
  state: AppState;
  onSave: (input: SecurityAccountTransferInput) => boolean;
}) {
  const today = localDateKey();
  const securities = useMemo(
    () => state.holdings.filter((holding) => holding.type !== "cash"),
    [state.holdings]
  );
  const accountSuggestions = useMemo(
    () => [...new Set(state.holdings.map((holding) => accountName(holding.account)))],
    [state.holdings]
  );
  const [sourceHoldingId, setSourceHoldingId] = useState("");
  const [destinationAccount, setDestinationAccount] = useState("");
  const [quantity, setQuantity] = useState(0);
  const [note, setNote] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  const source =
    securities.find((holding) => holding.id === sourceHoldingId) ??
    securities[0] ??
    null;
  const targetAccount = destinationAccount.trim();
  const existingDestination = source && targetAccount
    ? securities.find((holding) =>
        holding.id !== source.id &&
        holding.market === source.market &&
        holding.symbol.trim().toUpperCase() === source.symbol.trim().toUpperCase() &&
        accountName(holding.account).toLowerCase() === targetAccount.toLowerCase()
      ) ?? null
    : null;

  const sameAccount = Boolean(source) &&
    Boolean(targetAccount) &&
    accountName(source?.account).toLowerCase() === targetAccount.toLowerCase();
  const compatibleDestination = !existingDestination || (
    existingDestination.type === source?.type &&
    existingDestination.currency === source?.currency &&
    Math.abs(existingDestination.price - (source?.price ?? 0)) <= 1e-8 &&
    existingDestination.priceSource === source?.priceSource &&
    existingDestination.priceAsOf === source?.priceAsOf
  );
  const quantityValid = Boolean(source) &&
    Number.isFinite(quantity) &&
    quantity > 0 &&
    quantity <= (source?.quantity ?? 0) + 1e-9;
  const valid = Boolean(source) &&
    Boolean(targetAccount) &&
    !sameAccount &&
    quantityValid &&
    compatibleDestination;

  const destinationQuantity = existingDestination
    ? existingDestination.quantity + quantity
    : quantity;
  const destinationAverageCost =
    source && quantity > 0 && destinationQuantity > 0
      ? (
          (existingDestination
            ? existingDestination.quantity * existingDestination.averageCost
            : 0) +
          quantity * source.averageCost
        ) / destinationQuantity
      : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !source) return;

    const saved = onSave({
      id: nextActivityId(state.activities, today),
      date: today,
      sourceHoldingId: source.id,
      destinationAccount: targetAccount,
      quantity,
      note
    });
    if (!saved) return;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm leading-6 pp-readable-muted">
        用於同一檔股票／ETF 在券商或帳戶間搬移。這不是賣出再買進，不會產生現金流或已實現損益；移轉股數會帶著原本的成本基礎一起移動。
      </p>

      <select
        className="field"
        value={source?.id ?? ""}
        onChange={(event) => {
          setSourceHoldingId(event.target.value);
          setQuantity(0);
          setDestinationAccount("");
        }}
      >
        <option value="">選擇來源持股</option>
        {securities.map((holding) => (
          <option key={holding.id} value={holding.id}>
            {holding.symbol} · {holding.name} · {accountName(holding.account)} · {holding.quantity.toLocaleString()}
          </option>
        ))}
      </select>

      <div>
        <input
          className="field"
          list="security-transfer-accounts"
          placeholder="目的帳戶名稱"
          value={destinationAccount}
          onChange={(event) => setDestinationAccount(event.target.value)}
        />
        <datalist id="security-transfer-accounts">
          {accountSuggestions
            .filter((name) => name.toLowerCase() !== accountName(source?.account).toLowerCase())
            .map((name) => <option key={name} value={name} />)}
        </datalist>
      </div>

      <input
        className="field"
        type="number"
        min="0.000001"
        step="any"
        placeholder={source ? `移轉股數（最多 ${source.quantity.toLocaleString()}）` : "移轉股數"}
        value={quantity || ""}
        onChange={(event) => setQuantity(Number(event.target.value))}
      />

      {!securities.length ? (
        <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">目前沒有股票／ETF 持股可移轉。</p>
      ) : null}
      {sameAccount ? (
        <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">目的帳戶不可與來源帳戶相同。</p>
      ) : null}
      {source && targetAccount && existingDestination && !compatibleDestination ? (
        <p className="px-1 text-xs leading-5 text-[#8b6538] dark:text-[#e0bd8c]">
          目的帳戶已持有同一標的，但目前價格或價格來源／資料日與來源帳戶不同。請先把兩邊價格校正到同一基準，避免帳戶搬移憑空改變總市值。
        </p>
      ) : null}

      {source && targetAccount && quantity > 0 ? (
        <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
          <div className="flex justify-between gap-3">
            <span>{accountName(source.account)} · 來源股數</span>
            <strong>{source.quantity.toLocaleString()} → {Math.max(0, source.quantity - quantity).toLocaleString()}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>{targetAccount} · 目的股數</span>
            <strong>{(existingDestination?.quantity ?? 0).toLocaleString()} → {destinationQuantity.toLocaleString()}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>移轉成本基礎</span>
            <strong>{source.currency} {(quantity * source.averageCost).toLocaleString()}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>目的帳戶移轉後平均成本</span>
            <strong>{destinationAverageCost === null ? "—" : destinationAverageCost.toLocaleString()}</strong>
          </div>
          <p className="mt-2 pp-readable-muted">
            目前價格、TWSE／TPEx 來源與資料日不會因帳戶移轉被改寫；若目的帳戶已有同標的，只有股數與加權平均成本會合併。
          </p>
        </div>
      ) : null}

      <textarea className="field resize-none" rows={3} placeholder="備註（選填）" value={note} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" disabled={!valid} className="w-full"><ArrowRightLeft size={16} />完成持股移轉</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

function HistoricalTradeForm({
  state,
  onSave
}: {
  state: AppState;
  onSave: (input: HistoricalTradeInput) => boolean;
}) {
  const today = localDateKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const latestHistoricalDate = localDateKey(yesterday);
  const accountSuggestions = useMemo(
    () => [...new Set([
      ...state.holdings.map((holding) => accountName(holding.account)),
      ...state.activities.map((activity) => accountName(activity.account))
    ])].sort((a, b) => a.localeCompare(b, "zh-Hant")),
    [state.activities, state.holdings]
  );

  const [type, setType] = useState<"buy" | "sell">("buy");
  const [date, setDate] = useState(latestHistoricalDate);
  const [market, setMarket] = useState<Market>("TW");
  const [symbol, setSymbol] = useState("");
  const [account, setAccount] = useState("");
  const [quantity, setQuantity] = useState(0);
  const [price, setPrice] = useState(0);
  const [fee, setFee] = useState(0);
  const [tax, setTax] = useState(0);
  const [fxRate, setFxRate] = useState(0);
  const [note, setNote] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  const gross = quantity * price;
  const amount = type === "buy" ? gross + fee + tax : gross - fee - tax;
  const valid = Boolean(date) &&
    date < today &&
    Boolean(symbol.trim()) &&
    quantity > 0 &&
    price > 0 &&
    fee >= 0 &&
    tax >= 0 &&
    Number.isFinite(quantity) &&
    Number.isFinite(price) &&
    Number.isFinite(fee) &&
    Number.isFinite(tax) &&
    amount > 0 &&
    (market === "TW" || (Number.isFinite(fxRate) && fxRate > 0));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const saved = onSave({
      id: nextActivityId(state.activities, date),
      date,
      type,
      market,
      symbol,
      account,
      quantity,
      price,
      fee,
      tax,
      fxRate: market === "TW" ? 1 : fxRate,
      note
    });
    if (!saved) return;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] px-4 py-3 text-xs leading-5 text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
        <strong>Ledger-only 歷史補登：</strong>只補交易日誌，不修改今天的持股或現金，也不反推已實現損益。只有你明確輸入的 fee / tax 會進成本透明化統計。
      </div>

      <div className="grid grid-cols-2 gap-3">
        <select className="field" value={type} onChange={(event) => setType(event.target.value as "buy" | "sell")}>
          <option value="buy">歷史買進</option>
          <option value="sell">歷史賣出</option>
        </select>
        <input className="field" type="date" max={latestHistoricalDate} value={date} onChange={(event) => setDate(event.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <select
          className="field"
          value={market}
          onChange={(event) => {
            const next = event.target.value as Market;
            setMarket(next);
            setFxRate(next === "TW" ? 1 : 0);
          }}
        >
          <option value="TW">台股 · TWD</option>
          <option value="US">美股 · USD</option>
        </select>
        <input className="field" placeholder="股票 / ETF 代號" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} />
      </div>

      <div>
        <input className="field" list="historical-trade-accounts" placeholder="交易帳戶（留白＝預設帳戶）" value={account} onChange={(event) => setAccount(event.target.value)} />
        <datalist id="historical-trade-accounts">
          {accountSuggestions.map((name) => <option key={name} value={name} />)}
        </datalist>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <input className="field" type="number" min="0.000001" step="any" placeholder="成交數量" value={quantity || ""} onChange={(event) => setQuantity(Number(event.target.value))} />
        <input className="field" type="number" min="0.000001" step="any" placeholder="成交價" value={price || ""} onChange={(event) => setPrice(Number(event.target.value))} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <input className="field" type="number" min="0" step="any" placeholder="手續費" value={fee || ""} onChange={(event) => setFee(Number(event.target.value))} />
        <input className="field" type="number" min="0" step="any" placeholder="交易稅 / 其他成交稅" value={tax || ""} onChange={(event) => setTax(Number(event.target.value))} />
      </div>

      {market === "US" ? (
        <div>
          <input className="field" type="number" min="0.000001" step="any" placeholder="交易當日 USD/TWD 匯率" value={fxRate || ""} onChange={(event) => setFxRate(Number(event.target.value))} />
          <p className="mt-2 px-1 text-[11px] leading-5 pp-readable-muted">
            請輸入交易當時可確認的歷史匯率；系統不會用今天匯率補猜過去資料。
          </p>
        </div>
      ) : null}

      <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
        <div className="flex justify-between gap-3">
          <span>成交總額</span>
          <strong>{market === "TW" ? "TWD" : "USD"} {Number.isFinite(gross) ? gross.toLocaleString() : "—"}</strong>
        </div>
        <div className="mt-1 flex justify-between gap-3">
          <span>{type === "buy" ? "歷史總成本" : "歷史淨收入"}</span>
          <strong>{market === "TW" ? "TWD" : "USD"} {Number.isFinite(amount) ? amount.toLocaleString() : "—"}</strong>
        </div>
        <p className="mt-2 pp-readable-muted">
          這筆紀錄不會推算 realized P/L，因為單筆補登沒有完整歷史成本基礎，PortfolioPilot 會保持資料不足而不是猜測。
        </p>
      </div>

      <textarea className="field resize-none" rows={3} placeholder="備註（選填）" value={note} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" disabled={!valid} className="w-full"><Plus size={16} />補登歷史買賣</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

function ActivityForm({
  state,
  onSaveCash,
  onSaveHistoricalCash,
  onSaveTransfer,
  onSaveTrade,
  onSaveCorporateAction,tradeContext
}: {
  state: AppState;
  tradeContext?:{holdingId:string;type:"buy"|"sell"};
  onSaveCash: (input: CashLinkedActivityInput) => boolean;
  onSaveHistoricalCash: (input: HistoricalCashActivityInput) => boolean;
  onSaveTransfer: (input: CashTransferInput) => boolean;
  onSaveTrade: (input: ManagedTradeInput) => boolean;
  onSaveCorporateAction: (input: ShareAdjustmentInput) => boolean;
}) {
  const [type, setType] = useState<ActivityType>(tradeContext?.type??"deposit");
  const today = localDateKey();
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const tradeHoldings = useMemo(
    () => state.holdings.filter((holding) => holding.type !== "cash"),
    [state.holdings]
  );
  const cashHoldings = useMemo(
    () => state.holdings.filter((holding) => holding.type === "cash"),
    [state.holdings]
  );
  const defaultTradeHolding = tradeContext?tradeHoldings.find(h=>h.id===tradeContext.holdingId):tradeHoldings[0];
  const defaultCashHolding = cashHoldings.find((holding) =>
    holding.currency === defaultTradeHolding?.currency &&
    accountName(holding.account) === accountName(defaultTradeHolding?.account)
  ) ?? cashHoldings.find((holding) => holding.currency === defaultTradeHolding?.currency) ?? cashHoldings[0];
  const initialCashCurrency: Currency = tradeContext?(defaultTradeHolding?.currency??"TWD"):(defaultCashHolding?.currency ?? defaultTradeHolding?.currency ?? "TWD");
  const [symbol, setSymbol] = useState("");
  const [amount, setAmount] = useState(0);
  const [currency, setCurrency] = useState<Currency>(initialCashCurrency);
  const [fxRate, setFxRate] = useState(initialCashCurrency === "USD" ? state.usdTwd : 1);
  const [quantity, setQuantity] = useState(0);
  const [price, setPrice] = useState(0);
  const [fee, setFee] = useState(0);
  const [tax, setTax] = useState(0);
  const [tradeHoldingId, setTradeHoldingId] = useState(defaultTradeHolding?.id ?? "");
  const [tradeCashHoldingId, setTradeCashHoldingId] = useState(tradeContext?suggestedTradeCash(cashHoldings,defaultTradeHolding):(defaultCashHolding?.id??""));
  const [cashHoldingId, setCashHoldingId] = useState(defaultCashHolding?.id ?? "");
  const [transferFromCashHoldingId, setTransferFromCashHoldingId] = useState(cashHoldings[0]?.id ?? "");
  const [transferToCashHoldingId, setTransferToCashHoldingId] = useState(
    cashHoldings.find((holding) =>
      holding.id !== cashHoldings[0]?.id &&
      holding.currency === cashHoldings[0]?.currency
    )?.id ?? ""
  );
  const [corporateHoldingId, setCorporateHoldingId] = useState(defaultTradeHolding?.id ?? "");
  const [shareRatio, setShareRatio] = useState(1);
  const [postActionPrice, setPostActionPrice] = useState(0);
  const [note, setNote] = useState("");
  const [preFlowValueTwd, setPreFlowValueTwd] = useState<number | null>(null);
  const [boundaryMode, setBoundaryMode] = useState<"auto" | "manual">("auto");
  const closeRef = useRef<HTMLButtonElement>(null);
  const submitted=useRef(false);
  const [openedDate]=useState(today);
  const [draft,setDraft]=useState<TradeDraft|null>(()=>tradeContext?readTradeDraft():null);
  const [draftMessage,setDraftMessage]=useState("");
  const [templates,setTemplates]=useState(()=>tradeContext?readRecurringBuys():[]);
  const [budgetText,setBudgetText]=useState("");
  const [templateMessage,setTemplateMessage]=useState("");

  const external = isExternalActivityType(type);
  const transfer = isCashTransferActivityType(type);
  const trade = isTradeActivityType(type);
  const corporate = type === "corporate_action";
  const selectedHolding = tradeHoldings.find((holding) => holding.id === tradeHoldingId) ?? null;
  const deferredTrade=trade&&selectedHolding?.market==="TW"&&selectedHolding.currency==="TWD";
  const selectedTradeCash = cashHoldings.find((holding) => holding.id === tradeCashHoldingId) ?? null;
  const selectedCash = cashHoldings.find((holding) => holding.id === cashHoldingId) ?? null;
  const transferSources = cashHoldings.filter((source) =>
    cashHoldings.some((target) => target.id !== source.id && target.currency === source.currency)
  );
  const selectedTransferFrom =
    transferSources.find((holding) => holding.id === transferFromCashHoldingId) ??
    transferSources[0] ??
    null;
  const compatibleTransferTargets = selectedTransferFrom
    ? cashHoldings.filter((holding) =>
        holding.id !== selectedTransferFrom.id &&
        holding.currency === selectedTransferFrom.currency
      )
    : [];
  const selectedTransferTo =
    compatibleTransferTargets.find((holding) => holding.id === transferToCashHoldingId) ??
    compatibleTransferTargets[0] ??
    null;
  const selectedCorporateHolding = tradeHoldings.find((holding) => holding.id === corporateHoldingId) ?? null;
  const compatibleTradeCash = selectedHolding
    ? cashHoldings.filter((holding) => holding.currency === selectedHolding.currency)
    : [];
  const tradeGross = quantity * price;
  const tradeNet = type === "sell" ? tradeGross - fee - tax : tradeGross + fee + tax;
  const cashOnlyDebit = type === "withdrawal" || type === "fee";
  const historicalCash = !trade && !transfer && !corporate && date < today;
  const tradeCashSufficient = deferredTrade || type !== "buy" || (selectedTradeCash !== null && tradeNet <= selectedTradeCash.price + 1e-9);
  const cashOnlySufficient = historicalCash || !cashOnlyDebit || (selectedCash !== null && amount <= selectedCash.price + 1e-9);
  const transferSufficient = selectedTransferFrom !== null && amount <= selectedTransferFrom.price + 1e-9;
  const currentPortfolioValueTwd = portfolioStateSummary(state).total;
  const effectiveFxRate = external && boundaryMode === "auto" && currency === "USD" ? state.usdTwd : fxRate;
  const boundaryValid = !external ||
    (boundaryMode === "auto"
      ? date === today
      : preFlowValueTwd === null || (Number.isFinite(preFlowValueTwd) && preFlowValueTwd >= 0));
  const valid = Boolean(date) &&
    date <= today &&
    effectiveFxRate > 0 &&
    boundaryValid &&
    (trade
      ? Boolean(selectedHolding) &&
        (deferredTrade||(Boolean(selectedTradeCash) && selectedTradeCash?.currency === selectedHolding?.currency)) &&
        date === today &&
        quantity > 0 &&
        price > 0 &&
        fee >= 0 &&
        tax >= 0 &&
        tradeCashSufficient &&
        (type !== "sell" || (selectedHolding !== null && quantity <= selectedHolding.quantity && tradeNet > 0))
      : transfer
        ? Boolean(selectedTransferFrom) &&
          Boolean(selectedTransferTo) &&
          selectedTransferFrom?.id !== selectedTransferTo?.id &&
          selectedTransferFrom?.currency === selectedTransferTo?.currency &&
          date === today &&
          amount > 0 &&
          transferSufficient
        : corporate
          ? Boolean(selectedCorporateHolding) &&
            date === today &&
            Number.isFinite(shareRatio) &&
            shareRatio > 0 &&
            Math.abs(shareRatio - 1) > 1e-12 &&
            Number.isFinite(postActionPrice) && postActionPrice > 0
          : Boolean(selectedCash) && amount > 0 && cashOnlySufficient);

  const savedTemplate=tradeContext?templates.find(t=>t.holdingId===tradeContext.holdingId):undefined;
  const usableTemplate=tradeContext?matchingRecurringBuy(templates,state.holdings,tradeContext.holdingId):null;
  const budget=Number(budgetText);
  function saveTemplate(){
    if(!tradeContext||type!=="buy"||!selectedHolding||(!deferredTrade&&(!selectedTradeCash||selectedTradeCash.currency!==selectedHolding.currency))||!Number.isFinite(budget)||budget<=0||budget>1e12)return;
    const next:RecurringBuyTemplate={holdingId:selectedHolding.id,securityKey:templateIdentity(selectedHolding),cashId:deferredTrade?"":selectedTradeCash!.id,cashKey:deferredTrade?"":templateIdentity(selectedTradeCash!),budget};
    try{const result=editRecurringBuy(localStorage,next.holdingId,next);if(!result.ok){setTemplateMessage(result.reason==="capacity"?"模板已達 50 份，請先移除不需要的模板。":"無法保存模板，原有設定未變更。");return;}setTemplates(result.rows);setTemplateMessage("已儲存計畫，不會建立交易。");}catch{setTemplateMessage("無法保存模板。");}
  }
  function applyTemplate(){
    if(!tradeContext||!usableTemplate)return;
    try{
      const rows=readValidatedRecurringBuys(localStorage);
      if(!rows){setTemplateMessage("無法確認最新模板，未帶入資料。");return;}
      const latest=matchingRecurringBuy(rows,state.holdings,tradeContext.holdingId);
      setTemplates(rows);
      if(!latest||!sameRecurringBuy(latest,usableTemplate)){setTemplateMessage("模板已變更或移除，請核對最新設定後重新套用。");return;}
      setTradeCashHoldingId(latest.cashId);setBudgetText(String(latest.budget));setTemplateMessage("已帶入計畫金額，請輸入本次實際成交資料。");
    }catch{setTemplateMessage("無法確認最新模板，未帶入資料。");}
  }
  function removeTemplate(){if(!tradeContext)return;try{const result=editRecurringBuy(localStorage,tradeContext.holdingId,null);if(!result.ok){setTemplateMessage("無法移除模板，原有設定未變更。");return;}setTemplates(result.rows);setBudgetText("");setTemplateMessage("已移除模板。");}catch{setTemplateMessage("無法移除模板。");}}
  const draftMatches=!!tradeContext&&!!draft&&draft.holdingId===tradeContext.holdingId;
  const resumable=draftMatches&&(type==="buy"||type==="sell")&&canResumeTradeDraft(draft,state.holdings,today,tradeContext!.holdingId,type);
  function saveDraft(){
    if(!tradeContext||!selectedHolding||(type!=="buy"&&type!=="sell"))return;
    if(localDateKey()!==openedDate){setDraftMessage("日期已變更，請重新開啟表單後確認；尚未儲存。");return;}
    const next:TradeDraft={date:today,type,holdingId:selectedHolding.id,securityStamp:holdingDraftStamp(selectedHolding),cashId:deferredTrade?"":selectedTradeCash?.id??"",cashStamp:!deferredTrade&&selectedTradeCash?holdingDraftStamp(selectedTradeCash):"",quantity,price,fee,tax,fxRate,note};
    if(!writeTradeDraft(next)){setDraftMessage("無法保存草稿，請確認數字非負且有限、備註長度符合限制，或檢查本機儲存。");return;}
    setDraft(next);setDraftMessage("已暫存於此分頁，未寫入交易紀錄。");
  }
  function resumeDraft(){
    if(!resumable||!draft)return;
    if(!canResumeTradeDraft(draft,state.holdings,localDateKey(),tradeContext!.holdingId,type==="sell"?"sell":"buy")){setDraftMessage("日期或帳戶已變更，無法恢復。");return;}
    setTradeCashHoldingId(draft.cashId);setQuantity(draft.quantity);setPrice(draft.price);setFee(draft.fee);setTax(draft.tax);setFxRate(draft.fxRate);setNote(draft.note);
    setDraftMessage("已恢復草稿，請重新核對並確認記錄。");
  }
  function discardDraft(){
    if(!tradeContext)return;
    if(!clearTradeDraft(tradeContext.holdingId)){setDraftMessage("無法清除草稿。");return;}
    setDraft(null);setDraftMessage("草稿已清除，未修改任何交易紀錄。");
  }
  function changeType(nextType: ActivityType) {
    if(tradeContext){if(nextType==="buy"||nextType==="sell")setType(nextType);return;}
    setType(nextType);

    if (isExternalActivityType(nextType)) {
      setSymbol("");
      setQuantity(0);
      setPrice(0);
      setBoundaryMode(date === today ? "auto" : "manual");
      return;
    }

    setTime("");
    setPreFlowValueTwd(null);

    if (isCashTransferActivityType(nextType)) {
      setDate(today);
      setSymbol("");
      setQuantity(0);
      setPrice(0);
      setFee(0);
      setTax(0);
      const from = transferSources.find((holding) => holding.id === transferFromCashHoldingId) ?? transferSources[0];
      const to = from
        ? cashHoldings.find((holding) => holding.id !== from.id && holding.currency === from.currency)
        : undefined;
      if (from) {
        setTransferFromCashHoldingId(from.id);
        setTransferToCashHoldingId(to?.id ?? "");
        setCurrency(from.currency);
        setFxRate(from.currency === "USD" ? state.usdTwd : 1);
      }
      return;
    }

    if (nextType === "corporate_action") {
      setPostActionPrice(0);
      setQuantity(0);
      setPrice(0);
      setFee(0);
      setTax(0);
      setAmount(0);
      const current = tradeHoldings.find((holding) => holding.id === corporateHoldingId) ?? tradeHoldings[0];
      if (current) {
        setCorporateHoldingId(current.id);
        setCurrency(current.currency);
        setFxRate(current.currency === "USD" ? state.usdTwd : 1);
      }
      return;
    }

    if (!isTradeActivityType(nextType)) {
      setQuantity(0);
      setPrice(0);
      setFee(0);
      setTax(0);
      const currentCash = cashHoldings.find((holding) => holding.id === cashHoldingId) ?? cashHoldings[0];
      if (currentCash) {
        setCashHoldingId(currentCash.id);
        setCurrency(currentCash.currency);
        setFxRate(currentCash.currency === "USD" ? (date < today ? 0 : state.usdTwd) : 1);
      }
    } else {
      const current = tradeHoldings.find((holding) => holding.id === tradeHoldingId) ?? tradeHoldings[0];
      if (current) {
        setTradeHoldingId(current.id);
        setCurrency(current.currency);
        setFxRate(current.currency === "USD" ? state.usdTwd : 1);
        const preferredCash =
          cashHoldings.find((holding) =>
            holding.currency === current.currency &&
            accountName(holding.account) === accountName(current.account)
          ) ?? cashHoldings.find((holding) => holding.currency === current.currency);
        setTradeCashHoldingId(preferredCash?.id ?? "");
      }
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitted.current||!valid) return;
    if(localDateKey()!==openedDate){toast.error("日期已變更，請關閉並重新開啟表單，確認實際交易日期後再儲存。");return;}

    if (trade) {
      if (!selectedHolding) return;
      const saved = onSaveTrade({
        id: nextActivityId(state.activities, date),
        date,
        type,
        holdingId: selectedHolding.id,
        cashHoldingId: deferredTrade?"":selectedTradeCash!.id,
        deferTaiwanSettlement:deferredTrade,
        securitiesOnly:isTaiwanSecuritiesOnly(state,selectedHolding),
        quantity,
        price,
        fee,
        tax,
        fxRate: selectedHolding.currency === "USD" ? fxRate : 1,
        note
      });
      if (!saved) return;
      submitted.current=true;
      if(tradeContext)clearTradeDraft(tradeContext.holdingId);
      closeRef.current?.click();
      return;
    }

    if (transfer) {
      if (!selectedTransferFrom || !selectedTransferTo) return;
      const saved = onSaveTransfer({
        id: nextActivityId(state.activities, date),
        date,
        fromCashHoldingId: selectedTransferFrom.id,
        toCashHoldingId: selectedTransferTo.id,
        amount,
        note
      });
      if (!saved) return;
      submitted.current=true;
      closeRef.current?.click();
      return;
    }

    if (corporate) {
      if (!selectedCorporateHolding) return;
      const saved = onSaveCorporateAction({
        id: nextActivityId(state.activities, date),
        date,
        holdingId: selectedCorporateHolding.id,
        ratio: shareRatio,
        postActionPrice,
        note
      });
      if (!saved) return;
      submitted.current=true;
      closeRef.current?.click();
      return;
    }

    if (!selectedCash) return;

    if (historicalCash) {
      const saved = onSaveHistoricalCash({
        id: nextActivityId(state.activities, date),
        date,
        type: type as "deposit" | "withdrawal" | "dividend" | "fee",
        cashHoldingId: selectedCash.id,
        amount,
        fxRate: selectedCash.currency === "USD" ? fxRate : 1,
        symbol: external ? "" : symbol,
        note,
        ...(external && time ? { time } : {}),
        ...(external && preFlowValueTwd !== null ? { preFlowValueTwd } : {})
      });
      if (!saved) return;
      submitted.current=true;
      closeRef.current?.click();
      return;
    }

    const saved = onSaveCash({
      id: nextActivityId(state.activities, date),
      date,
      type: type as "deposit" | "withdrawal" | "dividend" | "fee",
      cashHoldingId: selectedCash.id,
      amount,
      fxRate: selectedCash.currency === "USD" ? effectiveFxRate : 1,
      symbol: external ? "" : symbol,
      note,
      ...(external && boundaryMode === "auto"
        ? {
            time: localTimeKey(),
            capturePreFlowFromCurrentState: true
          }
        : {
            ...(external && time ? { time } : {}),
            ...(external && preFlowValueTwd !== null ? { preFlowValueTwd } : {})
          })
    });
    if (!saved) return;
      submitted.current=true;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <select aria-label="交易類型" className="field" value={type} onChange={(event) => changeType(event.target.value as ActivityType)}>
          {Object.entries(labels).filter(([value]) => tradeContext?(value==="buy"||value==="sell"):(value !== "fx_conversion" && value !== "position_transfer" && value !== "settlement")).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input
          className="field"
          type="date"
          max={today}
          value={date}
          disabled={transfer || trade || corporate}
          onChange={(event) => {
            const nextDate = event.target.value;
            setDate(nextDate);
            if (nextDate !== today) {
              setBoundaryMode("manual");
              if (currency === "USD") setFxRate(0);
            } else if (currency === "USD") {
              setFxRate(state.usdTwd);
            }
          }}
        />
      </div>

      {date > today ? <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">不能新增未來日期的交易／現金流；請改成實際發生日。</p> : null}
      {trade || corporate ? (
        <div className="rounded-xl border border-current/10 px-3 py-2 text-xs leading-5 opacity-90">{tradeContext?"僅記錄今日已成交的買賣，台股更新持股及待交割款項；不會向券商下單。":"買進、賣出及股數調整僅限今日；歷史交易請使用補登功能。"}</div>
      ) : null}
      {historicalCash ? (
        <div className="rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] px-4 py-3 text-xs leading-5 text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
          <strong>歷史補登模式：</strong>只新增帳務紀錄，不修改目前現金餘額。選擇現金帳戶只用來保存帳戶名稱與幣別；歷史入出金仍納入 XIRR／TWR，歷史股息／費用仍納入收入統計。
        </div>
      ) : null}

      {trade ? (
        <div>
          {tradeContext?<div className="rounded-xl border border-current/10 p-3" data-testid="trade-prefilled-security"><strong className="block">{selectedHolding?selectedHolding.symbol+" · "+selectedHolding.name:"原部位已不存在"}</strong><span className="text-xs opacity-90">{selectedHolding?accountName(selectedHolding.account)+" · "+selectedHolding.currency+" · 持有 "+selectedHolding.quantity+" 股":"請關閉後重新選擇部位"}</span></div>:<select
            aria-label="交易標的"
            className="field"
            value={tradeHoldingId}
            onChange={(event) => {
              const nextId = event.target.value;
              setTradeHoldingId(nextId);
              const next = tradeHoldings.find((holding) => holding.id === nextId);
              if (next) {
                setCurrency(next.currency);
                setFxRate(next.currency === "USD" ? state.usdTwd : 1);
                const preferredCash =
                  cashHoldings.find((holding) =>
                    holding.currency === next.currency &&
                    accountName(holding.account) === accountName(next.account)
                  ) ?? cashHoldings.find((holding) => holding.currency === next.currency);
                setTradeCashHoldingId(preferredCash?.id ?? "");
              }
            }}
          >
            <option value="">選擇要套用的既有持股</option>
            {tradeHoldings.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {holding.symbol} · {holding.name} · {accountName(holding.account)} · 持有 {holding.quantity}
              </option>
            ))}
          </select>}
          {!tradeHoldings.length ? (
            <p className="mt-2 px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">目前沒有可連動的投資部位。請先到「持股」建立部位，再記錄新式連動交易。</p>
          ) : null}
          {deferredTrade?<p className="mt-2 text-xs pp-readable-muted" data-testid="managed-trade-settlement">券商：{accountName(selectedHolding?.account)} · 台股 T+2 交割，不需入金或指定現金帳戶。</p>:<>          <select
            aria-label="交易現金帳戶"
            className="field mt-3"
            value={tradeCashHoldingId}
            onChange={(event) => setTradeCashHoldingId(event.target.value)}
          >
            <option value="">選擇交易使用的 {selectedHolding?.currency ?? ""} 現金帳戶</option>
            {compatibleTradeCash.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
              </option>
            ))}
          </select>
          {selectedHolding && !compatibleTradeCash.length ? (
            <p className="mt-2 px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">
              沒有 {selectedHolding.currency} 現金部位。請先到「持股」建立對應幣別的現金帳戶。
            </p>
          ) : null}
          <p className="mt-2 px-1 text-[11px] leading-5 pp-readable-muted">
            {tradeContext&&!selectedTradeCash?"請確認本次交易使用的現金帳戶，不會自動選擇其他券商帳戶。":"現金不足時不會儲存買進紀錄。"}
          </p></>}
        </div>
      ) : transfer ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-2 block px-1 text-[11px] font-semibold pp-readable-muted">轉出帳戶</label>
              <select
                className="field"
                value={selectedTransferFrom?.id ?? ""}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setTransferFromCashHoldingId(nextId);
                  const next = cashHoldings.find((holding) => holding.id === nextId);
                  if (!next) {
                    setTransferToCashHoldingId("");
                    return;
                  }
                  setCurrency(next.currency);
                  setFxRate(next.currency === "USD" ? state.usdTwd : 1);
                  const nextTarget = cashHoldings.find((holding) =>
                    holding.id !== next.id && holding.currency === next.currency
                  );
                  setTransferToCashHoldingId(nextTarget?.id ?? "");
                }}
              >
                <option value="">選擇轉出現金帳戶</option>
                {transferSources.map((holding) => (
                  <option key={holding.id} value={holding.id}>
                    {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block px-1 text-[11px] font-semibold pp-readable-muted">轉入帳戶</label>
              <select
                className="field"
                value={selectedTransferTo?.id ?? ""}
                onChange={(event) => setTransferToCashHoldingId(event.target.value)}
              >
                <option value="">選擇同幣別轉入帳戶</option>
                {compatibleTransferTargets.map((holding) => (
                  <option key={holding.id} value={holding.id}>
                    {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!transferSources.length ? (
            <p className="px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">
              至少需要兩個相同幣別的現金帳戶才能內部轉帳。
            </p>
          ) : null}
          <p className="px-1 text-[11px] leading-5 pp-readable-muted">
            V0.59 只支援同幣別帳戶間移轉，且只從今天的目前餘額往前套用。這是內部資產搬移，不是入金／出金，不會切斷 Exact TWR，也不會進入淨投入。
          </p>
        </div>
      ) : corporate ? (
        <div>
          <select
            className="field"
            value={corporateHoldingId}
            onChange={(event) => {
              const nextId = event.target.value;
              setCorporateHoldingId(nextId);
              setPostActionPrice(0);
              const next = tradeHoldings.find((holding) => holding.id === nextId);
              if (next) {
                setCurrency(next.currency);
                setFxRate(next.currency === "USD" ? state.usdTwd : 1);
              }
            }}
          >
            <option value="">選擇要套用股數調整的既有持股</option>
            {tradeHoldings.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {holding.symbol} · {holding.name} · {accountName(holding.account)} · 持有 {holding.quantity}
              </option>
            ))}
          </select>
          <p className="mt-2 px-1 text-[11px] leading-5 pp-readable-muted">
            只用於非現金比例式調整，例如 1 拆 2、5 併 1、10% 股票股利。現金增資／認購不屬於此類。
          </p>
        </div>
      ) : (
        <div>
          <select
            className="field"
            value={cashHoldingId}
            onChange={(event) => {
              const nextId = event.target.value;
              setCashHoldingId(nextId);
              const next = cashHoldings.find((holding) => holding.id === nextId);
              if (next) {
                setCurrency(next.currency);
                setFxRate(next.currency === "USD" ? (date < today ? 0 : state.usdTwd) : 1);
              }
            }}
          >
            <option value="">{historicalCash ? "選擇歷史紀錄所屬現金帳戶" : "選擇要連動的現金帳戶"}</option>
            {cashHoldings.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {accountName(holding.account)} · {holding.currency} {holding.price.toLocaleString()}
              </option>
            ))}
          </select>
          {!cashHoldings.length ? (
            <p className="mt-2 px-1 text-xs text-[#8b6538] dark:text-[#e0bd8c]">
              目前沒有現金部位。請先到「持股」新增 TWD 或 USD 現金，再記錄現金流、股息或費用。
            </p>
          ) : null}
        </div>
      )}

      {external ? (
        <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3.5 dark:border-white/8 dark:bg-white/[.025]">
          <p className="text-sm font-semibold">Exact TWR 邊界</p>
          <p className="mt-1 text-xs leading-5 pp-readable-muted">
            邊界是入金／出金發生前一刻的整體投資組合淨值，不是現金流金額。當下事件可由系統在寫入前自動擷取；歷史補登不可拿目前淨值代替。
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={date !== today}
              className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${boundaryMode === "auto" ? "border-[#1f332a] bg-[#edf2ee] dark:border-[#dce9e2] dark:bg-[#17201b]" : "border-black/7 dark:border-white/9"} disabled:cursor-not-allowed disabled:opacity-40`}
              onClick={() => {
                setBoundaryMode("auto");
                if (currency === "USD") setFxRate(state.usdTwd);
              }}
            >
              現在發生 · 自動擷取
            </button>
            <button
              type="button"
              className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${boundaryMode === "manual" ? "border-[#1f332a] bg-[#edf2ee] dark:border-[#dce9e2] dark:bg-[#17201b]" : "border-black/7 dark:border-white/9"}`}
              onClick={() => setBoundaryMode("manual")}
            >
              歷史補登 · 手動
            </button>
          </div>

          {boundaryMode === "auto" && date === today ? (
            <div className="mt-3 rounded-xl border border-black/6 bg-white/60 p-3 text-xs leading-5 dark:border-white/8 dark:bg-white/[.035]">
              <div className="flex items-center justify-between gap-3">
                <span className="pp-readable-muted">目前 PortfolioPilot 淨值</span>
                <strong>{money(currentPortfolioValueTwd)}</strong>
              </div>
              <p className="mt-1 pp-readable-muted">
                送出時會重新擷取現金變動前的淨值並自動保存事件時間；現金異動本身不會被算進 pre-flow 邊界。
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-[120px_1fr] gap-3">
                <input className="field" type="time" value={time} onChange={(event) => setTime(event.target.value)} aria-label="現金流時間" />
                <input
                  className="field"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="現金流前總淨值（TWD）"
                  value={preFlowValueTwd ?? ""}
                  onChange={(event) => setPreFlowValueTwd(event.target.value === "" ? null : Number(event.target.value))}
                />
              </div>
              <p className="mt-2 text-[11px] leading-5 pp-readable-muted">
                歷史資料只接受你能確認的當時邊界；不確定可留白，Exact TWR 會維持資料不足而不是猜值。同一天多筆入出金請填不同時間。
              </p>
            </>
          )}
        </div>
      ) : null}

      {!trade && !corporate ? (
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <input className="field" type="number" min="0" step="any" placeholder="金額" value={amount || ""} onChange={(event) => setAmount(Number(event.target.value))} />
          <select className="field" value={currency} disabled>
            <option value="TWD">TWD</option>
            <option value="USD">USD</option>
          </select>
        </div>
      ) : null}

      {transfer && selectedTransferFrom && selectedTransferTo ? (
        <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
          <div className="flex justify-between gap-3">
            <span>{accountName(selectedTransferFrom.account)} 轉出</span>
            <strong>{selectedTransferFrom.currency} {selectedTransferFrom.price.toLocaleString()} → {(selectedTransferFrom.price - amount).toLocaleString()}</strong>
          </div>
          <div className="mt-1 flex justify-between gap-3">
            <span>{accountName(selectedTransferTo.account)} 轉入</span>
            <strong>{selectedTransferTo.currency} {selectedTransferTo.price.toLocaleString()} → {(selectedTransferTo.price + amount).toLocaleString()}</strong>
          </div>
          {amount > selectedTransferFrom.price + 1e-9 ? (
            <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">轉出帳戶現金不足，這筆內部轉帳不會寫入。</p>
          ) : null}
          <p className="mt-2 pp-readable-muted">總現金與總淨值不因同幣別內部轉帳改變。</p>
        </div>
      ) : null}

      {currency === "USD" && !corporate && !transfer ? (
        <div>
          <input
            className="field"
            type="number"
            min="0.0001"
            step="0.01"
            placeholder={historicalCash ? "歷史當日 USD/TWD（必填）" : "當日 USD/TWD 匯率"}
            value={external && boundaryMode === "auto" ? state.usdTwd : (fxRate || "")}
            disabled={external && boundaryMode === "auto"}
            onChange={(event) => setFxRate(Number(event.target.value))}
          />
          {historicalCash ? (
            <p className="mt-2 px-1 text-[11px] leading-5 pp-readable-muted">
              歷史 USD 事件必須手動輸入當日匯率；系統不會把目前 USD/TWD 當成過去匯率。
            </p>
          ) : external && boundaryMode === "auto" ? (
            <p className="mt-2 px-1 text-[11px] leading-5 pp-readable-muted">
              自動 TWR 邊界使用目前 PortfolioPilot USD/TWD {state.usdTwd.toFixed(2)}，確保 pre-flow、現金流與寫入後估值使用同一匯率基準。
            </p>
          ) : null}
        </div>
      ) : null}

      {!external && !trade && !corporate && !transfer ? (
        <input
          className="field"
          placeholder="股票代號（選填）"
          value={symbol}
          onChange={(event) => setSymbol(event.target.value)}
        />
      ) : null}

      {trade ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input className="field" type="number" min="0" step="any" aria-label="成交股數" placeholder="成交股數" value={quantity || ""} onChange={(event) => setQuantity(Number(event.target.value))} />
            <input className="field" type="number" min="0" step="any" aria-label="實際成交價" placeholder="實際成交價" value={price || ""} onChange={(event) => setPrice(Number(event.target.value))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input className="field" type="number" min="0" step="any" aria-label="手續費" placeholder="手續費（0 如無）" value={fee || ""} onChange={(event) => setFee(Number(event.target.value))} />
            <input className="field" type="number" min="0" step="any" aria-label="交易稅及其他費用" placeholder="交易稅／其他費用" value={tax || ""} onChange={(event) => setTax(Number(event.target.value))} />
          </div>
          <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
            <div className="flex justify-between gap-3"><span>成交總額</span><strong>{selectedHolding?.currency ?? currency} {Number.isFinite(tradeGross) ? tradeGross.toLocaleString() : "—"}</strong></div>
            <div className="mt-1 flex justify-between gap-3"><span>{type === "sell" ? "扣除費稅後淨收入" : "含費稅總支出"}</span><strong>{selectedHolding?.currency ?? currency} {Number.isFinite(tradeNet) ? tradeNet.toLocaleString() : "—"}</strong></div>
            {!deferredTrade&&selectedTradeCash ? (
              <div className="mt-1 flex justify-between gap-3">
                <span>現金餘額</span>
                <strong>
                  {selectedTradeCash.price.toLocaleString()} → {(selectedTradeCash.price + (type === "buy" ? -tradeNet : tradeNet)).toLocaleString()}
                </strong>
              </div>
            ) : null}
            {!deferredTrade&&type === "buy" && selectedTradeCash && tradeNet > selectedTradeCash.price + 1e-9 ? (
              <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">現金不足，這筆買進不會寫入任何資料。</p>
            ) : null}
            {type === "sell" && selectedHolding && quantity > selectedHolding.quantity ? (
              <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">賣出數量不可超過目前持有 {selectedHolding.quantity}。</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {corporate ? (
        <div className="space-y-3">
          <input
            className="field"
            type="number"
            min="0.000001"
            step="any"
            placeholder="股數倍率，例如 2、0.2、1.1"
            value={shareRatio || ""}
            onChange={(event) => {setShareRatio(Number(event.target.value)); setPostActionPrice(0);}}
          />
          <label className="block text-xs font-medium">已確認的調整後市價（{selectedCorporateHolding?.currency ?? currency}）
            <input className="field mt-1" type="number" min="0.000001" step="any" value={postActionPrice || ""} placeholder="請核對券商或官方新股價" onChange={event=>setPostActionPrice(Number(event.target.value))} required />
          </label>
          <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
            <p>2 = 1 拆 2 · 0.2 = 5 併 1 · 1.1 = 股數增加 10%</p>
            {selectedCorporateHolding && shareRatio > 0 ? (
              <div className="mt-2 space-y-1">
                <div className="flex justify-between gap-3"><span>股數</span><strong>{selectedCorporateHolding.quantity.toLocaleString()} → {(selectedCorporateHolding.quantity * shareRatio).toLocaleString()}</strong></div>
                <div className="flex justify-between gap-3"><span>平均成本</span><strong>{selectedCorporateHolding.averageCost.toLocaleString()} → {(selectedCorporateHolding.averageCost / shareRatio).toLocaleString()}</strong></div>
                {postActionPrice>0&&<div className="flex justify-between gap-3"><span>市值（原幣）</span><strong>{(selectedCorporateHolding.quantity*selectedCorporateHolding.price).toLocaleString()} → {(selectedCorporateHolding.quantity*shareRatio*postActionPrice).toLocaleString()}</strong></div>}
                <p className="mt-2">總成本基礎維持不變。請確認輸入的是調整後每股市價，並非自行用倍率推測；僅當與今日已取得的官方報價一致才保留其來源，其他價格標示手動。可於投資組合更新官方行情。</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {!trade && !corporate && !transfer && selectedCash ? (
        historicalCash ? (
          <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
            <div className="flex justify-between gap-3"><span>目前現金餘額</span><strong>{selectedCash.currency} {selectedCash.price.toLocaleString()}</strong></div>
            <p className="mt-2 pp-readable-muted">儲存後仍維持相同餘額；系統不會把過去的現金事件重新套用到今天。</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-black/6 bg-black/[.018] p-3 text-xs leading-5 text-black/48 dark:border-white/8 dark:bg-white/[.025] dark:text-white/48">
            <div className="flex justify-between gap-3">
              <span>現金餘額</span>
              <strong>
                {selectedCash.currency} {selectedCash.price.toLocaleString()} → {(selectedCash.price + ((type === "deposit" || type === "dividend") ? amount : -amount)).toLocaleString()}
              </strong>
            </div>
            {cashOnlyDebit && amount > selectedCash.price + 1e-9 ? (
              <p className="mt-2 text-[#8b6538] dark:text-[#e0bd8c]">現金不足，這筆紀錄不會寫入。</p>
            ) : null}
          </div>
        )
      ) : null}

      <textarea className="field resize-none" rows={3} placeholder="備註（選填）" value={note} maxLength={tradeContext?1000:undefined} onChange={(event) => setNote(event.target.value)} />

      {!tradeContext&&<p className="text-xs leading-5 opacity-90">歷史買賣請用補登功能，不會修改目前持股或現金。</p>}

      {tradeContext&&type==="buy"&&<details className="rounded-xl border border-current/15 p-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">定期定額模板{savedTemplate?" · 已設定":""}</summary><p className="text-xs opacity-90">只記住每月計畫金額；美股另保留指定現金帳戶。成交價、股數、費稅與匯率仍須核對；不會自動下單或記帳。</p>{savedTemplate&&!usableTemplate&&<p className="mt-2 text-xs text-amber-700 dark:text-amber-300">部位或帳戶已變更，請重新設定。</p>}{usableTemplate&&<div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs">{selectedHolding?.currency} {usableTemplate.budget.toLocaleString()} / 月</span><GhostButton type="button" onClick={applyTemplate}>套用模板</GhostButton></div>}<label className="mt-2 block text-xs font-medium" htmlFor="recurring-buy-budget">每月計畫金額（{selectedHolding?.currency??currency}）</label><input id="recurring-buy-budget" type="number" min="0" max="1000000000000" step="any" inputMode="decimal" className="field mt-1" value={budgetText} onChange={e=>setBudgetText(e.target.value)} placeholder="例如 3000"/>{budget>0&&Number.isFinite(budget)&&quantity>0&&price>0&&<p className="mt-2 text-xs opacity-90">本次含費稅支出 {tradeNet.toLocaleString()} · 與計畫差額 {(budget-tradeNet).toLocaleString()}（正數為剩餘）</p>}<div className="mt-2 flex flex-wrap gap-2"><GhostButton type="button" disabled={!selectedHolding||(!deferredTrade&&(!selectedTradeCash||selectedTradeCash.currency!==selectedHolding.currency))||!Number.isFinite(budget)||budget<=0||budget>1e12} onClick={saveTemplate}>儲存模板</GhostButton>{savedTemplate&&<GhostButton type="button" onClick={removeTemplate}>移除模板</GhostButton>}</div>{templateMessage&&<p role="status" className="mt-2 text-xs">{templateMessage}</p>}</details>}
      {tradeContext&&<details className="rounded-xl border border-current/15 p-2" open={draftMatches?true:undefined}><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">交易草稿{draftMatches?" · 有暫存":""}</summary><p className="text-xs opacity-90">僅此分頁、同一天、同一部位及買賣方向。儲存會覆蓋上一份草稿；不會自動寫入交易。</p>{draftMatches&&!resumable&&<p className="mt-2 text-xs text-amber-700 dark:text-amber-300">日期、買賣方向或部位／現金已變更，不能恢復這份草稿。</p>}<div className="mt-2 flex flex-wrap gap-2"><GhostButton type="button" disabled={!selectedHolding} onClick={saveDraft}>暫存草稿</GhostButton>{draftMatches&&<><GhostButton type="button" disabled={!resumable} onClick={resumeDraft}>恢復草稿</GhostButton><GhostButton type="button" onClick={discardDraft}>清除草稿</GhostButton></>}</div>{draftMessage&&<p role="status" className="mt-2 text-xs">{draftMessage}</p>}</details>}
      <Button type="submit" disabled={!valid} className="w-full"><Plus size={16} />{tradeContext?"確認記錄"+(type==="sell"?"賣出":"買進"):"新增紀錄"}</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

/** Reuse the existing managed-trade form and inventory transaction path. */
export function HoldingTradeForm({state,onChange,holdingId,type}:{state:AppState;onChange:(next:AppState)=>boolean;holdingId:string;type:"buy"|"sell"}){
 function save(input:ManagedTradeInput){
  try{
   if(input.holdingId!==holdingId)throw new Error("交易標的已變更，請重新選擇部位。");
   const next=applyManagedTrade(state,input);
   if(!onChange(next))return false;
   toast.success(input.type==="buy"?"買進已記錄並更新持股":"賣出已記錄並更新持股");
   return true;
  }catch(error){toast.error(error instanceof Error?error.message:"無法安全套用交易");return false;}
 }
 return <ActivityForm state={state} tradeContext={{holdingId,type}} onSaveTrade={save} onSaveCash={()=>false} onSaveHistoricalCash={()=>false} onSaveTransfer={()=>false} onSaveCorporateAction={()=>false}/>;
}

function BoundaryForm({ activity, onSave }: { activity: PortfolioActivity; onSave: (activity: PortfolioActivity) => boolean }) {
  const [time, setTime] = useState(activity.time ?? "");
  const [preFlowValueTwd, setPreFlowValueTwd] = useState<number | null>(activity.preFlowValueTwd ?? null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const valid = preFlowValueTwd !== null && Number.isFinite(preFlowValueTwd) && preFlowValueTwd >= 0;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || preFlowValueTwd === null) return;
    const saved = onSave({
      ...activity,
      ...(time ? { time } : { time: undefined }),
      preFlowValueTwd,
      preFlowValueSource: "manual"
    });
    if (!saved) return;
    closeRef.current?.click();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm leading-6 pp-readable-muted">
        補的是這筆{labels[activity.type]}發生前一刻的整體投資組合淨值。若同日有多筆外部現金流，請填不同時間。
      </p>
      <div className="grid grid-cols-[120px_1fr] gap-3">
        <input className="field" type="time" value={time} onChange={(event) => setTime(event.target.value)} aria-label="現金流時間" />
        <input className="field" type="number" min="0" step="any" placeholder="現金流前總淨值（TWD）" value={preFlowValueTwd ?? ""} onChange={(event) => setPreFlowValueTwd(event.target.value === "" ? null : Number(event.target.value))} />
      </div>
      <Button type="submit" disabled={!valid} className="w-full">儲存 TWR 邊界</Button>
      <Dialog.Close asChild>
        <button ref={closeRef} type="button" className="hidden" aria-hidden="true" tabIndex={-1} />
      </Dialog.Close>
    </form>
  );
}

export function ActivityLedger({ state, onChange,openNewRecord=false,onNewRecordConsumed }: { state: AppState; onChange: (state: AppState) => boolean;openNewRecord?:boolean;onNewRecordConsumed?:()=>void }) {
  const [newRecordOpen,setNewRecordOpen]=useState(openNewRecord);
  const [filter, setFilter] = useState<"all" | "cash" | "trade" | "income">("all");
  const [accountFilter, setAccountFilter] = useState("all");

  const accounts = useMemo(() => [...new Set([
    ...state.holdings.map((holding) => accountName(holding.account)),
    ...state.activities.flatMap((activity) => {
      if (activity.cashFxImpact) {
        return [
          accountName(activity.cashFxImpact.fromBefore.account),
          accountName(activity.cashFxImpact.toBefore.account)
        ];
      }
      if (activity.cashTransferImpact) {
        return [
          accountName(activity.cashTransferImpact.fromBefore.account),
          accountName(activity.cashTransferImpact.toBefore.account)
        ];
      }
      if (activity.positionTransferImpact) {
        return [
          accountName(activity.positionTransferImpact.sourceBefore.account),
          accountName(activity.positionTransferImpact.destinationAfter.account)
        ];
      }
      return [accountName(activity.account)];
    })
  ])].sort((a, b) => a.localeCompare(b, "zh-Hant")), [state.activities, state.holdings]);

  const activities = useMemo(() => {
    return [...state.activities]
      .filter((activity) =>
        accountFilter === "all" ||
        accountName(activity.account) === accountFilter ||
        (activity.cashTransferImpact &&
          (accountName(activity.cashTransferImpact.fromBefore.account) === accountFilter ||
            accountName(activity.cashTransferImpact.toBefore.account) === accountFilter)) ||
        (activity.cashFxImpact &&
          (accountName(activity.cashFxImpact.fromBefore.account) === accountFilter ||
            accountName(activity.cashFxImpact.toBefore.account) === accountFilter)) ||
        (activity.positionTransferImpact &&
          (accountName(activity.positionTransferImpact.sourceBefore.account) === accountFilter ||
            accountName(activity.positionTransferImpact.destinationAfter.account) === accountFilter))
      )
      .filter((activity) => {
        if (filter === "cash") return activity.type === "deposit" || activity.type === "withdrawal" || activity.type === "transfer" || activity.type === "fx_conversion";
        if (filter === "trade") return activity.type === "buy" || activity.type === "sell" || activity.type === "position_transfer" || activity.type === "corporate_action";
        if (filter === "income") return activity.type === "dividend" || activity.type === "fee";
        return true;
      })
      .sort((a, b) =>
        b.date.localeCompare(a.date) ||
        (b.time ?? "").localeCompare(a.time ?? "") ||
        b.id.localeCompare(a.id)
      );
  }, [accountFilter, filter, state.activities]);

  function addCashActivity(input: CashLinkedActivityInput) {
    try {
      const next = applyCashLinkedActivity(state, input);
      if (!onChange(next)) return false;
      toast.success("紀錄已新增，現金帳戶已同步更新");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全更新現金帳戶");
      return false;
    }
  }

  function addHistoricalCashActivity(input: HistoricalCashActivityInput) {
    try {
      const next = recordHistoricalCashActivity(state, input);
      if (!onChange(next)) return false;
      toast.success("歷史帳務紀錄已新增，目前現金餘額未變動");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全補登歷史現金事件");
      return false;
    }
  }

  function addHistoricalTrade(input: HistoricalTradeInput) {
    try {
      const next = recordHistoricalTrade(state, input);
      if (!onChange(next)) return false;
      toast.success("歷史買賣已補登，目前持股與現金未變動");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全補登歷史買賣");
      return false;
    }
  }

  function addCashTransfer(input: CashTransferInput) {
    try {
      const next = applyCashTransfer(state, input);
      if (!onChange(next)) return false;
      toast.success("內部轉帳已完成，總現金與淨值不變");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全完成內部現金轉帳");
      return false;
    }
  }

  function addCashFxConversion(input: CashFxConversionInput) {
    try {
      const next = applyCashFxConversion(state, input);
      if (!onChange(next)) return false;
      toast.success("內部換匯已完成，未建立外部現金流");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全完成內部換匯");
      return false;
    }
  }

  function addSecurityTransfer(input: SecurityAccountTransferInput) {
    try {
      const next = applySecurityAccountTransfer(state, input);
      if (!onChange(next)) return false;
      toast.success("持股已在帳戶間移轉，未建立買賣或現金流");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全完成持股移轉");
      return false;
    }
  }

  function addManagedTrade(input: ManagedTradeInput) {
    try {
      const next = applyManagedTrade(state, input);
      if (!onChange(next)) return false;
      toast.success(input.type === "buy" ? "買進已記錄並更新持股" : "賣出已記錄並更新持股");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全套用交易");
      return false;
    }
  }

  function addOpeningPosition(input: NewPositionBuyInput) {
    try {
      const next = applyOpeningBuy(state, input);
      if (!onChange(next)) return false;
      toast.success(`${input.position.symbol.toUpperCase()} 已建立並完成首次買進`);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全建立新持股");
      return false;
    }
  }

  function addCorporateAction(input: ShareAdjustmentInput) {
    try {
      const next = applyShareAdjustment(state, input);
      if (!onChange(next)) return false;
      toast.success("股數調整已記錄並更新持股");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全套用股數調整");
      return false;
    }
  }

  const realizedPnlTwd = useMemo(
    () => realizedManagedTradePnlTwd(state.activities),
    [state.activities]
  );

  function updateBoundary(activity: PortfolioActivity) {
    const saved = onChange({
      ...state,
      activities: state.activities.map((item) => item.id === activity.id ? activity : item)
    });
    if (!saved) return false;
    toast.success("TWR 邊界已更新");
    return true;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-2xl border border-black/6 bg-white/70 p-1 dark:border-white/8 dark:bg-white/4">
            {[
              ["all", "全部"],
              ["cash", "現金流/轉帳/換匯"],
              ["trade", "交易/持股異動"],
              ["income", "股息/費用"]
            ].map(([key, label]) => (
              <button key={key} onClick={() => setFilter(key as typeof filter)} className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition ${filter === key ? "bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]" : "pp-readable-muted"}`}>
                {label}
              </button>
            ))}
          </div>
          {accounts.length > 1 ? <select className="field min-w-[160px]" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}>
            <option value="all">全部帳戶</option>
            {accounts.map((name) => <option key={name} value={name}>{name}</option>)}
          </select> : null}
        </div>

        <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto" data-testid="ledger-record-actions">
          <Modal title="新增交易／現金流" open={newRecordOpen} onOpenChange={next=>{setNewRecordOpen(next);if(!next)onNewRecordConsumed?.();}} trigger={<Button className="w-full"><Plus size={16} />新增紀錄</Button>}>
            <ActivityForm state={state} onSaveCash={addCashActivity} onSaveHistoricalCash={addHistoricalCashActivity} onSaveTransfer={addCashTransfer} onSaveTrade={addManagedTrade} onSaveCorporateAction={addCorporateAction} />
          </Modal>
          <details className="rounded-xl border border-current/10 px-3" data-testid="ledger-special-actions">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">其他記帳方式</summary>
            <div className="grid grid-cols-2 gap-2 pb-3">
          <Modal title="補登歷史買賣" trigger={<GhostButton><ReceiptText size={16} />補歷史買賣</GhostButton>}>
            <HistoricalTradeForm state={state} onSave={addHistoricalTrade} />
          </Modal>
          <Modal title="首次買進新標的" trigger={<GhostButton><Plus size={16} />首次買進</GhostButton>}>
            <OpeningBuyForm state={state} onSave={addOpeningPosition} />
          </Modal>
          <Modal title="內部換匯" trigger={<GhostButton><ArrowRightLeft size={16} />換匯</GhostButton>}>
            <FxConversionForm state={state} onSave={addCashFxConversion} />
          </Modal>
          <Modal title="持股帳戶移轉" trigger={<GhostButton><ArrowRightLeft size={16} />移轉持股</GhostButton>}>
            <SecurityTransferForm state={state} onSave={addSecurityTransfer} />
          </Modal>

            </div>
            <p className="pb-3 text-xs pp-readable-muted">日常成交可由資產頁買進／賣出；歷史補登不改動目前庫存。首次買進、換匯及移轉仍可在此操作。</p>
          </details>
        </div>
      </div>

      <SettlementReconciliation state={state} onChange={onChange}/>
      <HistoricalTradeReconciliation state={state}/>
      <DecisionReview state={state}/>

      {state.activities.some((activity) => activity.inventoryImpact?.kind === "trade" && activity.type === "sell") ? (
        <div className="rounded-2xl border border-black/6 bg-[#edf2ee] px-4 py-3 text-sm dark:border-white/8 dark:bg-[#17201b]">
          <span className="pp-readable-muted">持股連動交易累積已實現損益：</span>
          <strong className="ml-2 tabular-nums">{money(realizedPnlTwd)}</strong>
          <span className="ml-2 text-xs pp-readable-muted">（平均成本法，依各筆交易保存的歷史 FX 換算）</span>
        </div>
      ) : null}

      <div className="grid gap-3">
        {activities.map((activity) => {
          const Icon = icons[activity.type];
          const twd = activityAmountTwd(activity);
          const external = isExternalActivityType(activity.type);
          const transfer = isCashTransferActivityType(activity.type);
          const fxConversion = isCashFxActivityType(activity.type);
          const positionTransfer = isPositionTransferActivityType(activity.type);
          const trade = isTradeActivityType(activity.type);
          const corporate = activity.type === "corporate_action";
          const historicalTrade = activity.historicalTrade?.mode === "ledger_only";
          const ledgerOnlyCash =
            (activity.type === "deposit" ||
              activity.type === "withdrawal" ||
              activity.type === "dividend" ||
              activity.type === "fee") &&
            !activity.cashImpact;

          return (
            <Card key={activity.id}>
              <CardContent className="p-4 md:p-5">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-black/[.04] dark:bg-white/[.06]">
                    <Icon size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{labels[activity.type]}</p>
                      {!external && activity.symbol ? <span className="text-xs pp-readable-muted">{activity.symbol}</span> : null}
                      <Badge>{accountName(activity.account)}</Badge>
                      {external ? <Badge tone="good">外部現金流</Badge> : (transfer || fxConversion || positionTransfer) ? <Badge>內部資產搬移</Badge> : <Badge>內部紀錄</Badge>}
                      {activity.inventoryImpact ? <Badge tone="good">已套用持股</Badge> : null}
                      {activity.cashImpact ? <Badge tone="good">已連動現金</Badge> : null}
                      {activity.settlement ? <Badge>{activity.settlement.status==="untracked"?"僅股票記帳":settledTaiwanTradeIds(state.activities).has(activity.id)?"已交割":"待交割"}</Badge> : null}
                      {historicalTrade ? <Badge tone="warn">歷史買賣・Ledger-only</Badge> : null}
                      {activity.historicalTrade?.importSource === "csv" ? <Badge>CSV 匯入</Badge> : null}
                      {ledgerOnlyCash ? <Badge tone="warn">Ledger-only・未改目前現金</Badge> : null}
                      {activity.cashTransferImpact ? <Badge tone="good">雙帳戶原子更新</Badge> : null}
                      {activity.cashFxImpact ? <Badge tone="good">跨幣別原子更新</Badge> : null}
                      {activity.positionTransferImpact ? <Badge tone="good">雙持股原子更新</Badge> : null}
                      {external ? (activity.preFlowValueTwd !== undefined ? (
                        <Badge tone="good">
                          {activity.preFlowValueSource === "system_current_state"
                            ? "TWR 邊界・系統"
                            : activity.preFlowValueSource === "manual"
                              ? "TWR 邊界・手動"
                              : "TWR 邊界已記"}
                        </Badge>
                      ) : <Badge tone="warn">缺 TWR 邊界</Badge>) : null}
                    </div>
                    <p className="mt-1 text-xs pp-readable-muted">{activity.date}{activity.time ? ` · ${activity.time}` : ""}</p>
                    <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      {corporate ? (
                        <p className="text-sm font-semibold">非現金股數調整</p>
                      ) : positionTransfer && activity.positionTransferImpact ? (
                        <p className="text-lg font-semibold tabular-nums">
                          {activity.symbol} · {activity.positionTransferImpact.quantity.toLocaleString()} 股
                        </p>
                      ) : fxConversion && activity.cashFxImpact ? (
                        <p className="text-lg font-semibold tabular-nums">
                          {activity.cashFxImpact.fromBefore.currency} {activity.cashFxImpact.fromAmount.toLocaleString()} → {activity.cashFxImpact.toBefore.currency} {activity.cashFxImpact.toAmount.toLocaleString()}
                        </p>
                      ) : (
                        <>
                          <p className="text-lg font-semibold tabular-nums">{activity.currency} {activity.amount.toLocaleString()}</p>
                          {activity.currency === "USD" ? <span className="text-xs pp-readable-muted">≈ {money(twd)}</span> : null}
                        </>
                      )}
                    </div>
                    {trade && (activity.quantity > 0 || activity.price > 0) ? <p className="mt-2 text-xs pp-readable-muted">數量 {activity.quantity || "—"} · 成交價 {activity.price || "—"}</p> : null}
                    {activity.inventoryImpact?.kind === "trade" ? (
                      <p className="mt-1 text-xs pp-readable-muted">
                        手續費 {activity.currency} {activity.inventoryImpact.fee.toLocaleString()} · 交易稅 {activity.currency} {activity.inventoryImpact.tax.toLocaleString()}
                        {activity.type === "sell" ? ` · 已實現損益 ${activity.currency} ${activity.inventoryImpact.realizedPnl.toLocaleString()}` : ""}
                      </p>
                    ) : null}
                    {activity.historicalTrade ? (
                      <div className="mt-1 text-xs leading-5 pp-readable-muted">
                        <p>手續費 {activity.currency} {activity.historicalTrade.fee.toLocaleString()} · 交易稅 {activity.currency} {activity.historicalTrade.tax.toLocaleString()}</p>
                        <p className="pp-readable-muted">
                          {activity.type === "buy" ? "歷史總成本" : "歷史淨收入"}已保存；未反推 realized P/L，也未修改目前持股或現金。
                        </p>
                      </div>
                    ) : null}
                    {activity.inventoryImpact?.kind === "corporate_action" ? (
                      <p className="mt-2 text-xs pp-readable-muted">
                        股數倍率 ×{activity.inventoryImpact.ratio.toLocaleString()} · 股數 {activity.inventoryImpact.before.quantity.toLocaleString()} → {activity.inventoryImpact.after.quantity.toLocaleString()} · 平均成本 {activity.inventoryImpact.before.averageCost.toLocaleString()} → {activity.inventoryImpact.after.averageCost.toLocaleString()}
                      </p>
                    ) : null}
                    {activity.settlement&&<p className="text-xs pp-readable-muted">{activity.settlement.status==="untracked"?"成交款（未追蹤銀行）":settledTaiwanTradeIds(state.activities).has(activity.id)?"成交交割款":"待交割"}{activity.settlement.deltaTwd<0?"應付":"應收"} TWD {Math.abs(activity.settlement.deltaTwd).toLocaleString("zh-TW")} · 成交紀錄與銀行款項分開</p>}
                    {activity.settlementBatch&&<p className="text-xs pp-readable-muted">已核銷 {activity.settlementBatch.tradeIds.length} 筆成交 · 淨額 TWD {activity.settlementBatch.netTwd.toLocaleString("zh-TW")} · 非外部入出金</p>}
                    {activity.cashImpact ? (
                      <p className="mt-1 text-xs pp-readable-muted">
                        {accountName(activity.cashImpact.before.account)} · 現金 {activity.cashImpact.delta > 0 ? "+" : ""}{activity.cashImpact.delta.toLocaleString()} · {activity.cashImpact.before.price.toLocaleString()} → {(activity.cashImpact.after?.price ?? 0).toLocaleString()}
                      </p>
                    ) : null}
                    {activity.cashTransferImpact ? (
                      <div className="mt-1 text-xs leading-5 pp-readable-muted">
                        <p>{accountName(activity.cashTransferImpact.fromBefore.account)} · {activity.currency} {activity.cashTransferImpact.fromBefore.price.toLocaleString()} → {activity.cashTransferImpact.fromAfter.price.toLocaleString()}</p>
                        <p>{accountName(activity.cashTransferImpact.toBefore.account)} · {activity.currency} {activity.cashTransferImpact.toBefore.price.toLocaleString()} → {activity.cashTransferImpact.toAfter.price.toLocaleString()}</p>
                        <p className="pp-readable-muted">內部轉帳不計入淨投入，也不建立 TWR 外部現金流邊界。</p>
                      </div>
                    ) : null}
                    {activity.cashFxImpact ? (
                      <div className="mt-1 text-xs leading-5 pp-readable-muted">
                        <p>{accountName(activity.cashFxImpact.fromBefore.account)} · {activity.cashFxImpact.fromBefore.currency} {activity.cashFxImpact.fromBefore.price.toLocaleString()} → {activity.cashFxImpact.fromAfter.price.toLocaleString()}</p>
                        <p>{accountName(activity.cashFxImpact.toBefore.account)} · {activity.cashFxImpact.toBefore.currency} {activity.cashFxImpact.toBefore.price.toLocaleString()} → {activity.cashFxImpact.toAfter.price.toLocaleString()}</p>
                        <p>成交 TWD/USD {activity.cashFxImpact.executionTwdPerUsd.toFixed(4)} · 當時估值匯率 {activity.cashFxImpact.valuationTwdPerUsd.toFixed(4)}</p>
                        <p className="pp-readable-muted">內部換匯不計入淨投入，也不建立 TWR 外部現金流邊界；轉出與實收金額直接保存，不猜 spread 或費用。</p>
                      </div>
                    ) : null}
                    {activity.positionTransferImpact ? (
                      <div className="mt-1 text-xs leading-5 pp-readable-muted">
                        <p>{accountName(activity.positionTransferImpact.sourceBefore.account)} · 股數 {activity.positionTransferImpact.sourceBefore.quantity.toLocaleString()} → {(activity.positionTransferImpact.sourceAfter?.quantity ?? 0).toLocaleString()}</p>
                        <p>{accountName(activity.positionTransferImpact.destinationAfter.account)} · 股數 {(activity.positionTransferImpact.destinationBefore?.quantity ?? 0).toLocaleString()} → {activity.positionTransferImpact.destinationAfter.quantity.toLocaleString()}</p>
                        <p>移轉成本基礎 {activity.currency} {(activity.positionTransferImpact.quantity * activity.positionTransferImpact.sourceBefore.averageCost).toLocaleString()} · 目的平均成本 {activity.positionTransferImpact.destinationAfter.averageCost.toLocaleString()}</p>
                        <p className="pp-readable-muted">持股移轉不視為買賣，不產生現金流或已實現損益；總成本基礎與總市值必須守恆。</p>
                      </div>
                    ) : null}
                    {external && activity.preFlowValueTwd !== undefined ? (
                      <p className="mt-2 text-xs pp-readable-muted">
                        現金流前淨值：{money(activity.preFlowValueTwd)}
                        {activity.preFlowValueSource === "system_current_state"
                          ? " · 系統於事件寫入前擷取"
                          : activity.preFlowValueSource === "manual"
                            ? " · 手動輸入"
                            : ""}
                      </p>
                    ) : null}
                    {activity.note ? <p className="mt-2 text-sm leading-6 text-black/55 dark:text-white/55">{activity.note}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    {canCorrectManualHistory(state,activity)?<Modal title="更正歷史補登" trigger={<GhostButton className="h-11 min-h-11 w-11 px-0" aria-label="更正歷史補登"><Pencil size={15}/></GhostButton>}><HistoricalTradeCorrectionForm state={state} activity={activity} onChange={onChange}/></Modal>:null}
                    {canOfferTradeCorrection(state,activity)?<Modal title="更正交易" trigger={<GhostButton className="h-11 min-h-11 w-11 px-0" aria-label="更正交易"><Pencil size={15}/></GhostButton>}><TradeCorrectionForm state={state} activity={activity} onChange={onChange}/></Modal>:null}
                    {external ? (
                      <Modal
                        title={activity.preFlowValueTwd === undefined ? "補 TWR 邊界" : "修改 TWR 邊界"}
                        trigger={<GhostButton className="h-10 min-h-10 w-10 px-0" aria-label={activity.preFlowValueTwd === undefined ? "補 TWR 邊界" : "修改 TWR 邊界"}><Pencil size={15} /></GhostButton>}
                      >
                        <BoundaryForm activity={activity} onSave={updateBoundary} />
                      </Modal>
                    ) : null}
                    <GhostButton
                      className="h-10 min-h-10 w-10 px-0"
                      aria-label="刪除紀錄"
                      onClick={() => {
                        if (activity.positionTransferImpact) {
                          if (!window.confirm("這筆持股移轉已同時更新來源與目的帳戶。刪除時會嘗試精確還原雙方庫存；若任一部位已有後續交易、股數調整、其他移轉或手動校正，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertSecurityAccountTransfer(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("持股移轉已刪除，來源與目的庫存已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾持股移轉");
                          }
                          return;
                        }

                        if (activity.inventoryImpact?.kind === "corporate_action") {
                          if (!window.confirm("這筆股數調整已套用到持股。刪除時會嘗試精確還原事件前庫存；若後續交易或手動修改使資料不一致，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertCorporateAction(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("股數調整已刪除，持股已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾股數調整");
                          }
                          return;
                        }

                        if(activity.type==="settlement"){
                          if(!window.confirm("撤銷這筆交割核銷？成交紀錄將重新列為待交割。"))return;
                          try{if(onChange(revertTaiwanSettlement(state,activity.id)))toast.success("交割核銷已撤銷");}catch(error){toast.error(error instanceof Error?error.message:"無法安全撤銷交割");}
                          return;
                        }

                        if (activity.inventoryImpact?.kind === "trade") {
                          if (!window.confirm("這筆交易已套用到持股。刪除時系統會嘗試精確還原交易前庫存；若後續交易或手動修改使資料不再一致，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertManagedTrade(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("交易已刪除，持股已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾交易");
                          }
                          return;
                        }

                        if (activity.cashFxImpact) {
                          if (!window.confirm("這筆內部換匯已同時更新 TWD／USD 現金帳戶。刪除時會嘗試精確還原雙方餘額；若任一帳戶已有後續事件或手動校正，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertCashFxConversion(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("內部換匯已刪除，兩邊現金餘額已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾內部換匯");
                          }
                          return;
                        }

                        if (activity.cashTransferImpact) {
                          if (!window.confirm("這筆內部轉帳已同時更新兩個現金帳戶。刪除時會嘗試精確還原雙方餘額；若任一帳戶已有後續事件或手動校正，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertCashTransfer(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("內部轉帳已刪除，兩邊現金餘額已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾內部轉帳");
                          }
                          return;
                        }

                        if (activity.cashImpact) {
                          if (!window.confirm("這筆紀錄已連動現金帳戶。刪除時會嘗試精確還原現金餘額；若後續事件或手動修改使資料不一致，系統會拒絕回滾。確定繼續？")) return;
                          try {
                            const next = revertCashLinkedActivity(state, activity.id);
                            if (!onChange(next)) return;
                            toast.success("紀錄已刪除，現金餘額已還原");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "無法安全回滾現金事件");
                          }
                          return;
                        }

                        if (ledgerOnlyCash) {
                          if (!window.confirm("這筆是 Ledger-only 歷史／舊資料，未修改目前現金餘額。刪除只會移除帳務與績效紀錄，確定繼續？")) return;
                          if (!onChange({ ...state, activities: state.activities.filter((item) => item.id !== activity.id) })) return;
                          toast.success("歷史帳務紀錄已刪除，目前現金餘額未變動");
                          return;
                        }

                        if (historicalTrade) {
                          if (!window.confirm("這筆是 Ledger-only 歷史買賣，未修改目前持股或現金。刪除只會移除交易日誌與成本透明化紀錄，確定繼續？")) return;
                          if (!onChange({ ...state, activities: state.activities.filter((item) => item.id !== activity.id) })) return;
                          toast.success("歷史買賣紀錄已刪除，目前持股與現金未變動");
                          return;
                        }

                        if (!window.confirm("刪除這筆舊版交易紀錄？")) return;
                        if (!onChange({ ...state, activities: state.activities.filter((item) => item.id !== activity.id) })) return;
                        toast.success("紀錄已刪除");
                      }}
                    >
                      <Trash2 size={15} />
                    </GhostButton>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {!activities.length ? (
        <div className="py-14 text-center">
          <p className="text-sm pp-readable-muted">
            {state.activities.length ? "目前沒有符合篩選條件的交易／現金流／轉帳／換匯／持股移轉紀錄。" : "目前尚未記錄任何交易／現金流／轉帳／換匯／持股移轉。"}
          </p>
          {state.activities.length && (filter !== "all" || accountFilter !== "all") ? (
            <GhostButton className="mt-4" onClick={() => { setFilter("all"); setAccountFilter("all"); }}>
              清除篩選
            </GhostButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
