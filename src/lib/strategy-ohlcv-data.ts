import {fetchPublicData} from "./public-data-fetch";
import { z } from "zod";
import type { StrategyCandle } from "./strategy-lab";
import type {TwPriceHistorySeries} from "./price-history-data";
import {validDate,normalizeDecisionPoints} from "./stock-decision";

const candleRowSchema = z.tuple([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.number().finite().positive(),
  z.number().finite().positive(),
  z.number().finite().positive(),
  z.number().finite().positive(),
  z.number().finite().nonnegative()
]).refine((row) => row[2] >= Math.max(row[1], row[4]) && row[3] <= Math.min(row[1], row[4]), {
  message: "OHLC bounds are invalid"
});
const cacheSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  source: z.object({
    name: z.string().min(1),
    urlTemplate: z.string().url(),
    adjusted: z.literal(false),
    volumeUnit: z.literal("shares")
  }),
  securities: z.record(z.string(), z.object({
    market: z.literal("TWSE"), points: z.array(candleRowSchema)
  })),
  failed: z.array(z.object({
    symbol: z.string(), month: z.string(), reason: z.string()
  }))
});
export type StrategyOhlcvCache = z.infer<typeof cacheSchema>;
export function parseStrategyOhlcv(raw: unknown) {
  return cacheSchema.parse(raw);
}
export function strategyCandlesFromCache(
  cache: StrategyOhlcvCache | null,
  venue: "TWSE" | "TPEx",
  symbol: string
): StrategyCandle[] | null {
  if (venue !== "TWSE") return null;
  const rows = cache?.securities[symbol.trim().toUpperCase()]?.points;
  if (!rows || rows.length === 0) return null;
  return rows.map(([date, open, high, low, close, volume]) => ({ date, open, high, low, close, volume }));
}
export async function loadBundledStrategyOhlcv(): Promise<StrategyOhlcvCache> {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const response = await fetchPublicData(base + "/data/tw-strategy-ohlcv.json?ts=" + Date.now(), { cache: "no-store" });
  if (!response.ok) throw new Error("官方 OHLCV 資料尚未建立。");
  return parseStrategyOhlcv(await response.json());
}


// Missing months are not treated as valid chronological training history.
// Expose the exact incomplete periods to block technical trade signals.
export function strategyOhlcvMissingMonths(
  cache: StrategyOhlcvCache | null,
  venue: "TWSE" | "TPEx",
  symbol: string
): string[] {
  if (venue !== "TWSE" || !cache) return [];
  return cache.failed.filter((item) => item.symbol === symbol).map((item) => item.month).sort();
}


export type VerifiedStrategyDataset={candles:StrategyCandle[];source:"market"|"monthly"|"none";reason:string};
// Use one coherent daily source at a time. Only a contiguous, verified ending
// window qualifies for backtest; missing sessions cannot be compressed into
// a fictitious next trading day. Suspensions may shorten the available window.
export function selectVerifiedStrategyDataset(history:TwPriceHistorySeries|null|undefined,cache:StrategyOhlcvCache|null,venue:"TWSE"|"TPEx",symbol:string,asOf:string):VerifiedStrategyDataset{
 const none=(reason:string):VerifiedStrategyDataset=>({candles:[],source:"none",reason});
 if(!validDate(asOf))return none("估值日期無效");
 const code=symbol.trim().toUpperCase();
 if(history&&(history.market!==venue||history.symbol!==code))return none("標的市場或代號不符");
 const normalized=normalizeDecisionPoints(history?.points??[],asOf);
 if(normalized.conflicts.length)return none("同日官方收盤價互相衝突");
 const closes=new Map(normalized.points);
 const last=normalized.points.at(-1)?.[0];
 const monthRows=strategyCandlesFromCache(cache,venue,code)?.filter(c=>validDate(c.date)&&c.date<=asOf)??[];
 const monthlyIssues=strategyOhlcvMissingMonths(cache,venue,code);
 if(monthRows.some(c=>closes.has(c.date)&&closes.get(c.date)!==c.close))return none("兩個官方來源的同日收盤價不一致");
 const sessions=[...new Set((history?.tradingDates??[]).filter(d=>validDate(d)&&d<=asOf))].sort();
 const expectedLast=sessions.at(-1)??last;
 const marketRows=new Map<string,StrategyCandle>(),conflict=new Set<string>();
 for(const c of history?.candles??[]){
  const [date,open,high,low,close,volume]=c;
  if(!validDate(date)||date>asOf||closes.get(date)!==close||![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||high<Math.max(open,close)||low>Math.min(open,close)||!Number.isSafeInteger(volume)||volume<=0){conflict.add(date);continue;}
  const next={date,open,high,low,close,volume},old=marketRows.get(date);
  if(old&&JSON.stringify(old)!==JSON.stringify(next))conflict.add(date);
  marketRows.set(date,next);
 }
 for(const d of conflict)marketRows.delete(d);
 const suffix:StrategyCandle[]=[];
 if(sessions.length&&expectedLast===last){
  for(let i=sessions.length-1;i>=0;i--){const c=marketRows.get(sessions[i]!);if(!c)break;suffix.push(c);}
  suffix.reverse();
 }
 const monthlySorted=[...monthRows].sort((a,b)=>a.date.localeCompare(b.date));
 const monthDates=new Set(monthlySorted.map(c=>c.date));
 const monthlyFirst=monthlySorted[0]?.date,monthlyLast=monthlySorted.at(-1)?.date;
 const monthlyValid=monthlySorted.length>0&&monthDates.size===monthlySorted.length&&!monthlyIssues.length&&(!expectedLast||monthlyLast===expectedLast)&&(!sessions.length||(!monthlyFirst||sessions[0]!<=monthlyFirst)&&sessions.filter(d=>d>=monthlyFirst!&&d<=monthlyLast!).every(d=>monthDates.has(d))&&monthlySorted.every(c=>sessions.includes(c.date)));
 if(monthlyValid&&monthlySorted.length>suffix.length)return {candles:monthlySorted,source:"monthly",reason:"TWSE STOCK_DAY 官方日 K，未還原權息"};
 if(suffix.length)return {candles:suffix,source:"market",reason:"TWSE／TPEx 市場日 K連續區間，未還原權息"};
 return none(monthlyIssues.length?"專用日 K 有缺漏："+monthlyIssues.join("、"):!sessions.length?"全市場交易日曆尚未取得":"最近交易日缺少完整日 K");
}
