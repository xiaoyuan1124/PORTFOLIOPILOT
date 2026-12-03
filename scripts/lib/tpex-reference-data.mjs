import Papa from "papaparse";
import { validQuoteDate } from "./quote-data.mjs";

// Government open dataset 11633: TPEx next-session calculation results.
// This is a daily snapshot, NOT an exhaustive historical action feed.
export const TPEX_REFERENCE_SOURCE = Object.freeze({
  url: "https://www.tpex.org.tw/web/stock/exright/dailyquo/exDailyQ_result.php?l=zh-tw&o=data",
  dataset: "https://data.gov.tw/dataset/11633",
  license: "https://data.gov.tw/license"
});
function dateOf(value) {
  const m = String(value ?? "").trim().match(/^(\d{3,4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
  if (!m) throw new Error("Invalid effective date");
  const d = String(Number(m[1]) + (m[1].length === 3 ? 1911 : 0)) + "-" +
    m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
  if (!validQuoteDate(d)) throw new Error("Invalid effective date");
  return d;
}
function priceOf(value) {
  const v = String(value ?? "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v)) throw new Error("Invalid reference price");
  const n = Number(v.replaceAll(",", ""));
  if (!Number.isFinite(n) || n <= 0) throw new Error("Invalid reference price");
  return n;
}
export function parseTpexReferenceCsv(csv) {
  const parsed = Papa.parse(csv.replace(/^\uFEFF/, ""), {skipEmptyLines:"greedy"});
  if (parsed.errors.length) throw new Error("Malformed reference CSV");
  const [header, ...rows] = parsed.data;
  if (!Array.isArray(header)) throw new Error("Missing reference CSV header");
  const keys = ["除權息日期","代號","除權息前收盤價","除權息參考價"];
  const ix = keys.map(key => header.findIndex(x => x.trim() === key));
  if (ix.some(i => i < 0) || keys.some(key => header.filter(x => x.trim() === key).length !== 1)) {
    throw new Error("Unknown reference CSV schema");
  }
  const events = new Map();
  for (const row of rows) {
    if (row.length !== header.length) throw new Error("Incomplete reference CSV row");
    const symbol = row[ix[1]].trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(symbol)) throw new Error("Invalid security symbol");
    const event = { market:"TPEx", symbol, effectiveDate:dateOf(row[ix[0]]),
      kind:"exchange_reference", previousClose:priceOf(row[ix[2]]), referencePrice:priceOf(row[ix[3]]),
      sourceUrl:TPEX_REFERENCE_SOURCE.url };
    const key = symbol + ":" + event.effectiveDate;
    if (events.has(key) && JSON.stringify(events.get(key)) !== JSON.stringify(event)) throw new Error("Conflicting reference rows");
    events.set(key, event);
  }
  return {events:[...events.values()].sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate)||a.symbol.localeCompare(b.symbol)),
    verifiedComplete:false, scope:"daily_snapshot_only", source:TPEX_REFERENCE_SOURCE};
}
