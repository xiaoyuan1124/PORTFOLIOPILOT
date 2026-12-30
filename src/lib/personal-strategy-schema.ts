import { z } from "zod";

const pct = z.number().finite().min(0).max(100);
const symbolKey = z.string().trim().toUpperCase().regex(/^(TW|US):[A-Z0-9.\-]{1,16}$/, "核心代號格式：TW:0050 或 US:VT");
export const personalStrategySchema = z.object({
  version: z.literal(1),
  name: z.string().trim().min(1).max(80),
  objective: z.enum(["growth", "value", "rebound", "balanced"]),
  notes: z.string().max(3000),
  monthlyBudgetTwd: z.number().finite().min(0).max(100_000_000),
  coreSymbols: z.array(symbolKey).max(40),
  coreTargetPct: pct,
  satelliteMaxPct: pct,
  positionMaxPct: pct,
  sectorMaxPct: pct,
  maxTradeLossTwd: z.number().finite().min(0).max(100_000_000).optional(),
  plannedStopPct: z.number().finite().min(0).max(99).optional(),
  maxPe: z.number().finite().min(0).max(1000), // zero disables the gate
  minRevenueYoy: z.number().finite().min(-100).max(1000).nullable(),
  drawdownDays: z.union([z.literal(20), z.literal(60), z.literal(120)]),
  minDrawdownPct: pct,
  maxDrawdownPct: pct,
  requireMa20: z.boolean(),
  relativeStrength: z.enum(["none", "20", "20/60/120"]),
  industryQuery: z.string().trim().max(100),
  marketTrendRule: z.enum(["observe","not-bearish","bullish"]).optional(),
  sectorTrendRule: z.enum(["observe","positive-momentum","improving","leading"]).optional()
}).superRefine((s, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({code:"custom", path:[path], message});
  if (s.coreTargetPct + s.satelliteMaxPct > 100) issue("satelliteMaxPct", "核心目標與衛星上限合計不可超過100%。");
  if (s.positionMaxPct > s.satelliteMaxPct || s.sectorMaxPct > s.satelliteMaxPct) issue("positionMaxPct", "衛星單檔／產業上限不得超過衛星總上限。");
  if (s.minDrawdownPct > s.maxDrawdownPct) issue("minDrawdownPct", "回撤下限不得高於上限。");
  if (s.coreTargetPct > 0 && !s.coreSymbols.length) issue("coreSymbols", "請先指定至少一個核心標的。");
  if (new Set(s.coreSymbols).size !== s.coreSymbols.length) issue("coreSymbols", "核心代號不可重複。");
});
export type PersonalStrategy = z.infer<typeof personalStrategySchema>;
export const DEFAULT_PERSONAL_STRATEGY: PersonalStrategy = {
  version:1, name:"核心＋波段", objective:"balanced", notes:"",
  monthlyBudgetTwd:0, coreSymbols:[], coreTargetPct:90, satelliteMaxPct:5,
  positionMaxPct:3, sectorMaxPct:5, maxPe:30, minRevenueYoy:0,
  drawdownDays:60,minDrawdownPct:0,maxDrawdownPct:25,requireMa20:true,
  relativeStrength:"20/60/120",industryQuery:""
};
export const OBJECTIVES = {
  balanced:"核心＋波段", growth:"成長動能", value:"合理估值", rebound:"跌深轉強"
} as const;
export function objectivePreset(objective: PersonalStrategy["objective"]): Pick<PersonalStrategy,"objective"|"maxPe"|"minRevenueYoy"|"drawdownDays"|"minDrawdownPct"|"maxDrawdownPct"|"requireMa20"|"relativeStrength"> {
  const shared = {objective,drawdownDays:60 as const,requireMa20:true};
  if(objective==="value") return {...shared,maxPe:18,minRevenueYoy:0,minDrawdownPct:0,maxDrawdownPct:35,relativeStrength:"none"};
  if(objective==="rebound") return {...shared,maxPe:30,minRevenueYoy:0,minDrawdownPct:15,maxDrawdownPct:45,relativeStrength:"20"};
  if(objective==="growth") return {...shared,maxPe:40,minRevenueYoy:10,minDrawdownPct:0,maxDrawdownPct:20,relativeStrength:"20/60/120"};
  return {...shared,maxPe:30,minRevenueYoy:0,minDrawdownPct:0,maxDrawdownPct:25,relativeStrength:"20/60/120"};
}

// A prior profile imported from the original release has unknown effective
// time. Keep null instead of inventing a timestamp before any actual trade.
export const personalStrategyRevisionSchema=z.object({
 revision:z.number().int().positive().max(500),
 savedAt:z.iso.datetime().nullable(),
 reason:z.string().max(500),
 profile:personalStrategySchema
});
export type PersonalStrategyRevision=z.infer<typeof personalStrategyRevisionSchema>;
export const personalStrategyRevisionsSchema=z.array(personalStrategyRevisionSchema).max(500).superRefine((rows,ctx)=>{
 for(const [i,row] of rows.entries()){
   const prior=rows[i-1];
   if(row.revision!==i+1||(row.savedAt===null&&i!==0)||(prior?.savedAt&&row.savedAt&&row.savedAt<prior.savedAt))ctx.addIssue({code:"custom",path:[i],message:"個人策略版本順序錯誤"});
 }
});
