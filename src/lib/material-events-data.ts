import {fetchPublicData} from "./public-data-fetch";
import { z } from "zod";
import type { Holding } from "./types";
import { twSecurityKey } from "./research-holdings";
import {isOfflineBundleResponse} from "./bundled-data-status";

const materialEventRowSchema = z.object({
  market: z.enum(["TWSE", "TPEx"]),
  code: z.string().min(1),
  name: z.string(),
  publishedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  publishedTime: z.string().regex(/^\d{2}:\d{2}:\d{2}$/),
  factDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  rule: z.string(),
  subject: z.string().min(1),
  detail: z.string()
});

const materialEventCacheSchema = z.object({
  generatedAt: z.string(),
  retentionDays: z.number().int().positive(),
  sources: z.array(z.object({
    name: z.string(),
    market: z.enum(["TWSE", "TPEx"]),
    url: z.string(),
    fetchedAt: z.string(),
    rowCount: z.number().int().nonnegative()
  })),
  rows: z.array(materialEventRowSchema)
});

export type MaterialEventRow = z.infer<typeof materialEventRowSchema>;
export type MaterialEventCache = z.infer<typeof materialEventCacheSchema> & {offlineFallback?:boolean};

export async function loadBundledMaterialEvents(): Promise<MaterialEventCache> {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const response = await fetchPublicData(`${base}/data/tw-material-events.json?ts=${Date.now()}`, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("尚未取得官方重大訊息資料快取。");
  }

  const parsed=materialEventCacheSchema.parse(await response.json());
  return isOfflineBundleResponse(response.headers)?{...parsed,offlineFallback:true}:parsed;
}

export function materialEventsForHoldings(
  cache: MaterialEventCache,
  holdings: Holding[],
  limit = 80
) {
  const heldKeys = new Set(
    holdings.flatMap((holding) => {
      if (
        holding.market !== "TW" ||
        holding.type === "cash" || !Number.isFinite(holding.quantity) || holding.quantity<=0 ||
        (holding.priceSource !== "TWSE" && holding.priceSource !== "TPEx")
      ) return [];
      return [twSecurityKey(holding.priceSource, holding.symbol)];
    })
  );

  return cache.rows
    .filter((row) => heldKeys.has(twSecurityKey(row.market, row.code)))
    .sort((a, b) =>
      b.publishedDate.localeCompare(a.publishedDate) ||
      b.publishedTime.localeCompare(a.publishedTime) ||
      a.code.localeCompare(b.code, "en")
    )
    .slice(0, limit);
}

export function materialEventSource(cache: MaterialEventCache, market: MaterialEventRow["market"]) {
  return cache.sources.find((source) => source.market === market) ?? null;
}

export function latestMaterialEventDate(cache: MaterialEventCache) {
  return cache.rows.map((row) => row.publishedDate).sort().at(-1) ?? null;
}

export function materialEventsForSecurity(cache:MaterialEventCache,market:MaterialEventRow["market"],code:string,limit=80){
  const key=twSecurityKey(market,code);
  return cache.rows.filter(row=>twSecurityKey(row.market,row.code)===key).sort((a,b)=>b.publishedDate.localeCompare(a.publishedDate)||b.publishedTime.localeCompare(a.publishedTime)).slice(0,limit);
}

const summaryRowSchema=materialEventRowSchema.pick({market:true,code:true,name:true,publishedDate:true,publishedTime:true,subject:true}).extend({eventId:z.number().int().nonnegative()});
const summarySchema=materialEventCacheSchema.omit({rows:true}).extend({version:z.literal(1),rows:z.array(summaryRowSchema)}).refine(v=>new Set(v.rows.map(r=>r.eventId)).size===v.rows.length);
export type MaterialEventSummaryRow=z.infer<typeof summaryRowSchema>;
export type MaterialEventSummaryCache=z.infer<typeof summarySchema>&{offlineFallback?:boolean};
export async function loadBundledMaterialEventSummary():Promise<MaterialEventSummaryCache>{
 const base=process.env.NEXT_PUBLIC_BASE_PATH??"";
 const response=await fetchPublicData(`${base}/data/tw-material-event-summary.json?ts=${Date.now()}`,{cache:"no-store"});
 if(!response.ok)throw Error("尚未取得官方重大訊息摘要");
 const parsed=summarySchema.parse(await response.json());
 return isOfflineBundleResponse(response.headers)?{...parsed,offlineFallback:true}:parsed;
}
