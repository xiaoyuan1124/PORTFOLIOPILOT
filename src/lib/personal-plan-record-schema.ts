import {z} from "zod";
import {personalStrategySchema} from "./personal-strategy-schema";

const nonnegative=z.number().finite().nonnegative();
export const personalPlanRecordSchema=z.object({
 id:z.string().min(1).max(200),
 savedAt:z.iso.datetime(),
 key:z.string().regex(/^(TW|US):[A-Z0-9.\-]{1,16}$/),
 revision:z.number().int().positive().max(500).nullable(),
 profile:personalStrategySchema,
 maxEntryPrice:z.number().finite().positive(),
 maxQuantity:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
 plannedOutlayTwd:nonnegative,
 plannedLossTwd:nonnegative.nullable(),
 stopPct:nonnegative.max(99),
 feeBps:nonnegative.max(500),slippageBps:nonnegative.max(500),sellTaxBps:nonnegative.max(500),
 preflight:z.enum(["within","over","unknown"]),
 link:z.object({activityId:z.string().min(1).max(200),confirmedAt:z.iso.datetime(),signature:z.string().min(1).max(10000)}).optional()
}).superRefine((p,ctx)=>{
 if(p.link&&Date.parse(p.link.confirmedAt)<Date.parse(p.savedAt))ctx.addIssue({code:"custom",path:["link"],message:"配對時間不得早於計畫。"});
});
export type PersonalPlanRecord=z.infer<typeof personalPlanRecordSchema>;
export const personalTradePlansSchema=z.array(personalPlanRecordSchema).max(5000).superRefine((rows,ctx)=>{
 const ids=new Set<string>(),links=new Set<string>();
 rows.forEach((p,i)=>{
  if(ids.has(p.id))ctx.addIssue({code:"custom",path:[i,"id"],message:"重複交易計畫"});
  ids.add(p.id);
  if(p.link){if(links.has(p.link.activityId))ctx.addIssue({code:"custom",path:[i,"link"],message:"成交紀錄不可重複配對"});links.add(p.link.activityId);}
 });
});
