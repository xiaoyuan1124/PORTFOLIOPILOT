import type { TwPriceHistorySeries } from "./price-history-data";

type Market = TwPriceHistorySeries["market"];
type Identity = { market: Market; symbol: string };
export type AdjustmentEvent = Identity & {
  effectiveDate: string;
  sourceUrl: string;
  // Public exchange reference, or confirmed share split ratio (new/old).
  // Never infer either value from a large price move.
} & (
  { kind: "exchange_reference"; previousClose: number; referencePrice: number }
  | { kind: "split"; shareRatio: number }
);
export type AdjustmentCoverage = Identity & {
  from: string;
  through: string;
  // Caller must explicitly establish exhaustive coverage of both event classes.
  verifiedComplete: boolean;
  events: readonly AdjustmentEvent[];
};
export type AdjustedResearchHistory = {
  basis: "reference_adjusted_research";
  raw: TwPriceHistorySeries;
  points: TwPriceHistorySeries["points"];
  // Adjusted price-only OHLC; raw volume remains separate and must not feed
  // volume-based indicators or executable backtests with these prices.
  candles: [string, number, number, number, number][];
  appliedEvents: AdjustmentEvent[];
  asOf: string;
};
const dateValid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const positive = (n: number) => Number.isFinite(n) && n > 0;
function officialUrl(event: AdjustmentEvent) {
  try {
    const u = new URL(event.sourceUrl);
    const host = u.hostname.toLowerCase();
    const domain = event.market === "TWSE" ? "twse.com.tw" : "tpex.org.tw";
    return u.protocol === "https:" && !u.username && !u.password &&
      (host === domain || host.endsWith("." + domain) || host === "mops.twse.com.tw");
  } catch { return false; }
}

/** Research-only back-adjustment to a specified known-as-of date.
 *  It is not a cash dividend total-return series or an execution price.
 *  No adjustment is returned when coverage or event identity is uncertain.
 */
export function buildAdjustedResearchHistory(
  raw: TwPriceHistorySeries, coverage: AdjustmentCoverage, asOf: string
): AdjustedResearchHistory {
  const points = raw.points.filter(p => p[0] <= asOf);
  const first = points[0]?.[0], last = points.at(-1)?.[0];
  if (!first || !last || !dateValid(asOf) || last !== asOf ||
      coverage.market !== raw.market || coverage.symbol !== raw.symbol ||
      !coverage.verifiedComplete || !dateValid(coverage.from) ||
      !dateValid(coverage.through) || coverage.from > first || coverage.through < asOf) {
    throw new Error("還原權息資料覆蓋不足或日期不一致");
  }
  if (points.some((p,i) => !dateValid(p[0]) || !positive(p[1]) ||
      (i > 0 && points[i-1][0] >= p[0]))) throw new Error("原始行情不一致");
  const eventDates = new Set<string>();
  const events: {event: AdjustmentEvent; factor: number}[] = [];
  for (const event of coverage.events) {
    if (event.market !== raw.market || event.symbol !== raw.symbol ||
        !dateValid(event.effectiveDate) || !officialUrl(event)) throw new Error("權息事件來源或標的不一致");
    if (event.effectiveDate <= first || event.effectiveDate > asOf) continue;
    if (eventDates.has(event.effectiveDate)) throw new Error("同日權息事件須先合併核實");
    eventDates.add(event.effectiveDate);
    const previous = points.filter(p => p[0] < event.effectiveDate).at(-1);
    const session = points.find(p => p[0] === event.effectiveDate);
    if (!previous || !session || !raw.tradingDates ||
        !raw.tradingDates.includes(previous[0]) || !raw.tradingDates.includes(event.effectiveDate) ||
        raw.tradingDates.some(d => d > previous[0] && d < event.effectiveDate)) {
      throw new Error("權息事件前後缺少可核對行情");
    }
    let factor: number;
    if (event.kind === "exchange_reference") {
      if (!positive(event.previousClose) || !positive(event.referencePrice) ||
          Math.abs(previous[1] - event.previousClose) > 1e-8) throw new Error("除權息前收盤價與官方資料不符");
      factor = event.referencePrice / event.previousClose;
    } else if (event.kind === "split") {
      if (!positive(event.shareRatio) || event.shareRatio === 1) throw new Error("股票分割比例無效");
      factor = 1 / event.shareRatio;
    } else { throw new Error("不支援的權息事件"); }
    if (!positive(factor)) throw new Error("還原因子無效");
    events.push({event, factor});
  }
  events.sort((a,b) => a.event.effectiveDate.localeCompare(b.event.effectiveDate));
  const factorFor = (d: string) => events.reduce((f,e) => d < e.event.effectiveDate ? f * e.factor : f, 1);
  const adjust = (d: string, price: number) => {
    const adjusted = price * factorFor(d);
    if (!positive(adjusted)) throw new Error("還原價格無效");
    return adjusted;
  };
  const rawCloses = new Map(points);
  return {
    basis: "reference_adjusted_research", raw, asOf,
    points: points.map(([d,c]) => [d,adjust(d,c)]),
    candles: (raw.candles ?? []).filter(c => c[0] <= asOf && rawCloses.get(c[0]) === c[4])
      .map(([d,o,h,l,c]) => [d,adjust(d,o),adjust(d,h),adjust(d,l),adjust(d,c)]),
    appliedEvents: events.map(e => e.event)
  };
}
