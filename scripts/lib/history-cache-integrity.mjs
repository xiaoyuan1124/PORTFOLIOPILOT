import { readFile } from "node:fs/promises";
import { PRICE_HISTORY_VERSION, bucketPrefix } from "./price-history.mjs";
import { validQuoteDate } from "./quote-data.mjs";

// Only a genuinely absent optional file may use a fallback. Corruption or
// permission errors must abort before an official history bucket is rewritten.
export async function readHistoryJson(path, { optional = false } = {}) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (optional && error?.code === "ENOENT") return null;
    throw new Error(`Cannot read history cache ${path}: ${error.message}`, { cause: error });
  }
}

export function assertHistoryBucket(bucket, market, prefix, path) {
  const valid = bucket && bucket.version === PRICE_HISTORY_VERSION &&
    bucket.market === market && bucket.prefix === prefix &&
    bucket.securities && typeof bucket.securities === "object" &&
    !Array.isArray(bucket.securities);
  if (!valid) throw new Error(`Invalid history bucket identity or structure: ${path}`);
  for (const [code, series] of Object.entries(bucket.securities)) {
    if (bucketPrefix(code) !== prefix || !series || !Array.isArray(series.points) ||
      series.points.some(p => !Array.isArray(p) || p.length !== 2 ||
        typeof p[0] !== "string" || !validQuoteDate(p[0]) ||
        typeof p[1] !== "number" || !Number.isFinite(p[1]) || p[1] <= 0) ||
      (series.candles != null && !Array.isArray(series.candles))) {
      throw new Error(`Invalid history series: ${path} / ${code}`);
    }
    const closes = new Map();
    for (const [date, close] of series.points) {
      if (closes.has(date) && closes.get(date) !== close) {
        throw new Error(`Conflicting historical close: ${path} / ${code} / ${date}`);
      }
      closes.set(date, close);
    }
  }
  return bucket;
}

// A verified session survives benchmark refreshes and includes newly
// accepted history responses, even if neither current quotes nor the
// previous benchmark cache knew about it.
export function historyCalendar(previous, observed, accepted, cutoff, end) {
  return [...new Set([...previous, ...observed, ...accepted])]
    .filter(d => typeof d === "string" && validQuoteDate(d) && d >= cutoff && d <= end)
    .sort();
}
