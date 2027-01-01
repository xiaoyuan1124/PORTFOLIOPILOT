import {fetchPublicData} from "./public-data-fetch";
import { z } from "zod";

const benchmarkPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number().finite().positive()
});

const benchmarkSeriesSchema = z.object({
  id: z.string().min(1),
  symbol: z.string().min(1),
  name: z.string().min(1),
  market: z.literal("TW"),
  currency: z.literal("TWD"),
  returnType: z.enum(["total_return", "price_return"]),
  provider: z.literal("TWSE"),
  sourceName: z.string().min(1),
  sourceUrl: z.string().url(),
  sourceUrlTemplate: z.string().min(1),
  fetchedAt: z.string().min(1),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  points: z.array(benchmarkPointSchema)
});

const benchmarkCacheSchema = z.object({
  generatedAt: z.string().min(1),
  benchmarks: z.array(benchmarkSeriesSchema),
  requests: z.array(z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    url: z.string().url()
  }))
});

export type BenchmarkPoint = z.infer<typeof benchmarkPointSchema>;
export type BenchmarkSeries = z.infer<typeof benchmarkSeriesSchema>;
export type BenchmarkCache = z.infer<typeof benchmarkCacheSchema>;

const DAY_MS = 86_400_000;
const MAX_TRADING_GAP_DAYS = 10;

function utcDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, (month ?? 1) - 1, day ?? 1);
}

function calendarDaysBetween(start: string, end: string) {
  return (utcDay(end) - utcDay(start)) / DAY_MS;
}

export type BenchmarkWindow = {
  status: "available" | "insufficient";
  targetStart: string;
  targetEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  startValue: number | null;
  endValue: number | null;
  returnPct: number | null;
  calendarDatesExact: boolean;
  reason: string;
};

export async function loadBundledBenchmarks(): Promise<BenchmarkCache> {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const response = await fetchPublicData(`${base}/data/tw-benchmarks.json?ts=${Date.now()}`, {
    cache: "no-store"
  });
  if (!response.ok) throw new Error("尚未取得官方 Benchmark 快取。");
  return benchmarkCacheSchema.parse(await response.json());
}

export function benchmarkById(cache: BenchmarkCache, id: string) {
  return cache.benchmarks.find((benchmark) => benchmark.id === id) ?? null;
}

export function benchmarkWindow(
  series: BenchmarkSeries,
  targetStart: string,
  targetEnd: string
): BenchmarkWindow {
  const validDate = (date: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const ms = Date.parse(date+"T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === date;
  };
  const seen = new Set<string>();
  const invalid = !validDate(targetStart) || !validDate(targetEnd) || !validDate(series.asOf) ||
    series.points.some(point => {
      if (!validDate(point.date) || point.date > series.asOf || !Number.isFinite(point.value) || point.value <= 0 || seen.has(point.date)) return true;
      seen.add(point.date);
      return false;
    });
  if (invalid) return {
    status: "insufficient", targetStart, targetEnd, actualStart: null, actualEnd: null,
    startValue: null, endValue: null, returnPct: null, calendarDatesExact: false,
    reason: "官方 Benchmark 日期或數值異常（含重複日期或超過資料截至日），拒絕比較。"
  };
  if (targetStart >= targetEnd) {
    return {
      status: "insufficient",
      targetStart,
      targetEnd,
      actualStart: null,
      actualEnd: null,
      startValue: null,
      endValue: null,
      returnPct: null,
      calendarDatesExact: false,
      reason: "Benchmark 起訖日期無法形成有效區間。"
    };
  }

  const allPoints = [...series.points].sort((a, b) => a.date.localeCompare(b.date));
  const firstAvailable = allPoints[0] ?? null;
  const lastAvailable = allPoints.at(-1) ?? null;

  if (
    !firstAvailable ||
    !lastAvailable ||
    (firstAvailable.date > targetStart && calendarDaysBetween(targetStart, firstAvailable.date) > MAX_TRADING_GAP_DAYS) ||
    (lastAvailable.date < targetEnd && calendarDaysBetween(lastAvailable.date, targetEnd) > MAX_TRADING_GAP_DAYS)
  ) {
    return {
      status: "insufficient",
      targetStart,
      targetEnd,
      actualStart: firstAvailable?.date ?? null,
      actualEnd: lastAvailable?.date ?? null,
      startValue: firstAvailable?.value ?? null,
      endValue: lastAvailable?.value ?? null,
      returnPct: null,
      calendarDatesExact: false,
      reason: "官方 Benchmark cache 未完整覆蓋目標起訖期間，拒絕用截短區間替代。"
    };
  }

  const points = allPoints.filter((point) => point.date >= targetStart && point.date <= targetEnd);

  const start = points[0] ?? null;
  const end = points.at(-1) ?? null;
  if (!start || !end || start.date >= end.date) {
    return {
      status: "insufficient",
      targetStart,
      targetEnd,
      actualStart: start?.date ?? null,
      actualEnd: end?.date ?? null,
      startValue: start?.value ?? null,
      endValue: end?.value ?? null,
      returnPct: null,
      calendarDatesExact: false,
      reason: "目標期間內沒有至少兩個官方 Benchmark 交易日。"
    };
  }

  const value = (end.value / start.value - 1) * 100;
  return {
    status: "available",
    targetStart,
    targetEnd,
    actualStart: start.date,
    actualEnd: end.date,
    startValue: start.value,
    endValue: end.value,
    returnPct: value,
    calendarDatesExact: start.date === targetStart && end.date === targetEnd,
    reason: start.date === targetStart && end.date === targetEnd
      ? "Benchmark 的交易日期與目標起訖日相同；仍未假設盤中時間與投資組合估值時間相同。"
      : "Benchmark 使用目標期間內第一個與最後一個可用官方交易日；實際區間已明確顯示。"
  };
}
