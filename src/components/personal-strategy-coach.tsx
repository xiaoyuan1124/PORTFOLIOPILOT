"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Target,Compass,SlidersHorizontal,ArrowRight,Search,ShieldCheck} from "lucide-react";
import {Button,GhostButton,Badge,Card,CardContent} from "./ui";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import {DEFAULT_PERSONAL_STRATEGY,OBJECTIVES,objectivePreset,personalStrategySchema,type PersonalStrategy} from "@/lib/personal-strategy-schema";
import {assessPersonalPortfolio,personalHoldingKey,personalContributionPath} from "@/lib/personal-strategy";
import {scanPersonalStrategy,type PersonalScan} from "@/lib/personal-strategy-scan";
import {personalOpportunities,OPPORTUNITY_LABELS,type OpportunityStatus} from "@/lib/personal-opportunity";
import {QUADRANT_LABELS} from "@/lib/personal-market-context";
import {PersonalMarketContextView} from "./personal-market-context-view";
import {PersonalStrategyReview} from "./personal-strategy-review";
import {PersonalTradePlanner,PersonalPriceStudy} from "./personal-strategy-tools";
import {CandidateWatchAction} from "./candidate-watch-action";
import type {CoachResult} from "@/lib/personal-strategy";
import {savePersonalStrategyRevision} from "@/lib/personal-strategy-revision";
import type {AppState} from "@/lib/types";
const fmt=(n:number|null,digits=1)=>n===null?"—":n.toLocaleString("zh-TW",{maximumFractionDigits:digits});
const money=(n:number)=>"NT$"+fmt(n,0);
const field="min-w-0 space-y-1 text-xs font-medium";
const primary="min-h-11 rounded-lg border px-3 text-xs font-semibold";
const directions={empty:"先記錄實際持股，再評估配置。",reduce:"優先檢視超限部位，暫停新增衛星；不要以回本為前提。",core:"核心比例低於目標，優先評估新增本金補足核心。",verify:"先核對ETF成分與未分類曝險，再判斷是否有衛星空間。",review:"已記錄配置未觸發硬性限額；可研究候選，但不代表需要買進。"} as const;

export function PersonalStrategyLink({state,onOpen}:{state:AppState;onOpen:()=>void}){
 return <Card><CardContent className="flex min-w-0 flex-wrap items-center justify-between gap-3">
  <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><Target size={18}/><h3 className="font-semibold">我的投資策略</h3></div>
  <p className="mt-1 text-xs pp-readable-muted">{state.personalStrategy?state.personalStrategy.name+" · 策略選股、配置檢核與下一步":"設定核心配置與選股門檻，讓研究跟著你的目標。"}</p></div>
  <GhostButton onClick={onOpen}>開啟策略 <ArrowRight size={15}/></GhostButton>
 </CardContent></Card>;
}

export function PersonalPortfolioAssessment({state,strategy,onOpenRisk,onPlanCore,onReviewCandidates}:{state:AppState;strategy:PersonalStrategy;onOpenRisk?:()=>void;onPlanCore?:(key:string)=>void;onReviewCandidates?:()=>void}){
 const shared=useSharedExposure();
 const a=useMemo(()=>assessPersonalPortfolio(state,strategy,shared?.compositions??state.etfCompositions),[state,strategy,shared?.compositions]);
 const path=useMemo(()=>personalContributionPath(state,strategy,shared?.compositions??state.etfCompositions),[state,strategy,shared?.compositions]);
 const warning=a.missingPrice||a.total<=0;
 const slices=[{label:"核心",pct:a.corePct,color:"bg-emerald-700",target:"目標 "+strategy.coreTargetPct+"%"},{label:"衛星",pct:a.satellitePct,color:"bg-amber-500",target:"上限 "+strategy.satelliteMaxPct+"%"},{label:"已記錄現金",pct:a.cashPct,color:"bg-slate-400",target:"不推算未記錄現金"}];
 return <Card data-testid="personal-strategy-assessment"><CardContent className="space-y-3">
  <div className="flex items-center gap-2"><Compass size={18}/><h3 className="font-semibold">依策略檢視持倉</h3></div>
  <p className="text-xs pp-readable-muted">以已記錄部位市值（含已記錄現金）計算，不含待交割或未記錄銀行資金；價格／匯率沿用資產頁。</p>
  {state.dataMode==="demo"&&<Badge tone="warn">示範資料</Badge>}
  {a.untrackedSettlement&&<p className="text-xs pp-readable-muted">帳本有未追蹤交割的交易；以下不推算現金可用額。</p>}
  {a.missingPrice&&<p className="text-xs pp-readable-muted">以下比例僅供暫時參考，部分部位缺少有效價格。</p>}
  {a.total>0&&<><div className="flex h-3 overflow-hidden rounded-full bg-black/5 dark:bg-white/10" aria-label="持倉配置比例">{slices.map(x=><div key={x.label} className={x.color} style={{width:x.pct+"%"}}/>)}</div>
  <div className="grid grid-cols-3 gap-2">{slices.map(x=><div key={x.label} className="min-w-0"><p className="text-xs pp-readable-muted">{x.label}</p><strong className="text-lg tabular-nums">{fmt(x.pct)}%</strong><p className="text-[11px] pp-readable-muted">{x.target}</p></div>)}</div></>}
  <div className="rounded-xl border border-current/15 p-3">
    <p className="text-xs font-semibold pp-readable-muted">下一步</p>
    <p className="mt-1 text-sm font-semibold">{a.missingPrice?"有持股缺少價格，先補齊估值再執行調整。":directions[a.direction]}</p>
    {!warning&&<p className="mt-1 text-xs pp-readable-muted">固定現有總市值之下，核心配置差額 {money(a.coreGap)}；衛星超額 {money(a.satelliteExcess)}。不等於交易金額。</p>}
    {!warning&&<p className="text-xs pp-readable-muted">固定總市值的衛星剩餘上限 {money(Math.max(0,a.total*strategy.satelliteMaxPct/100-a.satellite))}；仍須通過單檔、產業與現金檢核。</p>}
    {path&&<div className="mt-2 border-t border-current/10 pt-2 space-y-1"><p className="text-xs font-semibold">假設本月新增本金 {money(path.budget)}</p><div className="grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs pp-readable-muted">優先補核心</p><strong>{money(path.core)}</strong></div><div><p className="text-xs pp-readable-muted">其餘先保留</p><strong>{money(path.reserve)}</strong></div></div><p className="text-xs pp-readable-muted">試算後核心 {fmt(path.corePct)}%，衛星 {fmt(path.satellitePct)}%；核心仍差 {money(path.remainingGap)}。{path.stillSatelliteOver?"衛星仍超上限，先檢視部位。":""}不假設必須花完預算；未計費用及現金可負擔性。</p></div>}
    {onPlanCore&&strategy.coreSymbols.length>0&&<div className="mt-2 space-y-2"><p className="text-xs font-semibold">指定核心 · 配置試算</p><p className="text-xs pp-readable-muted">核心 ETF 不需經過個股 Scanner；選擇標的後核對價格、費用與風險，不會執行交易。</p><div className="flex flex-wrap gap-1">{strategy.coreSymbols.map(key=><GhostButton key={key} className="min-h-11 text-xs" onClick={()=>onPlanCore(key)}>{key.split(":")[1]} 試算核心配置</GhostButton>)}</div></div>}
    {onReviewCandidates&&<GhostButton className="mt-2 min-h-11 w-full" onClick={onReviewCandidates}>檢視策略候選（不代表買進） <ArrowRight size={15}/></GhostButton>}
  </div>
  {strategy.coreSymbols.some(k=>!a.rows.some(r=>r.key===k))&&<p className="text-xs pp-readable-muted break-words">尚未記錄的指定核心：{strategy.coreSymbols.filter(k=>!a.rows.some(r=>r.key===k)).join("、")}。</p>}
  {a.rows.length>0&&<details open={a.rows.some(r=>r.overLimit)||undefined} className="rounded-xl border border-current/10 p-3"><summary className="cursor-pointer text-sm font-semibold">各部位配置（跨帳戶合併）</summary><div className="mt-2 divide-y divide-current/10">{a.rows.map(r=><div key={r.key} className="flex items-center justify-between gap-2 py-2 text-xs"><div className="min-w-0"><strong className="break-words">{r.key} {r.name}</strong><p className="pp-readable-muted">{r.role==="core"?"核心指定":"衛星"} · {money(r.valueTwd)}</p></div><div className="shrink-0 text-right"><span className="tabular-nums">{fmt(r.pct)}%</span>{r.overLimit&&<div><Badge tone="warn">超單檔上限</Badge></div>}</div></div>)}</div></details>}
  <details className="rounded-xl border border-current/10 p-3"><summary className="cursor-pointer text-sm font-semibold">衛星產業曝險（ETF穿透）</summary><div className="mt-2 space-y-2 text-xs">{a.sectors.map(r=><div key={r.key} className="flex justify-between gap-2"><span className="break-words">{r.label}</span><span className="shrink-0 tabular-nums">{fmt(r.pct)}% {r.overLimit?"· 超上限":""}</span></div>)}<p className="pp-readable-muted">未解析／未分類 {fmt(a.unknownSectorPct)}%；衛星產業上限 {strategy.sectorMaxPct}%。核心另於風險曝險頁查看；成分為快照估算。</p><SharedExposureNote/>{onOpenRisk&&<GhostButton className="w-full" onClick={onOpenRisk}>查看完整風險曝險</GhostButton>}</div></details>
 </CardContent></Card>;
}

export function PersonalStrategyScanner({state,strategy,onOpenStock,onEdit,onPlanCandidate,onChange}:{state:AppState;strategy:PersonalStrategy;onOpenStock?:(key:string)=>void;onEdit?:()=>void;onPlanCandidate?:(row:CoachResult,mode:"trade"|"study")=>void;onChange?:(state:AppState)=>boolean}){
 const [result,setResult]=useState<PersonalScan|null>(null);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [filter,setFilter]=useState<"match"|"missing"|"miss">("match");
 const [limit,setLimit]=useState(20);
 const [order,setOrder]=useState<"context"|"objective">("context");
 const [industry,setIndustry]=useState("");
 const [focus,setFocus]=useState<OpportunityStatus|null>(null);
 const shared=useSharedExposure();
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
 const held=new Set(state.holdings.filter(h=>h.type!=="cash").map(personalHoldingKey));
 const core=new Set(strategy.coreSymbols);
 async function run(){
   active.current?.abort();const c=new AbortController();active.current=c;
   setBusy(true);setError("");setResult(null);setProgress(null);setFilter("match");setLimit(20);setIndustry("");setFocus(null);
   try{const next=await scanPersonalStrategy(strategy,c.signal,(done,total)=>{if(!c.signal.aborted)setProgress({done,total});});if(!c.signal.aborted)setResult(next);}
   catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"研究掃描失敗");}
   finally{if(active.current===c){active.current=null;setBusy(false);}}
 }
 const opportunities=useMemo(()=>result?personalOpportunities(result.rows,strategy,state,result.context,shared?.compositions??state.etfCompositions,order):[],[result,strategy,state,shared?.compositions,order]);
 const inIndustry=opportunities.filter(o=>!industry||o.candidate.industry.trim()===industry);
 const shown=inIndustry.filter(o=>o.candidate.status===filter&&(!focus||o.status===focus));
 const industryOptions=useMemo(()=>[...new Set([...(result?.rows.map(r=>r.industry.trim())??[]),...(result?.context.sectors.status==="available"?result.context.sectors.rows.map(r=>r.industry):[])])].filter(Boolean).sort((a,b)=>a.localeCompare(b,"zh-Hant")),[result]);
 const heldPositions=[...new Map(state.holdings.filter(h=>h.type!=="cash").map(h=>[personalHoldingKey(h),h])).entries()];
 const heldResearch=useMemo(()=>{const map=new Map<string,(typeof opportunities)[number]|null>();for(const o of opportunities){const k="TW:"+o.candidate.code;map.set(k,map.has(k)?null:o);}return map;},[opportunities]);
 return <Card data-testid="personal-strategy-scanner" id="personal-strategy-scanner" className="scroll-mt-24"><CardContent className="space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Search size={18}/><h3 className="font-semibold">符合我的策略</h3></div>{onEdit&&<GhostButton onClick={onEdit}>策略設定</GhostButton>}</div>
  <p className="text-xs pp-readable-muted">{strategy.name} · {OBJECTIVES[strategy.objective]}。上市櫃普通股研究池（有官方營收辨識），不含ETF、美股。依已儲存規則排序，非預測報酬或買賣指令。</p>
  <div className="flex flex-wrap gap-1"><Badge>{strategy.maxPe>0?"PE ≤ "+strategy.maxPe:"不限制PE"}</Badge><Badge>{strategy.minRevenueYoy===null?"不限營收":"營收年增 ≥ "+strategy.minRevenueYoy+"%"}</Badge><Badge>{strategy.drawdownDays}日高點回撤 {strategy.minDrawdownPct}–{strategy.maxDrawdownPct}%</Badge>{strategy.requireMa20&&<Badge>站上MA20</Badge>}<Badge>RS {strategy.relativeStrength==="none"?"不限制":strategy.relativeStrength+"日"}</Badge>{strategy.marketTrendRule&&strategy.marketTrendRule!=="observe"&&<Badge>{strategy.marketTrendRule==="bullish"?"市場僅多頭":"市場排除空頭"}</Badge>}{strategy.sectorTrendRule&&strategy.sectorTrendRule!=="observe"&&<Badge>{strategy.sectorTrendRule==="positive-momentum"?"產業改善／領先":strategy.sectorTrendRule==="improving"?"產業僅改善":"產業僅領先"}</Badge>}</div>
  <Button className="w-full" onClick={()=>{if(busy){active.current?.abort();active.current=null;setBusy(false);setProgress(null);}else void run();}}>{busy?"取消掃描":"依策略掃描台股"}</Button>
  {busy&&<p role="status" className="text-xs">{progress?"已核對 "+progress.done+" / "+progress.total+" 檔":"讀取官方估值、營收及歷史行情…"}</p>}
  {error&&<p role="alert" className="text-xs break-words text-amber-700 dark:text-amber-300">{error}</p>}
  {result&&<>
    <div className="rounded-xl border border-current/15 p-3 text-xs space-y-1">
      <p>共同資料截點 <strong>{result.asOf}</strong> · 研究池 {result.universe} 檔</p>
      <p>行情最新：上市 {result.latest.TWSE}／上櫃 {result.latest.TPEx}</p>
      <p>月營收：上市 {result.latestPeriod.TWSE??"—"}／上櫃 {result.latestPeriod.TPEx??"—"}</p>
      {result.historical&&<Badge tone="warn">歷史共同截點，非最新交易訊號</Badge>}
      <p className="pp-readable-muted">來源：TWSE／TPEx 報價、估值、營收、歷史行情及加權指數。未還原收盤；回撤是截點收盤較區間最高收盤的跌幅，不是最大回撤。</p>
      <p className="pp-readable-muted">個股排序依據：{strategy.objective==="value"?"較低本益比":strategy.objective==="rebound"?"較深回撤":strategy.objective==="growth"?"較高營收年增":"較高20日相對強度"}；不表示投資報酬排名。</p>
    </div>
    <PersonalMarketContextView context={result.context} strategy={strategy} industry={industry} onIndustry={v=>{setIndustry(v);setFilter("match");setLimit(20);setFocus(null);}}/>
    {heldPositions.length>0&&<details className="rounded-xl border border-current/15 p-3" open><summary className="cursor-pointer text-sm font-semibold">現有持股 × 選股條件</summary><div className="mt-2 divide-y divide-current/10">{heldPositions.map(([key,h])=>{
      const o=h.market==="TW"&&h.type==="stock"?heldResearch.get(key):undefined;
      const r=o?.candidate;
      const isCore=core.has(key);
      return <div key={key} className="py-2 text-xs"><div className="flex flex-wrap items-center justify-between gap-1"><strong>{h.symbol} {h.name}</strong><Badge tone={isCore?"neutral":r?.status==="match"?"good":"warn"}>{isCore?"核心配置":r?.status==="match"?"符合":r?.status==="miss"?"未符合":r?"資料不足":"不在研究池"}</Badge></div><p className="mt-1 pp-readable-muted">{isCore?"核心不套用衛星進場條件。":r?r.reasons.join("；"):"ETF、美股、身份不明或缺少官方研究資料；僅檢核配置。"}</p>{!isCore&&o?.sector?.quadrant&&<p className="mt-1">產業{QUADRANT_LABELS[o.sector.quadrant]} · 20日超額 {fmt(o.sector.relative20,2)} pp</p>}{!isCore&&r?.status==="match"&&o&&<p className="mt-1 pp-readable-muted">{OPPORTUNITY_LABELS[o.status]}：{o.reasons.join("；")}</p>}</div>;
    })}</div><p className="mt-2 text-xs pp-readable-muted">進場條件未符合不等於賣出訊號；先核對持有理由與配置限額。</p></details>}
    <div className="rounded-xl border border-current/15 p-3 text-xs space-y-2" data-testid="personal-opportunity-summary"><strong className="text-sm">選股研究優先順序</strong>
      <div className="flex flex-wrap gap-1">{(["priority","watch","hold","unknown","core"] as const).map(k=><button type="button" key={k} className={primary+(focus===k?" bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]":" border-current/15")} aria-pressed={focus===k} onClick={()=>{setFilter("match");setFocus(v=>v===k?null:k);setLimit(20);}}>{OPPORTUNITY_LABELS[k]} {inIndustry.filter(o=>o.status===k).length}</button>)}</div>
      <label className={field}>排序方式<select className="field w-full" value={order} onChange={e=>{setOrder(e.target.value as "context"|"objective");setLimit(20);}}><option value="context">綜合：配置、趨勢與策略</option><option value="objective">原個股策略排序</option></select></label>
      <label className={field}>產業快篩<select className="field w-full" value={industry} onChange={e=>{setIndustry(e.target.value);setLimit(20);setFocus(null);}}><option value="">全部產業</option>{industryOptions.map(v=><option value={v} key={v}>{v}</option>)}</select></label>
      <p className="pp-readable-muted">點選狀態可專注該類候選；只有原個股門檻符合者才分層。綜合排序先看研究狀態，再依策略方向偏好產業象限，最後沿用個股排序。持倉依目前記錄，不重建歷史配置；比例空間是單一候選靜態檢核、不代表可下單金額。沒有預測報酬分數。</p>
    </div>
    <div className="grid grid-cols-3 gap-1">{(["match","miss","missing"] as const).map(f=><button type="button" className={primary+(filter===f?" bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]":" border-current/15")} aria-pressed={filter===f} key={f} onClick={()=>{setFilter(f);setLimit(20);setFocus(null);}}>{f==="match"?"個股符合":f==="miss"?"未符合":"資料不足"} {result.rows.filter(x=>x.status===f&&(!industry||x.industry.trim()===industry)).length}</button>)}</div>
    {!shown.length&&<p className="text-sm pp-readable-muted">此分類沒有標的；不需要為了產生推薦而降低門檻。</p>}
    <div className="space-y-2">{shown.slice(0,limit).map(o=>{const r=o.candidate;return <div key={r.market+":"+r.code} className="rounded-xl border border-current/15 min-w-0"><button type="button" disabled={!onOpenStock} onClick={()=>onOpenStock?.(r.market+":"+r.code)} className="w-full p-3 text-left text-xs min-w-0">
     <div className="flex flex-wrap items-center justify-between gap-1"><strong className="text-sm break-words">{r.code} {r.name}</strong><div className="flex gap-1">{held.has("TW:"+r.code)&&<Badge>已持有</Badge>}{core.has("TW:"+r.code)&&<Badge>核心</Badge>}<Badge tone={r.status==="match"?"good":"warn"}>{r.status==="match"?"符合個股條件":r.status==="miss"?"未符合":"資料不足"}</Badge></div></div>
     <p className="mt-1 pp-readable-muted">{r.industry} · {r.market}</p><p className="mt-1">PE {fmt(r.pe)} 倍 · 營收 {fmt(r.revenueYoy)}% · 回撤 {fmt(r.drawdownPct)}%</p><p>RS20 {fmt(r.rs20)}% · RS60 {fmt(r.rs60)}% · RS120 {fmt(r.rs120)}%</p>
     <p className="mt-1 break-words pp-readable-muted">{r.reasons.join("；")}</p>
     {r.status==="match"&&<div className="mt-2 space-y-1 border-t border-current/10 pt-2"><Badge tone={o.status==="priority"?"good":o.status==="hold"?"warn":"neutral"}>{OPPORTUNITY_LABELS[o.status]}</Badge>{o.sector?.quadrant&&<p>產業{QUADRANT_LABELS[o.sector.quadrant]} · 20日超額 {fmt(o.sector.relative20,2)} pp</p>}{o.roomPct!==null&&<p>衛星靜態比例空間 {fmt(o.roomPct,2)} 個百分點</p>}<p className="break-words pp-readable-muted">{o.reasons.join("；")}</p></div>}
    </button>{(onChange||onPlanCandidate&&r.status==="match")&&<div className="flex flex-wrap gap-1 px-3 pb-3"><CandidateWatchAction state={state} candidate={{code:r.code,name:r.name,venue:r.market,industry:r.industry,type:"stock"}} onChange={onChange}/>{onPlanCandidate&&r.status==="match"&&<><GhostButton className="flex-1 text-xs" onClick={()=>onPlanCandidate(r,"trade")}>買進前試算</GhostButton><GhostButton className="flex-1 text-xs" onClick={()=>onPlanCandidate(r,"study")}>歷史驗證</GhostButton></>}</div>}</div>;})}</div>
    {shown.length>limit&&<GhostButton className="w-full" onClick={()=>setLimit(n=>n+20)}>顯示更多</GhostButton>}
  </>}
 </CardContent></Card>;
}

export function PersonalStrategyCoach({state,onChange,onOpenRisk,onOpenStock}:{state:AppState;onChange:(state:AppState)=>boolean;onOpenRisk?:()=>void;onOpenStock?:(key:string)=>void}){
 const saved=state.personalStrategy;
 const [draft,setDraft]=useState<PersonalStrategy>(saved??DEFAULT_PERSONAL_STRATEGY);
 const [coreInput,setCoreInput]=useState((saved?.coreSymbols??[]).join(", "));
 const [editing,setEditing]=useState(!saved);
 const [feedback,setFeedback]=useState("");
 const [draftError,setDraftError]=useState("");
 const [reason,setReason]=useState("");
 const [tool,setTool]=useState<{row?:CoachResult;coreKey?:string;mode:"trade"|"study";id:number}|null>(null);
 function openTool(row:CoachResult,mode:"trade"|"study"){setTool(t=>({row,mode,id:(t?.id??0)+1}));window.requestAnimationFrame(()=>document.getElementById("personal-coach-tools")?.scrollIntoView({block:"start"}));}
 function openCore(coreKey:string){setTool(t=>({coreKey,mode:"trade",id:(t?.id??0)+1}));window.requestAnimationFrame(()=>document.getElementById("personal-coach-tools")?.scrollIntoView({block:"start"}));}
 function patch<K extends keyof PersonalStrategy>(key:K,value:PersonalStrategy[K]){setDraft(s=>({...s,[key]:value}));setDraftError("");}
 const num=(key:"monthlyBudgetTwd"|"coreTargetPct"|"satelliteMaxPct"|"positionMaxPct"|"sectorMaxPct"|"maxPe"|"minDrawdownPct"|"maxDrawdownPct"|"maxTradeLossTwd"|"plannedStopPct", label:string)=> <label className={field}>{label}<input className="field w-full" type="number" min="0" step="0.1" value={Number.isFinite(draft[key]??0)?(draft[key]??0):""} onChange={e=>patch(key,e.target.value===""?NaN:Number(e.target.value))}/></label>;
 function save(){
  const parsed=personalStrategySchema.safeParse({...draft,coreSymbols:coreInput.split(/[,，\s]+/).filter(Boolean)});
  if(!parsed.success){setDraftError(parsed.error.issues[0]?.message??"策略格式不正確");return;}
  try{if(onChange(savePersonalStrategyRevision(state,parsed.data,new Date().toISOString(),reason))){setTool(null);setDraft(parsed.data);setCoreInput(parsed.data.coreSymbols.join(", "));setEditing(false);setReason("");setFeedback("策略已套用；變更版本已保留於本機。");}}catch(e){setDraftError(e instanceof Error?e.message:"策略儲存失敗");}
 }
 return <section className="space-y-3 min-w-0" data-testid="personal-strategy-coach">
  <Card><CardContent className="space-y-3">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Target size={21}/><h2 className="text-lg font-semibold">我的投資策略</h2></div><Badge tone={saved?"good":"neutral"}>{saved?"已設定":"尚未設定"}</Badge></div>
    <p className="text-xs pp-readable-muted">將目標、核心與衛星比例以及篩選條件存入同一份本機策略。系統只執行結構化規則，不使用付費API、不自動下單。</p>
    {!editing&&saved&&<div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><strong className="break-words">{saved.name}</strong><p className="text-xs pp-readable-muted">{OBJECTIVES[saved.objective]} · 核心 {saved.coreTargetPct}% · 衛星上限 {saved.satelliteMaxPct}%</p></div><GhostButton onClick={()=>{setDraft(saved);setCoreInput(saved.coreSymbols.join(", "));setEditing(true);setFeedback("");}}>編輯策略 <SlidersHorizontal size={15}/></GhostButton></div>}
    {editing&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();save();}}>
      <label className={field}>策略名稱<input className="field w-full" value={draft.name} onChange={e=>patch("name",e.target.value)}/></label>
      <label className={field}>策略方向（切換將套用可再編輯的篩選預設）<select className="field w-full" value={draft.objective} onChange={e=>setDraft(s=>({...s,...objectivePreset(e.target.value as PersonalStrategy["objective"])}))}>{Object.entries(OBJECTIVES).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
      <label className={field}>投資想法與紀律（筆記，不會自動解讀為條件）<textarea rows={4} className="field w-full resize-y" placeholder="例：大盤為核心，波段尋找估值合理、跌深後相對轉強的股票…" value={draft.notes} onChange={e=>patch("notes",e.target.value)}/></label>
      <div className="grid grid-cols-2 gap-2">{num("monthlyBudgetTwd","每月投資預算（元）")}{num("coreTargetPct","核心比例目標 %")}{num("satelliteMaxPct","衛星實際持股上限 %")}{num("positionMaxPct","衛星單檔上限 %")}{num("sectorMaxPct","衛星產業上限 %")}{num("maxTradeLossTwd","單筆最大計畫虧損（TWD，0=未設定）")}{num("plannedStopPct","計畫停損幅度 %（0=未設定）")}</div>
      <label className={field}>核心標的（市場:代號，以逗號分隔）<textarea className="field w-full" rows={2} value={coreInput} onChange={e=>{setCoreInput(e.target.value);setDraftError("");}} placeholder="TW:0050, US:VT"/></label>
      <p className="text-xs pp-readable-muted">例如 009816 輸入 TW:009816、VOO 輸入 US:VOO。其他非現金部位皆歸入衛星；同標的跨帳戶合併。</p>
      {state.holdings.some(h=>h.type!=="cash")&&<div className="flex flex-wrap gap-1">{[...new Map(state.holdings.filter(h=>h.type!=="cash").map(h=>[personalHoldingKey(h),h])).entries()].map(([key,h])=><button key={key} type="button" className={primary+(coreInput.toUpperCase().split(/[,，\s]+/).includes(key)?" bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]":" border-current/15")} aria-pressed={coreInput.toUpperCase().split(/[,，\s]+/).includes(key)} onClick={()=>setCoreInput(v=>{const keys=v.toUpperCase().split(/[,，\s]+/).filter(Boolean);return (keys.includes(key)?keys.filter(x=>x!==key):[...keys,key]).join(", ");})}>{h.symbol} {h.name}</button>)}</div>}
      <div className="border-t border-current/10 pt-3 space-y-2"><h3 className="text-sm font-semibold">選股條件</h3><div className="grid grid-cols-2 gap-2">{num("maxPe","本益比上限（0=不限）")}<label className={field}>最低營收年增 %（留空不限）<input className="field w-full" type="number" value={draft.minRevenueYoy??""} onChange={e=>patch("minRevenueYoy",e.target.value===""?null:Number(e.target.value))}/></label>
      <label className={field}>高點回撤觀察期<select className="field w-full" value={draft.drawdownDays} onChange={e=>patch("drawdownDays",Number(e.target.value) as 20|60|120)}>{[20,60,120].map(n=><option key={n} value={n}>{n}交易日</option>)}</select></label>
      <label className={field}>相對加權指數強度<select className="field w-full" value={draft.relativeStrength} onChange={e=>patch("relativeStrength",e.target.value as PersonalStrategy["relativeStrength"])}><option value="none">不限</option><option value="20">近20日為正</option><option value="20/60/120">20／60／120日皆為正</option></select></label>
      {num("minDrawdownPct","回撤下限 %（正值）")}{num("maxDrawdownPct","回撤上限 %")}
      <label className={field+" col-span-2"}>產業關鍵字（選填）<input className="field w-full" placeholder="半導體" value={draft.industryQuery} onChange={e=>patch("industryQuery",e.target.value)}/></label></div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.requireMa20} onChange={e=>patch("requireMa20",e.target.checked)}/>要求收盤不低於20日均線</label>
      <div className="grid grid-cols-2 gap-2"><label className={field}>市場趨勢規則<select className="field w-full" value={draft.marketTrendRule??"observe"} onChange={e=>patch("marketTrendRule",e.target.value as PersonalStrategy["marketTrendRule"])}><option value="observe">僅觀察</option><option value="not-bearish">排除空頭排列</option><option value="bullish">僅多頭排列</option></select></label>
      <label className={field}>產業輪動規則<select className="field w-full" value={draft.sectorTrendRule??"observe"} onChange={e=>patch("sectorTrendRule",e.target.value as PersonalStrategy["sectorTrendRule"])}><option value="observe">僅觀察</option><option value="positive-momentum">改善或領先</option><option value="improving">僅改善（相對仍落後）</option><option value="leading">僅領先</option></select></label></div><p className="text-xs pp-readable-muted">僅適用衛星候選研究；缺少同截點市場或產業資料時列待核對，不把它當作規則通過。不是自動交易條件。</p></div>
      <label className={field}>本次策略修改原因（選填）<input className="field w-full" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="例如：提高風險紀律，而非追逐近期績效"/></label>
      {draftError&&<p role="alert" className="text-xs break-words text-amber-700 dark:text-amber-300">{draftError}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" className="flex-1">儲存並套用</Button>{saved&&<GhostButton type="button" onClick={()=>{setDraft(saved);setCoreInput(saved.coreSymbols.join(", "));setEditing(false);setDraftError("");}}>取消</GhostButton>}</div>
    </form>}
    {feedback&&<p role="status" className="text-xs pp-readable-muted">{feedback}</p>}
    {!editing&&saved?.notes&&<p className="whitespace-pre-wrap break-words text-xs pp-readable-muted">{saved.notes}</p>}
    {Boolean(state.personalStrategyRevisions?.length)&&<details className="rounded-xl border border-current/10 p-3"><summary className="cursor-pointer text-sm font-semibold">策略版本紀錄（{state.personalStrategyRevisions!.length}）</summary><div className="mt-2 space-y-2">{[...state.personalStrategyRevisions!].reverse().map(revision=><details key={revision.revision} className="rounded-lg border border-current/10 p-2"><summary className="cursor-pointer text-xs font-medium">v{revision.revision} · {revision.profile.name} · {revision.savedAt?new Date(revision.savedAt).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"}):"舊版生效日未知"}{revision.revision===state.personalStrategyRevisions!.length?" · 目前":""}</summary><p className="mt-1 text-xs break-words">{revision.reason||"未填修改原因"}</p><p className="text-xs pp-readable-muted">核心 {revision.profile.coreTargetPct}%／衛星上限 {revision.profile.satelliteMaxPct}% · PE {revision.profile.maxPe||"不限"} · 回撤 {revision.profile.minDrawdownPct}–{revision.profile.maxDrawdownPct}% · 風險額度 {revision.profile.maxTradeLossTwd??0}</p><p className="text-xs pp-readable-muted break-words">{revision.profile.coreSymbols.join("、")}</p><p className="text-xs pp-readable-muted whitespace-pre-wrap break-words">{revision.profile.notes}</p></details>)}</div><p className="mt-2 text-xs pp-readable-muted">只記錄實際儲存的策略；不以現在的規則回溯判定當時的交易。</p></details>}
  </CardContent></Card>
  {saved?<><PersonalPortfolioAssessment state={state} strategy={saved} onOpenRisk={onOpenRisk} onPlanCore={openCore} onReviewCandidates={()=>document.getElementById("personal-strategy-scanner")?.scrollIntoView({block:"start"})}/><PersonalStrategyScanner key={JSON.stringify(saved)} state={state} strategy={saved} onOpenStock={onOpenStock} onPlanCandidate={openTool} onChange={onChange}/><div id="personal-coach-tools" className="space-y-3 scroll-mt-24"><PersonalTradePlanner key={JSON.stringify(saved)+":trade:"+(tool?.mode==="trade"?tool.id:0)} state={state} strategy={saved} candidate={tool?.mode==="trade"?tool.row:undefined} plannedCoreKey={tool?.mode==="trade"?tool.coreKey:undefined} expanded={tool?.mode==="trade"} onChange={onChange}/><PersonalPriceStudy key={JSON.stringify(saved)+":study:"+(tool?.mode==="study"?tool.id:0)} state={state} strategy={saved} candidate={tool?.mode==="study"?tool.row:undefined} expanded={tool?.mode==="study"}/></div><PersonalStrategyReview state={state} onChange={onChange}/></>:<p className="flex items-center gap-2 text-xs pp-readable-muted"><ShieldCheck size={16}/>儲存規則後才開始評估，既有持倉不會被任何自動修改。</p>}
 </section>;
}
