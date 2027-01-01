import type { HoldingLookupCandidate } from "./holding-autofill";
import type { WatchlistItem } from "./types";

export function watchlistKey(item: Pick<WatchlistItem, "venue" | "symbol">) {
  return `${item.venue}:${item.symbol.trim().toUpperCase()}`;
}

/** Watchlist identity is metadata only; candidate scan rows need not invent a price/date. */
export type WatchlistCandidate = Pick<HoldingLookupCandidate, "code" | "name" | "venue" | "type" | "industry">;

export function watchlistItemFromCandidate<T extends WatchlistCandidate>(
  candidate: T,
  addedAt: string
): WatchlistItem {
  return {
    id: `watch-${candidate.venue}-${candidate.code.trim().toUpperCase()}`,
    market: "TW",
    venue: candidate.venue,
    symbol: candidate.code.trim().toUpperCase(),
    name: candidate.name.trim(),
    type: candidate.type,
    industry: candidate.industry.trim() || "未分類",
    addedAt
  };
}

export function addToWatchlist<T extends WatchlistCandidate>(
  current: WatchlistItem[],
  candidate: T,
  addedAt: string
) {
  const item = watchlistItemFromCandidate(candidate, addedAt);
  if (current.some((existing) => watchlistKey(existing) === watchlistKey(item))) {
    return current;
  }
  return [...current, item];
}

export function removeFromWatchlist(current: WatchlistItem[], item: Pick<WatchlistItem, "venue" | "symbol">) {
  const key = watchlistKey(item);
  return current.filter((existing) => watchlistKey(existing) !== key);
}

export function watchlistContains(current: WatchlistItem[], item: Pick<WatchlistItem, "venue" | "symbol">) {
  const key = watchlistKey(item);
  return current.some((existing) => watchlistKey(existing) === key);
}

/** Strategy thresholds are optional research settings, not another stock catalogue.
 * Existing targets remain independent when the user removes a favourite. */
export function availableStrategyWatchStocks(
  current: readonly WatchlistItem[],
  targets: readonly Pick<WatchlistItem,"venue"|"symbol">[]
) {
  const excluded = new Set(targets.map(watchlistKey));
  const seen = new Set<string>();
  return current.filter(item => {
    const key = watchlistKey(item);
    if (item.type !== "stock" || !/^[A-Z0-9]{4,10}$/.test(item.symbol.trim().toUpperCase()) || excluded.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
