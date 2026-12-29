import type {AppState} from "./types";
import type {BenchmarkSeries} from "./benchmark";
import {activityAmountTwd} from "./performance";
import {securitiesOnlyFlowTwd} from "./settlement-links";
import {linkedTradeArithmeticValid} from "./data-integrity";
import {dateKeySchema} from "./schema";
import {buildDecisionReview} from "./decision-review";
import {taipeiIsoDate} from "./personal-discipline";

/** Counterfactual matched-capital TWD scenario, not an investable strategy or
 * formal attribution. Observed snapshots have unknown exact recording times.
 * Opening-day flows are assumed included in the opening snapshot. */
export function matchedCapitalReview(state:AppState,series:BenchmarkSeries|null,today:string){
 const insufficient=(reason:string)=>({status:"insufficient" as const,reason});
 if(!series||series.id!=="TWSE:TAIEX-TR"||series.returnType!=="total_return"||series.provider!=="TWSE"||series.currency!=="TWD")return insufficient("缺少官方台股報酬指數。");
 const points=new Map<string,number>();
 for(const p of series.points){
  if(!dateKeySchema.safeParse(p.date).success||p.date>series.asOf||!Number.isFinite(p.value)||p.value<=0||points.has(p.date))return insufficient("報酬指數日期或數值異常。");
  points.set(p.date,p.value);
 }
 const count=new Map<string,number>();
 for(const s of state.snapshots)count.set(s.date,(count.get(s.date)??0)+1);
 const snapshots=state.snapshots.filter(s=>!s.origin&&!s.provisional&&dateKeySchema.safeParse(s.date).success&&s.date<today&&count.get(s.date)===1&&(!s.priceDate||s.priceDate===s.date)&&Number.isFinite(s.total)&&s.total>=0&&points.has(s.date)).sort((a,b)=>a.date.localeCompare(b.date));
 const start=snapshots.find(s=>s.total>0),end=snapshots.at(-1);
 if(!start||!end||start.date>=end.date)return insufficient("至少需要兩個不同交易日、與官方報酬指數日期相同的歷史實際淨值快照。排除今日、補算與暫定快照。");
 const seen=new Set<string>(),daily=new Map<string,number>();
 let netExternal=0,netScope=0,flowCount=0;
 for(const a of state.activities){
  if(!dateKeySchema.safeParse(a.date).success)return insufficient("記帳日期異常，無法確認資金流所屬區間。");
  if(a.date<=start.date||a.date>end.date)continue;
  if(seen.has(a.id))return insufficient("區間內含有重複記帳 ID。");
  seen.add(a.id);
  if(a.historicalTrade||(a.type==="buy"||a.type==="sell")&&(a.inventoryImpact?.kind!=="trade"||!linkedTradeArithmeticValid(a)))return insufficient("區間內有未連結庫存或算術不一致的歷史成交。");
  if(a.type==="deposit"||a.type==="withdrawal"){
   const amount=activityAmountTwd(a)*(a.type==="deposit"?1:-1);
   if(!Number.isFinite(amount)||a.amount<=0||(a.currency==="USD"&&(!Number.isFinite(a.fxRate)||a.fxRate<=0)))return insufficient("區間內存在無效出入金。");
   netExternal+=amount;daily.set(a.date,(daily.get(a.date)??0)+amount);flowCount++;
  }
  if(a.settlement?.status==="untracked"){
   const amount=securitiesOnlyFlowTwd(a);
   if(!Number.isFinite(amount)||a.currency!=="TWD"||!(a.type==="buy"||a.type==="sell")||Math.abs(amount-(a.type==="buy"?a.amount:-a.amount))>Math.max(1e-8,a.amount*1e-10))return insufficient("未追蹤交割的範圍資金流不一致。");
   netScope+=amount;daily.set(a.date,(daily.get(a.date)??0)+amount);flowCount++;
  }
 }
 let units=start.total/points.get(start.date)!;
 for(const [date,flow] of [...daily].sort(([a],[b])=>a.localeCompare(b))){
  const idx=points.get(date);
  if(!idx)return insufficient("資金流 "+date+" 缺少同日官方收盤報酬指數；不代填或假設成交日。");
  units+=flow/idx;
  if(!Number.isFinite(units)||units< -1e-10)return insufficient("假設指數組合無足夠資金承擔記錄的提款，不假設借款。");
  units=Math.max(0,units);
 }
 const flow=netExternal+netScope,benchmarkEnd=units*points.get(end.date)!;
 const actualPnl=end.total-start.total-flow,benchmarkPnl=benchmarkEnd-start.total-flow,residual=end.total-benchmarkEnd;
 if(![flow,actualPnl,benchmarkPnl,residual,benchmarkEnd].every(Number.isFinite))return insufficient("比較金額超出有效範圍。");
 return {status:"available" as const,start:start.date,end:end.date,startTotal:start.total,endTotal:end.total,benchmarkEnd,netExternal,netScope,flowCount,actualPnl,benchmarkPnl,residual,matchedSnapshots:snapshots.length,source:series.sourceUrl,asOf:series.asOf};
}

/** Accounting-only realized results classified with the strategy effective at
 * the date of sale; do not apply today's rules to historical transactions. */
export function historicalRoleReview(state:AppState,today:string){
 const report=buildDecisionReview(state,today);
 const revisions=state.personalStrategyRevisions??[];
 const groups=[{role:"core" as const,count:0,pnlTwd:0},{role:"satellite" as const,count:0,pnlTwd:0},{role:"unknown" as const,count:0,pnlTwd:0}];
 for(const s of report.sales){
  const prior=revisions.filter(r=>r.savedAt&&taipeiIsoDate(r.savedAt)<s.date).at(-1);
  const sameDay=revisions.some(r=>r.savedAt&&taipeiIsoDate(r.savedAt)===s.date);
  const role=!prior||sameDay?"unknown":prior.profile.coreSymbols.includes(s.market+":"+s.symbol.trim().toUpperCase())?"core":"satellite";
  const g=groups.find(g=>g.role===role)!;g.count++;g.pnlTwd+=s.pnlTwd;
 }
 return {groups,excluded:report.excluded,total:report.sales.length};
}
