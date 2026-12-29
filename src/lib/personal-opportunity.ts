import type {AppState,EtfComposition} from "./types";
import type {PersonalStrategy} from "./personal-strategy-schema";
import {assessPersonalPortfolio,canonicalStrategySector,personalHoldingKey,rankCoachCandidates,type CoachResult} from "./personal-strategy";
import {QUADRANT_LABELS,TREND_LABELS,type PersonalMarketContext,type SectorContextRow,type SectorQuadrant} from "./personal-market-context";

export type OpportunityStatus="priority"|"watch"|"hold"|"unknown"|"core"|"unmatched";
export type PersonalOpportunity={
 candidate:CoachResult;status:OpportunityStatus;reasons:string[];
 sector:SectorContextRow|null;roomPct:number|null
};
export const OPPORTUNITY_LABELS={priority:"優先研究",watch:"觀察轉強",hold:"暫不新增衛星",unknown:"待核對",core:"核心另行評估",unmatched:"未通過個股門檻"} as const;
const EPS=1e-7;
const statusRank:Record<OpportunityStatus,number>={priority:0,watch:1,unknown:2,hold:3,core:4,unmatched:5};

export function rotationPreference(quadrant:SectorQuadrant|null|undefined,objective:PersonalStrategy["objective"]){
 // Directional preference, not a fitted expected-return score.
 if(quadrant==="improving")return objective==="rebound"?0:objective==="value"?0:1;
 if(quadrant==="leading")return objective==="rebound"?1:0;
 if(quadrant==="weakening")return 2;
 if(quadrant==="lagging")return 3;
 return 4;
}

function sectorRulePass(rule:PersonalStrategy["sectorTrendRule"],q:SectorQuadrant){
 return !rule||rule==="observe"||rule==="positive-momentum"&&(q==="improving"||q==="leading")||rule===q;
}

/** Context does not override any of the user's original stock gates. Current
 * recorded allocation is a separate check; no inferred liquidity, target price,
 * expected return, or automatic execution. */
export function personalOpportunities(rows:CoachResult[],strategy:PersonalStrategy,state:AppState,context:PersonalMarketContext,compositions:EtfComposition[]=state.etfCompositions,order:"context"|"objective"="context"):PersonalOpportunity[]{
 const assessment=assessPersonalPortfolio(state,strategy,compositions);
 const positions=new Map(assessment.rows.map(r=>[r.key,r]));
 const sectors=new Map(assessment.sectors.map(r=>[r.key,r]));
 const rotations=new Map(context.sectors.status==="available"?context.sectors.rows.map(r=>[r.industry,r]):[]);
 const core=new Set(strategy.coreSymbols);
 const codes=new Map<string,number>();rows.forEach(r=>codes.set(r.code,(codes.get(r.code)??0)+1));
 const trend=context.market.status==="available"?context.market.regime:null;
 const validAllocation=Number.isFinite(assessment.total)&&assessment.total>0&&!assessment.missingPrice&&Number.isFinite(state.usdTwd)&&state.usdTwd>0&&
  [assessment.satellitePct,assessment.corePct,assessment.unknownSectorPct,...assessment.rows.map(r=>r.pct),...assessment.sectors.map(r=>r.pct)].every(Number.isFinite);
 const base=rankCoachCandidates(rows,strategy.objective);
 const opportunities=base.map((c):PersonalOpportunity=>{
  const key="TW:"+c.code,sector=context.sectors.status==="available"&&c.revenuePeriod===context.sectors.classificationPeriod&&c.asOf===context.sectors.asOf?rotations.get(c.industry.trim())??null:null;
  const start={candidate:c,sector,roomPct:null};
  if(c.status!=="match")return {...start,status:"unmatched",reasons:c.reasons};
  if(codes.get(c.code)!==1||state.holdings.some(h=>personalHoldingKey(h)===key&&h.type!=="stock"))return {...start,status:"unknown",reasons:["代號或持倉類型有歧義，先核對標的身份。"]};
  if(core.has(key))return {...start,status:"core",reasons:["已設定為核心；波段市場／產業篩選不作為核心買賣規則。"]};
  const blocked:string[]=[],unknown:string[]=[],caution:string[]=[];
  let roomPct:number|null=null;
  const industry=canonicalStrategySector(c.industry);
  const inconsistentSector=state.holdings.some(h=>personalHoldingKey(h)===key&&h.type==="stock"&&canonicalStrategySector(h.sector)!=="未分類"&&canonicalStrategySector(h.sector)!==industry);
  if(!validAllocation)unknown.push("現有淨值或報價不足，無法檢核持倉配置。");
  else{
   if(assessment.direction==="reduce")blocked.push("現有衛星部位超出策略限額，先檢視超限。");
   if(assessment.coreBelow)blocked.push("核心低於個人目標，優先評估補足核心。");
   if(assessment.unknownSectorPct>EPS)unknown.push("現有衛星產業曝險未完整辨識。");
   if(inconsistentSector)unknown.push("既有部位的產業與官方候選分類不同，先核對。");
   if(industry==="未分類"||["其他","其它"].includes(industry))unknown.push("候選產業尚未辨識。");
   else if(assessment.unknownSectorPct<=EPS&&!inconsistentSector){
    roomPct=Math.max(0,Math.min(strategy.satelliteMaxPct-assessment.satellitePct,strategy.positionMaxPct-(positions.get(key)?.pct??0),strategy.sectorMaxPct-(sectors.get(industry)?.pct??0)));
    if(roomPct<=EPS)blocked.push("衛星總額、單檔或產業上限已無比例空間。");
   }
  }
  const alignedTrend=context.market.asOf===c.asOf?trend:null;
  if(alignedTrend===null)unknown.push("共同截點的大盤趨勢資料不足。");
  else if(strategy.marketTrendRule==="bullish"&&alignedTrend!=="bullish"||strategy.marketTrendRule==="not-bearish"&&alignedTrend==="bearish")blocked.push("市場未符合個人趨勢規則（"+TREND_LABELS[alignedTrend]+"）。");
  else if(alignedTrend==="bearish")caution.push("大盤空頭排列；即使個股符合門檻，仍先觀察。");
  if(!sector||!sector.quadrant)unknown.push("同截點產業輪動或公司分類資料不足。");
  else if(!sectorRulePass(strategy.sectorTrendRule,sector.quadrant))blocked.push("產業"+QUADRANT_LABELS[sector.quadrant]+"，未符合個人輪動規則。");
  else if(sector.quadrant==="weakening"||sector.quadrant==="lagging")caution.push("產業"+QUADRANT_LABELS[sector.quadrant]+"，尚未確認動能改善。");
  const status=blocked.length?"hold":unknown.length?"unknown":caution.length?"watch":"priority";
  return {candidate:c,sector,roomPct,status,reasons:[...blocked,...unknown,...caution,...(status==="priority"?["個股門檻、目前配置及同截點市場／產業研究皆未觸發上述限制；僅研究排序。"]:[])]};
 });
 if(order==="objective")return opportunities;
 // Preserve original objective order within the same tier and quadrant
 // preference; never let context promote a failing stock gate.
 return opportunities.sort((a,b)=>{
  if(a.candidate.status!==b.candidate.status)return (a.candidate.status==="match"?0:a.candidate.status==="miss"?1:2)-(b.candidate.status==="match"?0:b.candidate.status==="miss"?1:2);
  if(a.candidate.status!=="match")return 0;
  return statusRank[a.status]-statusRank[b.status]||rotationPreference(a.sector?.quadrant,strategy.objective)-rotationPreference(b.sector?.quadrant,strategy.objective);
 });
}
