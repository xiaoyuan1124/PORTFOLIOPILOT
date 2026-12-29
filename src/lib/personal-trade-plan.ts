import {personalPlanRecordSchema} from "./personal-plan-record-schema";
import type {AppState, EtfComposition, Holding} from "./types";
import type {PersonalStrategy} from "./personal-strategy-schema";
import {assessPersonalPortfolio, personalHoldingKey, groupStrategySectors, canonicalStrategySector} from "./personal-strategy";
import {holdingValueTwd} from "./calc";
import {calculatePortfolioRisk} from "./portfolio-risk";

export type PlanSecurity = Pick<Holding,"market"|"symbol"|"name"|"type"|"sector">;
export type TradePlanInput = {
  security: PlanSecurity;
  referencePrice: number;
  quantity: number;
  addedCapitalTwd: number;
  stopLossPct: number;
  feeBps: number;
  slippageBps: number;
  sellTaxBps: number;
};
type Limit={label:string;shares:number};
const eps=1e-7;
const nonnegative=(n:number)=>Number.isFinite(n)&&n>=0;
const capped=(n:number,max:number)=>nonnegative(n)&&n<=max;
const floorSafe=(n:number)=>Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Math.floor(n+1e-9)));

/**
 * Hypothetical buy only. Uses recorded cash in matching currency, plus
 * explicitly assumed new capital. No trade, cash or inventory mutation.
 * All holdings (including cash) are marked using their recorded prices;
 * new shares are marked at the user-entered reference price. Fees and
 * slippage reduce gross assets. Cross-account cash is NOT executable cash.
 */
export function assessTradePlan(state:AppState,strategy:PersonalStrategy,input:TradePlanInput,compositions:EtfComposition[]=state.etfCompositions){
 const {security,referencePrice,quantity,addedCapitalTwd,stopLossPct,feeBps,slippageBps,sellTaxBps}=input;
 if(!["stock","etf"].includes(security.type)||!(/^[A-Z0-9.\-]{1,16}$/i.test(security.symbol.trim()))||!["TW","US"].includes(security.market)||!Number.isFinite(referencePrice)||referencePrice<=0||!Number.isSafeInteger(quantity)||quantity<1||
   !capped(addedCapitalTwd,1e9)||!capped(stopLossPct,99)||!capped(feeBps,500)||!capped(slippageBps,500)||!capped(sellTaxBps,500)||!Number.isFinite(state.usdTwd)||state.usdTwd<=0)throw Error("請確認標的、整數股數、價格、資金與費用假設。");
 const key=personalHoldingKey(security);
 const core=strategy.coreSymbols.includes(key);
 const matching=state.holdings.filter(h=>h.type!=="cash"&&personalHoldingKey(h)===key);
 if(matching.some(h=>h.type!==security.type))throw Error("標的類型與現有持股不一致。");
 if(security.type==="stock"&&matching.some(h=>canonicalStrategySector(h.sector)!=="未分類"&&canonicalStrategySector(h.sector)!==canonicalStrategySector(security.sector)))throw Error("產業與現有部位資料不一致，請先核對分類。");
 const before=assessPersonalPortfolio(state,strategy,compositions);
 if(!Number.isFinite(before.total)||before.total<0||before.missingPrice)throw Error("請先核對持股價值與匯率。");
 const currency=security.market==="US"?"USD":"TWD";
 const fx=currency==="USD"?state.usdTwd:1;
 const cash=state.holdings.filter(h=>h.type==="cash"&&h.currency===currency).reduce((n,h)=>n+holdingValueTwd(h,state.usdTwd),0);
 const totalBase=before.total+addedCapitalTwd;
 const fee=feeBps/10000,slip=slippageBps/10000,tax=sellTaxBps/10000;
 const valueUnit=referencePrice*fx;
 const costUnit=valueUnit*(1+slip)*(1+fee);
 const friction=costUnit-valueUnit;
 const lossAt=(pct:number)=>costUnit-valueUnit*(1-pct/100)*(1-slip)*(1-fee-tax);
 const lossUnit=stopLossPct>0?lossAt(stopLossPct):null;
 const stressPct=stopLossPct>0?Math.min(100,Math.max(stopLossPct*2,stopLossPct+5)):null;
 const stressUnit=stressPct!==null?lossAt(stressPct):null;
 const lossBudget=strategy.maxTradeLossTwd??0;
 const available=cash+addedCapitalTwd;
 const limits:Limit[]=[{label:"記錄現金＋假設新增本金",shares:floorSafe(available/costUnit)}];
 const ratioCap=(value:number,increment:number,pct:number)=>{
   const cap=pct/100,remaining=cap*totalBase-value,perShare=increment+cap*friction;
   if(remaining < -eps)return 0;
   return perShare>0?floorSafe(remaining/perShare):Number.MAX_SAFE_INTEGER;
 };
 const current=before.rows.find(r=>r.key===key)?.valueTwd??0;
 const simulated:Holding={...security,id:"personal-plan-preview",quantity:1,price:referencePrice,averageCost:referencePrice,currency};
 const candidateExposure=calculatePortfolioRisk([simulated],compositions,state.usdTwd);
 const groupedCandidate=groupStrategySectors(candidateExposure.sectorExposures);
 const knownCandidate=groupedCandidate.filter(x=>x.label!=="未分類");
 const existingUnknownTwd=before.total*before.unknownSectorPct/100;
 const candidateUnknownTwd=candidateExposure.unresolvedEtfValueTwd+groupedCandidate.filter(x=>x.label==="未分類").reduce((n,x)=>n+x.valueTwd,0);
 const unknown= !core&&(existingUnknownTwd>eps||candidateUnknownTwd>eps);
 if(!core){
   limits.push({label:"衛星總上限",shares:ratioCap(before.satellite,valueUnit,strategy.satelliteMaxPct)});
   // All existing positions/industries must stay under the limit after fees;
   // no new buy can use an already-breached aggregate limit as free space.
   for(const row of before.rows.filter(r=>r.role==="satellite")){
     limits.push({label:"衛星單檔 "+row.key,shares:ratioCap(row.valueTwd,row.key===key?valueUnit:0,strategy.positionMaxPct)});
   }
   if(!matching.length)limits.push({label:"新衛星單檔上限",shares:ratioCap(0,valueUnit,strategy.positionMaxPct)});
   const groups=new Set([...before.sectors.map(r=>r.key),...knownCandidate.map(r=>r.key)]);
   for(const sector of groups){
     limits.push({label:"衛星產業 "+sector,shares:ratioCap(before.sectors.find(r=>r.key===sector)?.valueTwd??0,knownCandidate.find(r=>r.key===sector)?.valueTwd??0,strategy.sectorMaxPct)});
   }
   if(lossBudget>0&&lossUnit!==null)limits.push({label:"單筆計畫虧損額度",shares:floorSafe(lossBudget/lossUnit)});
 }
 const upperBound=Math.min(...limits.map(x=>x.shares));
 const riskMissing=!core&&(lossBudget<=0||lossUnit===null);
 const stopMismatch=!core&&(strategy.plannedStopPct??0)>0&&Math.abs(stopLossPct-strategy.plannedStopPct!)>eps;
 const checkMissing=!core&&(unknown||riskMissing||stopMismatch);
 const totalAfter=totalBase-quantity*friction;
 if(!Number.isFinite(totalAfter)||totalAfter<=0||!Number.isFinite(quantity*costUnit)||!Number.isFinite(quantity*valueUnit))throw Error("試算金額超出有效範圍。");
 const coreAfter=before.core+(core?quantity*valueUnit:0);
 const satelliteAfter=before.satellite+(core?0:quantity*valueUnit);
 const positionAfter=current+quantity*valueUnit;
 const breaches=limits.filter(l=>quantity>l.shares);
 const pct=(x:number)=>x/totalAfter*100;
 return {
  key,core,before,totalAfter,coreAfterPct:pct(coreAfter),satelliteAfterPct:pct(satelliteAfter),positionAfterPct:pct(positionAfter),
  cashAfterTwd:available-quantity*costUnit,notionalTwd:quantity*valueUnit,buyOutlayTwd:quantity*costUnit,
  plannedLossTwd:lossUnit!==null?quantity*lossUnit:null,stressLossTwd:stressUnit!==null?quantity*stressUnit:null,stressPct,
  limits:limits.filter(x=>x.shares!==Number.MAX_SAFE_INTEGER).sort((a,b)=>a.shares-b.shares||a.label.localeCompare(b.label)),
  upperBound,verifiedShares:checkMissing?null:upperBound,breaches,
  status:breaches.length?"over":checkMissing?"unknown":"within",
  unknown,riskMissing,stopMismatch,coreBelow:!core&&pct(coreAfter)+eps<strategy.coreTargetPct,
  // Even when gates pass, cash may be in a different account or unsettled.
  untrackedSettlement:before.untrackedSettlement
 } as const;
}

/** Explicitly save a pretrade hypothesis in the existing local journal.
 * No activity/inventory effect and no automatic matching to future trades. */
export function buildTradePlanJournal(state:AppState,strategy:PersonalStrategy,input:TradePlanInput,result:ReturnType<typeof assessTradePlan>,id:string,date:string,intent:string,savedAt:string){
 if(!Number.isFinite(Date.parse(savedAt))||new Date(Date.parse(savedAt)+8*3600_000).toISOString().slice(0,10)!==date)throw Error("計畫日期與儲存時間不一致。");
 const rationale=intent.trim();
 if(!rationale||rationale.length>1500)throw Error("請先填寫交易理由（1–1500 字）。");
 if(state.journal.some(n=>n.id===id)||state.personalTradePlans?.some(p=>p.id===id))throw Error("此計畫已記錄。");
 const revision=state.personalStrategyRevisions?.at(-1);
 const version=revision?"v"+revision.revision:"舊版未記錄";
 const money=(v:number|null)=>v===null?"未設定":v.toFixed(2)+" TWD";
 const notes=[
  "此為交易前假設，未下單、未記帳；不是實際成交或風險保證。",
  "策略："+strategy.name+" · "+version+" · "+(result.core?"核心":"衛星"),
  "交易理由："+rationale,
  "市場／標的："+result.key+"；假設價格 "+input.referencePrice+"；整數股數 "+input.quantity,
  "產業："+input.security.sector+"；假設新增本金 "+money(input.addedCapitalTwd),
  "手續費／滑價／賣出稅（bps）："+input.feeBps+"/"+input.slippageBps+"/"+input.sellTaxBps,
  "預估成本 "+money(result.buyOutlayTwd)+"；計畫損失 "+money(result.plannedLossTwd)+"；壓力損失 "+money(result.stressLossTwd),
  "計畫停損 "+input.stopLossPct+"%；個人單筆損失門檻 "+money(strategy.maxTradeLossTwd??null),
  "檢核結果："+(result.status==="within"?"通過數值門檻":result.status==="over"?"超出限額":"風險資料不足")+"；上限股數 "+(result.verifiedShares??"尚未確認"),
  "核心／衛星試算後："+result.coreAfterPct.toFixed(2)+"%／"+result.satelliteAfterPct.toFixed(2)+"%",
  "規則快照："+JSON.stringify(strategy),
  "超限："+(result.breaches.map(x=>x.label).join("、")||"無")+"；未知產業："+(result.unknown?"有":"無")+"；停損規則不同："+(result.stopMismatch?"是":"否")
 ];
 const record=personalPlanRecordSchema.parse({id,savedAt,key:result.key,revision:revision?.revision??null,profile:strategy,maxEntryPrice:input.referencePrice,maxQuantity:input.quantity,plannedOutlayTwd:result.buyOutlayTwd,plannedLossTwd:result.plannedLossTwd,stopPct:input.stopLossPct,feeBps:input.feeBps,slippageBps:input.slippageBps,sellTaxBps:input.sellTaxBps,preflight:result.status});
 if((state.personalTradePlans?.length??0)>=5000)throw Error("交易前計畫已達本機上限。");
 notes.push("本人確認假設價格及股數為日後成交核對上限；預估成本為比較基準。");
 return {...state,personalTradePlans:[record,...(state.personalTradePlans??[])],journal:[{id,date,symbol:input.security.symbol.trim().toUpperCase(),title:"[策略交易計畫] "+result.key,thesis:notes.join("\n"),invalidation:"計畫停損幅度 "+input.stopLossPct+"%；若策略、價格、資金或基本面改變，重新檢核。跳空可能使實際損失超過計畫。"},...state.journal]};
}
