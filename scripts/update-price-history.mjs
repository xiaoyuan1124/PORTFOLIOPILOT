import {planHistoryBackfill} from "./lib/history-repair.mjs";
import { readHistoryJson, assertHistoryBucket, historyCalendar } from "./lib/history-cache-integrity.mjs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isTpexWarrantCode, parseTwseMiIndexPayload } from "./lib/quote-data.mjs";
import {
  DEFAULT_HISTORY_CALENDAR_DAYS,
  PRICE_HISTORY_UNIVERSE_VERSION,
  bucketFileName,
  bucketPrefix,
  calendarDateAdd,
  historyBucketStats,
  historyBucketCandleCount,
  isPossibleMarketClosure,
  mapWithConcurrency,
  mergeHistoryBucket,
  needsPriceHistoryRefresh,
  parseTpexDailyQuotesPayload,
  parseDailyCandles,
  matchesHistorySession,
  toRocDate,
  weekdayDates
} from "./lib/price-history.mjs";

const OUTPUT_DIR = "public/data/tw-price-history";
const INDEX_PATH = join(OUTPUT_DIR, "index.json");
const HISTORY_DAYS = Number(process.env.PRICE_HISTORY_CALENDAR_DAYS || DEFAULT_HISTORY_CALENDAR_DAYS);
const TWSE_MIN_ROWS = 500;
const TPEX_MIN_ROWS = 300;
const REPAIR_LIMIT = Number(process.env.PRICE_HISTORY_REPAIR_LIMIT ?? 8);
const FETCH_TIMEOUT_MS = 12_000;
const FETCH_ATTEMPTS = 3;
const TWSE_DATE_CONCURRENCY = 1;
const TPEX_DATE_CONCURRENCY = 3;
const TWSE_PACING_MS = 900;
const TPEX_PACING_MS = 100;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetry(label, task, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      const delayMs = 1000 * attempt;
      console.warn(`${label} attempt ${attempt}/${attempts} failed; retrying in ${delayMs}ms`);
      await sleep(delayMs);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed after retries`);
}

async function fetchObject(url, label) {
  return withRetry(label, async () => {
    const response = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 PortfolioPilot/0.82.2 (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",
        accept: "application/json,text/javascript,*/*"
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`${label} request failed: ${response.status}`);
    const payload = await response.json();
    if (!payload || typeof payload !== "object") throw new Error(`${label} returned invalid JSON`);
    return payload;
  }, FETCH_ATTEMPTS);
}

function twseUrl(date) {
  return `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll("-", "")}&type=ALLBUT0999&response=json`;
}

function tpexUrl(date) {
  return `https://www.tpex.org.tw/web/stock/aftertrading/otc_quotes_no1430/stk_wn1430_result.php?l=zh-tw&d=${encodeURIComponent(toRocDate(date))}&se=EW&o=json`;
}

async function fetchMarketDay(date, market) {
  if (market === "TWSE") {
    const payload = await fetchObject(twseUrl(date), `TWSE MI_INDEX ${date}`);
    if(!matchesHistorySession(payload,date))throw Error("TWSE response session mismatch "+date+"; declared "+String(payload.date??payload.reportDate??"").slice(0,60));
    const candles=parseDailyCandles(payload,date,market);
    return parseTwseMiIndexPayload(payload, date).map((row) => ({
      code: row.code,
      name: row.name,
      market: "TWSE",
      date,
      close: row.close,
      candle: candles.get(row.code.toUpperCase())
    }));
  }
  const payload = await fetchObject(tpexUrl(date), `TPEx dailyQuotes ${date}`);
  if(!matchesHistorySession(payload,date))throw Error("TPEx response session mismatch "+date+"; declared "+String(payload.date??payload.reportDate??"").slice(0,60));
  const candles=parseDailyCandles(payload,date,market);
  return parseTpexDailyQuotesPayload(payload, date).map(row=>({...row,candle:candles.get(row.code)}));
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}

function allowedUniverse(quotes) {
  return {
    TWSE: new Set(quotes.filter((row) => row.market === "TWSE").map((row) => String(row.code).toUpperCase())),
    TPEx: new Set(quotes.filter((row) => row.market === "TPEx" && !isTpexWarrantCode(row.code)).map((row) => String(row.code).toUpperCase()))
  };
}

function filterUniverse(rows, allowed) {
  return rows.filter((row) => allowed[row.market]?.has(String(row.code).toUpperCase()));
}

function failureKey(market, date) {
  return `${market}:${date}`;
}

async function main() {
  if (!Number.isInteger(HISTORY_DAYS) || HISTORY_DAYS < 365 || HISTORY_DAYS > 800) {
    throw new Error(`PRICE_HISTORY_CALENDAR_DAYS must be an integer between 365 and 800; got ${HISTORY_DAYS}`);
  }

  if(!Number.isInteger(REPAIR_LIMIT)||REPAIR_LIMIT<1||REPAIR_LIMIT>24)throw new Error("PRICE_HISTORY_REPAIR_LIMIT must be 1–24");
  const quoteCache = await readJson("public/data/tw-quotes.json", null);
  const quotes = Array.isArray(quoteCache?.quotes) ? quoteCache.quotes : [];
  if (quotes.length < 500) throw new Error("Cannot seed price history without a valid tw-quotes.json cache.");

  const targetEndDate = quotes.map((row) => String(row.date ?? "")).filter(Boolean).sort().at(-1);
  if (!targetEndDate) throw new Error("Cannot determine latest Taiwan quote date.");
  const cutoffDate = calendarDateAdd(targetEndDate, -HISTORY_DAYS);
  const benchmarkCache=await readJson("public/data/tw-benchmarks.json",null);
  const benchmarkPoints=benchmarkCache?.benchmarks?.find(b=>b.id==="TWSE:TAIEX-PRICE")?.points??[];
  const knownTradingDates=new Set([...quotes.map(q=>q.date),...benchmarkPoints.map(p=>p.date)].filter(d=>typeof d==="string"));

  await mkdir(OUTPUT_DIR, { recursive: true });
  const previousIndex = await readHistoryJson(INDEX_PATH, { optional: true });
  for (const date of Array.isArray(previousIndex?.tradingDates) ? previousIndex.tradingDates : []) {
    if (typeof date === "string") knownTradingDates.add(date);
  }
  const existingFiles = (await readdir(OUTPUT_DIR)).filter((name) => /^(twse|tpex)-[A-Z0-9_]{2}\.json$/i.test(name));
  const hasExistingHistory = existingFiles.length > 0;

  const repairBuckets=[];
  // Validate every existing bucket before any fetch or write, including buckets
  // not selected by this batch. Never rebuild an unreadable cache from only
  // the small set of new dates.
  for (const file of existingFiles) {
    const [venue, prefix] = file.slice(0, -5).split("-");
    const market = venue.toLowerCase() === "twse" ? "TWSE" : "TPEx";
    const path = join(OUTPUT_DIR, file);
    repairBuckets.push(assertHistoryBucket(await readHistoryJson(path), market, prefix.toUpperCase(), path));
  }
  // Known dates include the existing verified closes even if benchmark refresh is unavailable.
  for(const b of repairBuckets)for(const s of Object.values(b.securities??{}))for(const [date] of s.points??[])knownTradingDates.add(date);
  const plan=hasExistingHistory?planHistoryBackfill(repairBuckets,[...knownTradingDates],cutoffDate,targetEndDate,previousIndex?.repairAttempts??{},REPAIR_LIMIT):{extensionDates:[],repairDates:[],summary:{}};
  const {extensionDates,repairDates}=plan;
  console.log("History coverage repair candidates",JSON.stringify(plan.summary));
  console.log(`Official history extension selected ${extensionDates.length} dates: ${extensionDates.join(", ")}`);
  console.log(`Official historical repair selected ${repairDates.length} dates: ${repairDates.join(", ")}`);
  repairBuckets.length=0;
  if (!repairDates.length && !extensionDates.length && !needsPriceHistoryRefresh(previousIndex, targetEndDate, hasExistingHistory)) {
    console.log(`Taiwan price history already current through ${targetEndDate}; skipping fetch and cache rewrite.`);
    return;
  }

  const latestExistingDate = typeof previousIndex?.endDate === "string" ? previousIndex.endDate : null;
  const incrementalStart = latestExistingDate
    ? calendarDateAdd(latestExistingDate, 1)
    : cutoffDate;
  const normalDates = incrementalStart <= targetEndDate
    ? weekdayDates(incrementalStart, targetEndDate)
    : [];
  const retryDates = Array.isArray(previousIndex?.failed)
    ? previousIndex.failed.map((item) => String(item?.date ?? "")).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= cutoffDate && date <= targetEndDate)
    : [];
  // One bounded migration fetch reuses the existing market-wide daily endpoints.
  // No per-symbol requests. Later runs accumulate complete candles incrementally.
  const migrationDates=hasExistingHistory && previousIndex?.universeVersion !== PRICE_HISTORY_UNIVERSE_VERSION
    ? weekdayDates(calendarDateAdd(targetEndDate,-45),targetEndDate) : [];
  const dates = [...new Set([...normalDates, ...retryDates.slice(-REPAIR_LIMIT), ...migrationDates,...repairDates,...extensionDates])].sort();

  const allowed = allowedUniverse(quotes);
  const incoming = [];
  const acceptedDates = { TWSE: new Set(), TPEx: new Set() };
  const failed = new Map(
    Array.isArray(previousIndex?.failed)
      ? previousIndex.failed
          .filter((item) => item?.market && item?.date)
          .map((item) => [failureKey(item.market, item.date), item])
      : []
  );

  console.log(
    `Taiwan price history: ${hasExistingHistory ? "incremental" : "initial"} run, ${dates.length} weekday dates, ${cutoffDate} → ${targetEndDate}; ` +
    `TWSE concurrency ${TWSE_DATE_CONCURRENCY} + ${TWSE_PACING_MS}ms pacing; TPEx concurrency ${TPEX_DATE_CONCURRENCY}; timeout ${FETCH_TIMEOUT_MS}ms × ${FETCH_ATTEMPTS}`
  );

  const fetchedCount = { TWSE: 0, TPEx: 0 };

  async function fetchSettled(date, market, pacingMs) {
    let result;
    try {
      result = { status: "fulfilled", value: await fetchMarketDay(date, market) };
    } catch (reason) {
      result = { status: "rejected", reason };
    }

    fetchedCount[market] += 1;
    if (fetchedCount[market] % 25 === 0 || fetchedCount[market] === dates.length) {
      console.log(`fetch progress ${market}: ${fetchedCount[market]}/${dates.length}`);
    }

    if (pacingMs > 0) await sleep(pacingMs);
    return result;
  }

  const [twseResults, tpexResults] = await Promise.all([
    mapWithConcurrency(
      dates,
      TWSE_DATE_CONCURRENCY,
      (date) => fetchSettled(date, "TWSE", TWSE_PACING_MS)
    ),
    mapWithConcurrency(
      dates,
      TPEX_DATE_CONCURRENCY,
      (date) => fetchSettled(date, "TPEx", TPEX_PACING_MS)
    )
  ]);

  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index];
    const twseResult = twseResults[index];
    const tpexResult = tpexResults[index];

    const twseRows = twseResult?.status === "fulfilled" ? twseResult.value : null;
    const tpexRows = tpexResult?.status === "fulfilled" ? tpexResult.value : null;

    const twseCount = twseRows?.length ?? -1;
    const tpexCount = tpexRows?.length ?? -1;
    const bothClosed = isPossibleMarketClosure(date,twseCount,tpexCount,knownTradingDates);

    if (bothClosed) {
      failed.delete(failureKey("TWSE", date));
      failed.delete(failureKey("TPEx", date));
      continue;
    }

    if (twseResult?.status === "fulfilled" && twseCount >= TWSE_MIN_ROWS) {
      incoming.push(...filterUniverse(twseRows, allowed));
      acceptedDates.TWSE.add(date);
      failed.delete(failureKey("TWSE", date));
    } else {
      failed.set(failureKey("TWSE", date), {
        market: "TWSE",
        date,
        message: twseResult?.status === "rejected"
          ? String(twseResult.reason?.message ?? twseResult.reason)
          : `incomplete row count: ${twseCount}`
      });
    }

    if (tpexResult?.status === "fulfilled" && tpexCount >= TPEX_MIN_ROWS) {
      incoming.push(...filterUniverse(tpexRows, allowed));
      acceptedDates.TPEx.add(date);
      failed.delete(failureKey("TPEx", date));
    } else {
      failed.set(failureKey("TPEx", date), {
        market: "TPEx",
        date,
        message: tpexResult?.status === "rejected"
          ? String(tpexResult.reason?.message ?? tpexResult.reason)
          : `incomplete row count: ${tpexCount}`
      });
    }
  }

  console.log(
    `validated history dates: TWSE ${acceptedDates.TWSE.size}, TPEx ${acceptedDates.TPEx.size}, unresolved ${failed.size}`
  );

  // Always merge the already validated latest official quote cache so the
  // newest day remains available even if one historical endpoint is flaky.
  incoming.push(...quotes.flatMap((row) => {
    const close = Number(row.close);
    const market = row.market === "TWSE" || row.market === "TPEx" ? row.market : null;
    if (!market || !Number.isFinite(close) || close <= 0) return [];
    if (market === "TPEx" && isTpexWarrantCode(row.code)) return [];
    return [{
      code: String(row.code).toUpperCase(),
      name: String(row.name ?? row.code),
      market,
      date: String(row.date),
      close
    }];
  }));

  if (!hasExistingHistory) {
    if (acceptedDates.TWSE.size < 220) {
      const sample = [...failed.values()].filter((item) => item.market === "TWSE").slice(0, 8);
      console.warn("TWSE unresolved sample:", sample);
      throw new Error(`Refusing initial history seed with only ${acceptedDates.TWSE.size} valid TWSE trading dates.`);
    }
    if (acceptedDates.TPEx.size < 220) {
      throw new Error(`Refusing initial history seed with only ${acceptedDates.TPEx.size} valid TPEx trading dates.`);
    }
  }

  const grouped = new Map();
  for (const row of incoming) {
    const prefix = bucketPrefix(row.code);
    const file = bucketFileName(row.market, prefix);
    const list = grouped.get(file) ?? [];
    list.push(row);
    grouped.set(file, list);
  }

  const generatedAt = new Date().toISOString();
  const existingFileSet = new Set(existingFiles);
  const allFiles = new Set([...existingFiles, ...grouped.keys()]);
  const stats = {
    TWSE: { symbols: 0, points: 0, buckets: 0, candles: 0 },
    TPEx: { symbols: 0, points: 0, buckets: 0, candles: 0 }
  };
  let globalStart = null;
  let globalEnd = null;

  for (const file of [...allFiles].sort()) {
    const match = file.match(/^(twse|tpex)-([A-Z0-9_]{2})\.json$/i);
    if (!match) continue;
    const market = match[1].toUpperCase() === "TWSE" ? "TWSE" : "TPEx";
    const prefix = match[2].toUpperCase();
    const path = join(OUTPUT_DIR, file);
    const existing = existingFileSet.has(file)
      ? assertHistoryBucket(await readHistoryJson(path), market, prefix, path)
      : null;
    const bucket = mergeHistoryBucket(existing, market, prefix, grouped.get(file) ?? [], cutoffDate, generatedAt);
    const bucketStats = historyBucketStats(bucket);
    if (!bucketStats.points) {
      if (existing) await rm(path, { force: true });
      continue;
    }

    await writeFile(path, JSON.stringify(bucket), "utf8");
    stats[market].symbols += bucketStats.symbols;
    stats[market].points += bucketStats.points;
    stats[market].candles += historyBucketCandleCount(bucket);
    stats[market].buckets += 1;
    if (bucket.startDate && (!globalStart || bucket.startDate < globalStart)) globalStart = bucket.startDate;
    if (bucket.endDate && (!globalEnd || bucket.endDate > globalEnd)) globalEnd = bucket.endDate;
  }

  const unresolved = [...failed.values()]
    .filter((item) => item.date >= cutoffDate && item.date <= targetEndDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.market.localeCompare(b.market))
    .slice(-500);

  if(unresolved.length)console.warn("Official history unresolved sample",JSON.stringify(unresolved.slice(0,12)));
  const index = {
    version: 1,
    universeVersion: PRICE_HISTORY_UNIVERSE_VERSION,
    generatedAt,
    calendarDays: HISTORY_DAYS,
    startDate: globalStart,
    endDate: globalEnd,
    targetEndDate,
    sources: [
      {
        market: "TWSE",
        name: "TWSE MI_INDEX",
        urlTemplate: "https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=YYYYMMDD&type=ALLBUT0999&response=json"
      },
      {
        market: "TPEx",
        name: "TPEx historical daily close",
        urlTemplate: "https://www.tpex.org.tw/web/stock/aftertrading/otc_quotes_no1430/stk_wn1430_result.php?l=zh-tw&d=ROC/MM/DD&se=EW&o=json"
      }
    ],
    markets: stats,
    tradingDates: historyCalendar([], knownTradingDates, [...acceptedDates.TWSE, ...acceptedDates.TPEx], cutoffDate, targetEndDate),
    repairCandidates:repairDates.length+extensionDates.length,
    extensionCandidates:extensionDates.length,
    repairAttempts:Object.fromEntries(Object.entries({...previousIndex?.repairAttempts,...Object.fromEntries([...repairDates,...extensionDates].map(d=>[d,generatedAt]))}).filter(([d])=>d>=cutoffDate)),
    failed: unresolved
  };

  await writeFile(INDEX_PATH, JSON.stringify(index, null, 2) + "\n", "utf8");
  console.log(`Validated actual OHLCV: TWSE ${stats.TWSE.candles}, TPEx ${stats.TPEx.candles} rows.`);
  console.log(`Wrote ${stats.TWSE.buckets + stats.TPEx.buckets} price-history buckets; TWSE ${stats.TWSE.points} points, TPEx ${stats.TPEx.points} points; unresolved ${unresolved.length}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
