import type { TwQuoteCache } from "./market-data";
import type { TwPriceHistoryIndex } from "./price-history-data";
const markets = ["TWSE", "TPEx"] as const;
const validDate = (d: string | null | undefined): d is string =>
  typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const count = (n: number | undefined): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

export function summarizeMarketDataQuality(quotes: TwQuoteCache | null, history: TwPriceHistoryIndex | null, today: string) {
  const end = validDate(history?.endDate) && history.endDate <= today ? history.endDate : null;
  const start = validDate(history?.startDate) && end && history.startDate <= end ? history.startDate : null;
  const venues = markets.map(market => {
    const eligible = (quotes?.quotes ?? []).filter(q => q.market === market && q.close > 0 && Number.isFinite(q.close) && validDate(q.date) && q.date <= today);
    const date = eligible.map(q => q.date).sort().at(-1) ?? null;
    const stats = history?.markets[market];
    const points = stats && count(stats.points) ? stats.points : null;
    const candles = stats && count(stats.candles) && points !== null && stats.candles <= points ? stats.candles : null;
    return {
      market, date, quoteCount: new Set(eligible.filter(q => q.date === date).map(q => q.code.trim().toUpperCase())).size,
      points, candles,
      missing: points !== null && candles !== null ? points - candles : null,
      rate: points !== null && points > 0 && candles !== null ? candles / points : null,
      newerThanHistory: date !== null && end !== null && date > end
    };
  });
  const points = venues.every(v => v.points !== null) ? venues.reduce((n,v) => n + v.points!, 0) : null;
  const candles = venues.every(v => v.candles !== null) ? venues.reduce((n,v) => n + v.candles!, 0) : null;
  const rate = points !== null && points > 0 && candles !== null ? candles / points : null;
  const failed = history?.failed ?? null;
  const issues: string[] = [];
  if (!quotes) issues.push("無法讀取收盤行情");
  if (quotes?.offlineFallback) issues.push("收盤行情來自離線備援，非最新確認");
  if (history?.offlineFallback) issues.push("歷史行情來自離線備援，非最新確認");
  if (quotes && venues.some(v => !v.date)) issues.push("部分市場沒有有效收盤日期");
  if (venues[0].date && venues[1].date && venues[0].date !== venues[1].date) issues.push("上市與上櫃行情日期不同");
  if (!history || !start || !end) issues.push("歷史行情範圍未確認");
  if (venues.some(v => v.newerThanHistory)) issues.push("最新收盤行情尚未全部進入歷史庫");
  if (history && rate === null) issues.push("完整日 K 統計不足");
  if (failed?.length) issues.push("歷史資料仍有未解決請求");
  return {venues, start, end, points, candles, rate, missing: points !== null && candles !== null ? points - candles : null,
    failed, issues, quoteGeneratedAt: quotes?.generatedAt ?? null, historyGeneratedAt: history?.generatedAt ?? null};
}
