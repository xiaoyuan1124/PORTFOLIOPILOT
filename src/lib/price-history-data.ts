import {fetchPublicData} from "./public-data-fetch";
import { z } from "zod";
import { isOfflineBundleResponse } from "./bundled-data-status";

const pointSchema = z.tuple([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.number().finite().positive()
]);

const candleSchema = z.tuple([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.number().finite().positive(),z.number().finite().positive(),z.number().finite().positive(),z.number().finite().positive(),
  z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
]).refine(r=>r[2]>=Math.max(r[1],r[4]) && r[3]<=Math.min(r[1],r[4]));
const securitySchema = z.object({
  name: z.string(),
  points: z.array(pointSchema),
  candles: z.array(candleSchema).optional()
});

const bucketSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  market: z.enum(["TWSE", "TPEx"]),
  prefix: z.string().length(2),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  securities: z.record(z.string(), securitySchema)
});

const indexSchema = z.object({
  version: z.literal(1),
  universeVersion: z.number().int().positive().optional(),
  generatedAt: z.string(),
  calendarDays: z.number().int().positive(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  targetEndDate: z.string(),
  markets: z.object({
    TWSE: z.object({ symbols: z.number(), points: z.number(), buckets: z.number(), candles: z.number().int().nonnegative().optional() }),
    TPEx: z.object({ symbols: z.number(), points: z.number(), buckets: z.number(), candles: z.number().int().nonnegative().optional() })
  }),
  tradingDates:z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  failed: z.array(z.object({
    market: z.enum(["TWSE", "TPEx"]),
    date: z.string(),
    message: z.string()
  }))
});

export type TwPriceHistoryPoint = z.infer<typeof pointSchema>;
export type TwPriceHistorySeries = z.infer<typeof securitySchema> & {
  market: "TWSE" | "TPEx";
  symbol: string;
  generatedAt: string;
  startDate: string | null;
  endDate: string | null;
  tradingDates?: string[];
};
export type TwPriceHistoryIndex = z.infer<typeof indexSchema> & { offlineFallback?: boolean };

const bucketPromises = new Map<string, Promise<z.infer<typeof bucketSchema>>>();
const INDEX_PROBE_TTL_MS = 60_000;
const researchBuckets=new Map<string,Promise<z.infer<typeof bucketSchema>>>();
let observedHistoryGeneration: string | null = null;
let observedHistoryIndex: TwPriceHistoryIndex|null=null;
let indexProbe: { checkedAt: number; promise: Promise<TwPriceHistoryIndex> } | null = null;

function prefixForSymbol(symbol: string) {
  const normalized = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (normalized.slice(0, 2) || "__").padEnd(2, "_");
}

function bucketPath(market: "TWSE" | "TPEx", symbol: string) {
  return `${market.toLowerCase()}-${prefixForSymbol(symbol)}.json`;
}

async function loadBucket(market: "TWSE" | "TPEx", symbol: string) {
  const file = bucketPath(market, symbol);
  const generation=observedHistoryGeneration;
  const sharedKey=generation?generation+":"+file:null;
  const existing = (sharedKey?researchBuckets.get(sharedKey):undefined)??bucketPromises.get(file);
  if (existing) return existing;

  const promise = (async () => {
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const response = await fetchPublicData(`${base}/data/tw-price-history/${file}?ts=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("尚未取得此標的的歷史行情快取。");
    const bucket=bucketSchema.parse(await response.json());
    if(bucket.market!==market||bucket.prefix!==prefixForSymbol(symbol))throw new Error("歷史行情市場或分組不一致");
    if((generation&&bucket.generatedAt!==generation)||(observedHistoryGeneration&&bucket.generatedAt!==observedHistoryGeneration))throw new Error("歷史行情版本不一致，請重新載入");
    return bucket;
  })();

  bucketPromises.set(file, promise);
  if(sharedKey)rememberResearchBucket(sharedKey,promise);
  try {
    return await promise;
  } catch (error) {
    if(bucketPromises.get(file)===promise)bucketPromises.delete(file);
    throw error;
  }
}

async function fetchTwPriceHistoryIndex(): Promise<TwPriceHistoryIndex> {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const response = await fetchPublicData(`${base}/data/tw-price-history/index.json?ts=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("尚未建立台股歷史行情快取。");
  const parsed = indexSchema.parse(await response.json());
  return isOfflineBundleResponse(response.headers) ? { ...parsed, offlineFallback: true } : parsed;
}

function observeHistoryGeneration(index: TwPriceHistoryIndex) {
  if (observedHistoryGeneration !== index.generatedAt) {
    bucketPromises.clear();
    researchBuckets.clear();
  }
  observedHistoryGeneration = index.generatedAt;
  observedHistoryIndex=index;
  return index;
}

export async function loadTwPriceHistoryIndex(): Promise<TwPriceHistoryIndex> {
  return observeHistoryGeneration(await fetchTwPriceHistoryIndex());
}

async function refreshHistoryGeneration() {
  const now = Date.now();
  if (indexProbe && now - indexProbe.checkedAt < INDEX_PROBE_TTL_MS) {
    try {
      await indexProbe.promise;
    } catch {
      // Best effort only: an offline service-worker bucket may still be available.
    }
    return;
  }

  const promise = loadTwPriceHistoryIndex();
  indexProbe = { checkedAt: now, promise };
  try {
    await promise;
  } catch {
    // Keep the rejected probe for the TTL so repeated offline reads do not hammer the network.
  }
}

export async function loadTwPriceHistory(
  market: "TWSE" | "TPEx",
  symbol: string
): Promise<TwPriceHistorySeries> {
  const normalized = symbol.trim().toUpperCase();
  await refreshHistoryGeneration();
  const bucket = await loadBucket(market, normalized);
  if(observedHistoryGeneration&&bucket.generatedAt!==observedHistoryGeneration)throw Error("歷史行情版本不一致，請重新載入");
  const security = bucket.securities[normalized];
  if (!security) throw new Error("歷史行情快取中尚未找到這個標的。");

  return {
    market,
    symbol: normalized,
    name: security.name,
    points: security.points,
    candles: security.candles,
    generatedAt: bucket.generatedAt,
    startDate: security.points[0]?.[0]??null,
    endDate: security.points.at(-1)?.[0]??null,
    tradingDates:observedHistoryIndex?.generatedAt===bucket.generatedAt?observedHistoryIndex.tradingDates:undefined
  };
}


function rememberResearchBucket(key:string,request:Promise<z.infer<typeof bucketSchema>>){
 researchBuckets.set(key,request);
 void request.catch(()=>{if(researchBuckets.get(key)===request)researchBuckets.delete(key);});
 while(researchBuckets.size>24)researchBuckets.delete(researchBuckets.keys().next().value!);
}

// One download per market/prefix, without retaining the entire universe in the single-symbol cache.
export function groupDecisionSymbols<T extends {market:"TWSE"|"TPEx";code:string}>(symbols:readonly T[]) {
  const groups = new Map<string,T[]>();
  for (const s of symbols) {
    const key=bucketPath(s.market,s.code);
    const group=groups.get(key)??[];
    group.push(s);groups.set(key,group);
  }
  return [...groups.values()];
}

export async function loadDecisionHistoryGroup<T extends {market:"TWSE"|"TPEx";code:string}>(symbols:readonly T[], index:TwPriceHistoryIndex, signal?:AbortSignal, remember=false):Promise<Map<string,TwPriceHistorySeries>> {
  const first=symbols[0];
  if(!first)return new Map();
  const file=bucketPath(first.market,first.code);
  if(symbols.some(s=>bucketPath(s.market,s.code)!==file))throw new Error("歷史分組不一致");
  const base=process.env.NEXT_PUBLIC_BASE_PATH??"";
  const cacheKey=index.generatedAt+":"+file;
  let request=researchBuckets.get(cacheKey);
  // The legacy reader may already be downloading this exact generation.
  if(!request&&observedHistoryGeneration===index.generatedAt)request=bucketPromises.get(file);
  if(!request){request=(async()=>{const response=await fetchPublicData(`${base}/data/tw-price-history/${file}?generation=${encodeURIComponent(index.generatedAt)}`,{cache:"no-store",signal:remember?undefined:signal});if(!response.ok)throw new Error("歷史分組無法載入");const b=bucketSchema.parse(await response.json());if(b.generatedAt!==index.generatedAt||b.market!==first.market||b.prefix!==prefixForSymbol(first.code))throw new Error("歷史分組版本或市場不一致");return b;})();
   if(remember)rememberResearchBucket(cacheKey,request);
  }
  const bucket=await request;
  if(signal?.aborted)throw new DOMException("Aborted","AbortError");
  if(bucket.generatedAt!==index.generatedAt || bucket.market!==first.market || bucket.prefix!==prefixForSymbol(first.code))throw new Error("歷史分組版本或市場不一致");
  const result=new Map<string,TwPriceHistorySeries>();
  for(const s of symbols){
    const symbol=s.code.trim().toUpperCase(), security=bucket.securities[symbol];
    if(security)result.set(s.market+":"+symbol,{...security,market:s.market,symbol,generatedAt:bucket.generatedAt,startDate:security.points[0]?.[0]??null,endDate:security.points.at(-1)?.[0]??null,tradingDates:index.tradingDates});
  }
  return result;
}
