import type { StrategyLabState } from "./strategy-lab";
import type { PersonalStrategy, PersonalStrategyRevision } from "./personal-strategy-schema";

import type { PersonalPlanRecord } from "./personal-plan-record-schema";

export type Market = "TW" | "US";
export type AssetType = "stock" | "etf" | "cash";
export type Currency = "TWD" | "USD";
export type ActivityType = "deposit" | "withdrawal" | "buy" | "sell" | "dividend" | "fee" | "transfer" | "fx_conversion" | "position_transfer" | "corporate_action" | "settlement";
export type PriceSource = "manual" | "TWSE" | "TPEx";
export type EtfCompositionSourceType = "user_import" | "official_issuer" | "official_exchange";
export type DataMode = "personal" | "demo";

export interface Holding {
  id: string;
  symbol: string;
  name: string;
  market: Market;
  type: AssetType;
  quantity: number;
  price: number;
  averageCost: number;
  currency: Currency;
  sector: string;
  account?: string;
  priceSource?: PriceSource;
  priceAsOf?: string;
}

export interface EtfConstituent {
  market: Market;
  symbol: string;
  name: string;
  weightPct: number;
  sector: string;
}

export interface EtfComposition {
  id: string;
  etfMarket: Market;
  etfSymbol: string;
  etfName: string;
  asOf: string;
  sourceName: string;
  sourceUrl: string;
  sourceType: EtfCompositionSourceType;
  constituents: EtfConstituent[];
}

export interface ResearchStock {
  symbol: string;
  name: string;
  sector: string;
  revenueYoY: [number, number, number];
  grossMargin: [number, number, number];
  foreign10d: number;
  trust10d: number;
  pe: number;
  pb: number;
  statusNote: string;
}

export interface WatchlistItem {
  id: string;
  market: "TW";
  venue: "TWSE" | "TPEx";
  symbol: string;
  name: string;
  type: Exclude<AssetType, "cash">;
  industry: string;
  addedAt: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  symbol: string;
  title: string;
  thesis: string;
  invalidation: string;
}

export type InventoryImpact =
  | {
      kind: "trade";
      holdingId: string;
      before: Holding | null;
      after: Holding | null;
      fee: number;
      tax: number;
      realizedPnl: number;
      method: "average_cost";
    }
  | {
      kind: "corporate_action";
      holdingId: string;
      before: Holding;
      after: Holding;
      action: "share_adjustment";
      ratio: number;
    };

export interface CashImpact {
  cashHoldingId: string;
  before: Holding;
  after: Holding;
  delta: number;
  reason: "trade" | "deposit" | "withdrawal" | "dividend" | "fee";
}

export interface CashTransferImpact {
  fromCashHoldingId: string;
  toCashHoldingId: string;
  fromBefore: Holding;
  fromAfter: Holding;
  toBefore: Holding;
  toAfter: Holding;
  amount: number;
}

export interface CashFxImpact {
  fromCashHoldingId: string;
  toCashHoldingId: string;
  fromBefore: Holding;
  fromAfter: Holding;
  toBefore: Holding;
  toAfter: Holding;
  fromAmount: number;
  toAmount: number;
  executionTwdPerUsd: number;
  valuationTwdPerUsd: number;
}

export interface PositionTransferImpact {
  sourceHoldingId: string;
  destinationHoldingId: string;
  sourceBefore: Holding;
  sourceAfter: Holding | null;
  destinationBefore: Holding | null;
  destinationAfter: Holding;
  quantity: number;
}

export interface HistoricalTradeMeta {
  mode: "ledger_only";
  market: Market;
  fee: number;
  tax: number;
  importSource?: "csv";
  importFingerprint?: string;
  importBatchId?: string;
  importFileName?: string;
}

export interface PortfolioActivity {
  id: string;
  date: string;
  time?: string;
  type: ActivityType;
  symbol: string;
  amount: number;
  currency: Currency;
  fxRate: number;
  quantity: number;
  price: number;
  note: string;
  account?: string;
  preFlowValueTwd?: number;
  preFlowValueSource?: "system_current_state" | "manual";
  inventoryImpact?: InventoryImpact;
  cashImpact?: CashImpact;
  /** Execution recorded; bank settlement is not inferred from the date. */
  settlement?: { status: "pending" | "untracked"; market: "TW"; deltaTwd: number };
  /** Confirmed internal bank settlement; execution records stay immutable. */
  settlementBatch?: { tradeIds: string[]; netTwd: number; cash?: {cashHoldingId:string;before:Holding;after:Holding} };
  cashTransferImpact?: CashTransferImpact;
  cashFxImpact?: CashFxImpact;
  positionTransferImpact?: PositionTransferImpact;
  historicalTrade?: HistoricalTradeMeta;
}

export interface NetWorthSnapshot {
  date: string;
  origin?: "reconstructed";
  inventoryBasis?: "confirmed_inventory";
  priceDate?: string;
  inventoryKey?: string;
  provisional?: true;
  /** Net receivables less payables included in total and cost. */
  pendingSettlementTwd?: number;
  observed?: {total:number;cost:number;gain:number;usdTwd:number};
  total: number;
  cost: number;
  gain: number;
  usdTwd: number;
}

export interface AllocationTarget {
  key: string;
  label: string;
  targetPct: number;
}

export interface AppState {
  holdings: Holding[];
  etfCompositions: EtfComposition[];
  watchlist?: WatchlistItem[];
  strategyLab?: StrategyLabState;
  personalStrategy?: PersonalStrategy;
  personalStrategyRevisions?: PersonalStrategyRevision[];
  personalTradePlans?: PersonalPlanRecord[];
  journal: JournalEntry[];
  activities: PortfolioActivity[];
  snapshots: NetWorthSnapshot[];
  allocationTargets?: AllocationTarget[];
  usdTwd: number;
  dataMode?: DataMode;
}
