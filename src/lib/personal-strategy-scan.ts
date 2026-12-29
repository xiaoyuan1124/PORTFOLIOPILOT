import { researchQuotes, researchValuations, researchRevenue, researchBenchmarks, researchHistoryIndex } from "./research-data";
import { groupDecisionSymbols, loadDecisionHistoryGroup } from "./price-history-data";
import { buildCompanySnapshots } from "./company-snapshot";
import { cacheMarketFreshness,shouldRejectStaleClosingCache } from "./market-data";
import { benchmarkById } from "./benchmark";
import { normalizeDecisionPoints, taipeiDate } from "./stock-decision";
import { evaluateCoachCandidate, precheckCandidate, rankCoachCandidates, type CoachCandidate, type CoachResult } from "./personal-strategy";
import {alignPersonalSectorContext,buildPersonalMarketTrend,loadPersonalSectorContext} from "./personal-market-context";
import type { PersonalStrategy } from "./personal-strategy-schema";

export async function scanPersonalStrategy(strategy:PersonalStrategy,signal:AbortSignal,onProgress:(done:number,total:number)=>void){
  const assertActive=()=>{if(signal.aborted)throw new DOMException("Aborted","AbortError");};
  assertActive();
  const [quotes,valuations,revenue,benchmarks,index,sectorCache]=await Promise.all([
    researchQuotes(true),researchValuations(true),researchRevenue(true),researchBenchmarks(true),researchHistoryIndex(true),loadPersonalSectorContext(signal).catch(()=>null)
  ]);
  assertActive();
  if(quotes.offlineFallback||index.offlineFallback)throw Error("離線資料不足以確認共同版本，請連線重試。");
  const today=taipeiDate(),latest=cacheMarketFreshness(quotes);
  const bm=benchmarkById(benchmarks,"TWSE:TAIEX-PRICE");
  const normalized=normalizeDecisionPoints(bm?.points.map(p=>[p.date,p.value] as const)??[],today);
  if(!index.endDate||!bm||!normalized.points.length||normalized.conflicts.length||!index.tradingDates?.length)throw Error("官方歷史交易日或加權指數無法核對。");
  const benchmark=new Map(normalized.points);
  const historyCalendar=new Set(index.tradingDates);
  const calendar=normalized.points.map(p=>p[0]).filter(d=>historyCalendar.has(d));
  // Use a common historical close rather than multiplying today's price by
  // yesterday's EPS proxy or pretending an older series is a live signal.
  const ends=[index.endDate,bm.asOf,today,latest.TWSE,latest.TPEx,...(["TWSE","TPEx"] as const).map(m=>valuations.sources.find(x=>x.name===m)?.asOf??null)];
  if(ends.some(x=>!x))throw Error("缺少上市／上櫃共同估值日期，暫不產生候選。");
  const asOf=(ends as string[]).sort()[0]!;
  if(!calendar.includes(asOf))throw Error("共同截點並非已核對交易日。");
  // A missing calendar session must not shrink the lookback silently.
  const officialCalendar=normalized.points.map(p=>p[0]).filter(d=>d<=asOf);
  const marketPeriod=new Map<string,string>();
  for(const r of revenue.rows){
    if(/^\d{4}-\d{2}$/.test(r.period)&&r.period<asOf.slice(0,7)&&r.period>(marketPeriod.get(r.market)??""))marketPeriod.set(r.market,r.period);
  }
  const market=buildPersonalMarketTrend(bm,asOf,index.tradingDates,today);
  const sectors=alignPersonalSectorContext(sectorCache,market,index.generatedAt,Object.fromEntries(marketPeriod),today);
  const snapshots=buildCompanySnapshots({quotes,revenue,valuations,strategies:[]});
  const countKeys=(rows:readonly {market:string;code:string}[])=>{
    const counts=new Map<string,number>();
    for(const r of rows){const k=r.market+":"+r.code;counts.set(k,(counts.get(k)??0)+1);}
    return counts;
  };
  const quoteCounts=countKeys(quotes.quotes);
  const valuationCounts=countKeys(valuations.rows);
  const revenueCounts=countKeys(revenue.rows);
  const candidates:CoachCandidate[]=snapshots.filter(r=>r.type==="stock"&&/^\d{4}$/.test(r.code)&&quoteCounts.get(r.market+":"+r.code)===1).map(r=>({
    market:r.market,code:r.code,name:r.name,industry:r.industry,asOf,latestQuoteDate:r.quote?.date??"",
    quoteClose:r.quote?.close??null,pe:r.valuation?.date===asOf&&valuationCounts.get(r.market+":"+r.code)===1?r.valuation.pe:null,
    revenueYoy:r.revenue&&r.revenue.period===marketPeriod.get(r.market)&&revenueCounts.get(r.market+":"+r.code)===1?r.revenue.yoyPct:null,
    revenuePeriod:r.revenue?.period??null
  }));
  const rows:CoachResult[]=[],pending:CoachCandidate[]=[];
  for(const c of candidates){
    const p=precheckCandidate(c,strategy);
    if(p.misses.length||p.missing.length)rows.push(evaluateCoachCandidate(c,strategy,null,[],benchmark));else pending.push(c);
  }
  const groups=groupDecisionSymbols(pending);
  const failed=(market:CoachCandidate["market"])=>index.failed.filter(x=>x.market===market).map(x=>x.date);
  const calendarMissing=officialCalendar.filter(d=>!historyCalendar.has(d));
  onProgress(rows.length,candidates.length);
  for(let i=0;i<groups.length;i+=3){
    assertActive();
    await Promise.all(groups.slice(i,i+3).map(async group=>{
      let histories:Awaited<ReturnType<typeof loadDecisionHistoryGroup>>=new Map();
      try{histories=await loadDecisionHistoryGroup(group,index,signal);}catch{assertActive();}
      assertActive();
      for(const c of group)rows.push(evaluateCoachCandidate(c,strategy,histories.get(c.market+":"+c.code)??null,officialCalendar,benchmark,[...failed(c.market),...calendarMissing]));
    }));
    onProgress(rows.length,candidates.length);
  }
  assertActive();
  return {rows:rankCoachCandidates(rows,strategy.objective),context:{market,sectors},asOf,latest,universe:candidates.length,latestPeriod:Object.fromEntries(marketPeriod),historical:asOf!==latest.TWSE||asOf!==latest.TPEx||asOf!==bm.asOf||asOf!==index.endDate||shouldRejectStaleClosingCache(quotes)};
}
export type PersonalScan=Awaited<ReturnType<typeof scanPersonalStrategy>>;
