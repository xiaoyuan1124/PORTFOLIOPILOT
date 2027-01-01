"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Calculator,History} from "lucide-react";
import {Badge,Button,Card,CardContent,GhostButton} from "./ui";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import {assessTradePlan,buildTradePlanJournal,type PlanSecurity,type TradePlanInput} from "@/lib/personal-trade-plan";
import type {CoachResult} from "@/lib/personal-strategy";
import {personalHoldingKey} from "@/lib/personal-strategy";
import type {PersonalStrategy} from "@/lib/personal-strategy-schema";
import type {AppState,Holding} from "@/lib/types";
import {loadPersonalPriceStudy} from "@/lib/personal-price-study-data";
import type {PriceStudyReport,PriceStudyWindow} from "@/lib/personal-price-study";
import {taipeiDate} from "@/lib/stock-decision";
import {DEFAULT_BACKTEST_COSTS} from "@/lib/strategy-backtest";

const fmt=(n:number|null,digits=1)=>n===null?"—":n.toLocaleString("zh-TW",{maximumFractionDigits:digits});
const money=(n:number|null)=>n===null?"—":"NT$"+fmt(n,0);
const pc=(n:number|null)=>n===null?"—":fmt(n,2)+"%";
const field="block min-w-0 space-y-1 text-xs font-medium";
const num=(v:string)=>v.trim()===""?NaN:Number(v);

export function PersonalTradePlanner({state,strategy,candidate,plannedCoreKey,expanded=false,onChange}:{state:AppState;strategy:PersonalStrategy;candidate?:CoachResult;plannedCoreKey?:string;expanded?:boolean;onChange?:(s:AppState)=>boolean}){
 const shared=useSharedExposure();
 const compositions=shared?.compositions??state.etfCompositions;
 const holdings=useMemo(()=>[...new Map(state.holdings.filter(h=>h.type!=="cash").map(h=>[personalHoldingKey(h),h])).values()],[state.holdings]);
 const plannedHeld=holdings.find(h=>personalHoldingKey(h)===plannedCoreKey);
 const unheldCore=Boolean(plannedCoreKey&&!plannedHeld);
 const coreMarket=plannedCoreKey?.startsWith("US:")?"US":"TW";
 const coreSymbol=plannedCoreKey?.split(":")[1]??"";
 const defaultSecurity:PlanSecurity=candidate?{market:"TW",symbol:candidate.code,name:candidate.name,sector:candidate.industry,type:"stock"}:plannedHeld??(unheldCore?{market:coreMarket,symbol:coreSymbol,name:"",sector:"未分類",type:"stock"}:holdings[0]??{market:"TW",symbol:"",name:"",sector:"未分類",type:"stock"});
 const [security,setSecurity]=useState<PlanSecurity>(defaultSecurity);
 const [selection,setSelection]=useState(candidate?"candidate":plannedHeld?personalHoldingKey(plannedHeld):unheldCore?"manual":holdings[0]?personalHoldingKey(holdings[0]):"manual");
 const [price,setPrice]=useState(candidate?String(candidate.close??candidate.quoteClose??""):plannedHeld?String(plannedHeld.price):unheldCore?"":holdings[0]?String(holdings[0].price):"");
 const [manualConfirmed,setManualConfirmed]=useState(!unheldCore);
 const [quantity,setQuantity]=useState("1"),[capital,setCapital]=useState("0"),[stop,setStop]=useState(String(strategy.plannedStopPct??0));
 const [fee,setFee]=useState(String(DEFAULT_BACKTEST_COSTS.feeBps)),[slip,setSlip]=useState(String(DEFAULT_BACKTEST_COSTS.slippageBps)),[tax,setTax]=useState(String(defaultSecurity.market==="TW"?(defaultSecurity.type==="stock"?30:10):0));
 const [calculated,setCalculated]=useState(false);
 const [intent,setIntent]=useState(""),[savedNote,setSavedNote]=useState(false),[saveError,setSaveError]=useState("");
 function invalidate(){setCalculated(false);setSavedNote(false);setSaveError("");}
 function choose(key:string){
  setSelection(key);invalidate();setManualConfirmed(false);
  const h=holdings.find(x=>personalHoldingKey(x)===key);
  if(key==="candidate"&&candidate){setSecurity({market:"TW",symbol:candidate.code,name:candidate.name,sector:candidate.industry,type:"stock"});setPrice(String(candidate.close??candidate.quoteClose??""));setTax("30");}
  else if(h){setSecurity(h);setPrice(String(h.price));setTax(h.market==="TW"?(h.type==="stock"?"30":"10"):"0");}
  else{setSecurity({market:"TW",symbol:"",name:"",sector:"未分類",type:"stock"});setPrice("");setTax("30");}
 }
 function fieldOf(label:string,value:string,change:(v:string)=>void){return <label className={field}>{label}<input className="field w-full" type="number" inputMode="decimal" step="any" min="0" value={value} onChange={e=>{change(e.target.value);invalidate();}}/></label>;}
 const outcome=useMemo(()=>{
  if(!calculated||selection==="manual"&&unheldCore&&!manualConfirmed)return null;
  try{const input:TradePlanInput={security:{...security,symbol:security.symbol.trim().toUpperCase(),name:security.name||security.symbol,sector:security.sector.trim()||"未分類"},referencePrice:num(price),quantity:num(quantity),addedCapitalTwd:num(capital),stopLossPct:num(stop),feeBps:num(fee),slippageBps:num(slip),sellTaxBps:num(tax)};return {input,result:assessTradePlan(state,strategy,input,compositions),error:null};}
  catch(e){return {result:null,error:e instanceof Error?e.message:"無法試算"};}
 },[calculated,state,strategy,security,price,quantity,capital,stop,fee,slip,tax,compositions,selection,unheldCore,manualConfirmed]);
 const r=outcome?.result;
 function savePlan(){if(!onChange||!outcome?.input||!r||savedNote)return;try{const now=new Date();const next=buildTradePlanJournal(state,strategy,outcome.input,r,crypto.randomUUID(),taipeiDate(now),intent,now.toISOString());if(onChange(next)){setSavedNote(true);setSaveError("");}}catch(e){setSaveError(e instanceof Error?e.message:"儲存失敗");}}
 return <Card data-testid="personal-trade-planner"><CardContent><details open={expanded||undefined}>
  <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-base font-semibold"><Calculator size={18}/>買進前風險試算</summary>
  <form className="space-y-3 pt-2" onSubmit={e=>{e.preventDefault();if(selection!=="manual"||!unheldCore||manualConfirmed)setCalculated(true);}}>
   <p className="text-xs pp-readable-muted">輸入假設成交條件，計算資金、配置及單筆新增部位風險。此試算不重驗個股、市場趨勢與產業輪動的研究條件，也不會下單、記帳或自動新增資金。</p>
   <label className={field}>試算標的<select className="field w-full" value={selection} onChange={e=>choose(e.target.value)}>{candidate&&<option value="candidate">{candidate.code} {candidate.name} · 策略研究候選</option>}{holdings.map(h=><option key={personalHoldingKey(h)} value={personalHoldingKey(h)}>{h.symbol} {h.name}</option>)}<option value="manual">輸入新標的</option></select></label>
   {selection==="candidate"&&candidate&&<p className="text-xs pp-readable-muted">研究截點 {candidate.asOf} · {candidate.status==="match"?"符合選股條件":"尚未符合或有缺值"}，非即時報價。須填入實際計畫價格。</p>}
   {selection==="manual"&&<><div className="grid grid-cols-2 gap-2"><label className={field}>市場<select className="field w-full" value={security.market} onChange={e=>{setSecurity(s=>({...s,market:e.target.value as Holding["market"]}));setTax(e.target.value==="TW"?(security.type==="stock"?"30":"10"):"0");setManualConfirmed(false);invalidate();}}> <option value="TW">台股</option><option value="US">美股</option></select></label><label className={field}>代號<input className="field w-full" value={security.symbol} onChange={e=>{setSecurity(s=>({...s,symbol:e.target.value}));setManualConfirmed(false);invalidate();}}/></label><label className={field}>標的類型<select className="field w-full" value={security.type} onChange={e=>{setSecurity(s=>({...s,type:e.target.value as "stock"|"etf"}));setTax(security.market==="TW"?(e.target.value==="stock"?"30":"10"):"0");setManualConfirmed(false);invalidate();}}><option value="stock">個股</option><option value="etf">ETF</option></select></label><label className={field}>產業（依本人確認）<input className="field w-full" value={security.sector} onChange={e=>{setSecurity(s=>({...s,sector:e.target.value}));setManualConfirmed(false);invalidate();}}/></label></div><p className="text-xs pp-readable-muted">手動輸入未驗證產業、交易資質與基本面；ETF 與已知部位依記錄成分計算。</p>{unheldCore&&<label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={manualConfirmed} onChange={e=>{setManualConfirmed(e.target.checked);invalidate();}}/>已核對新標的市場、類型與產業</label>}</>}
   <div className="grid grid-cols-2 gap-2">{fieldOf("假設股價（"+(security.market==="TW"?"TWD":"USD")+"）",price,setPrice)}{fieldOf("試算整數股數",quantity,setQuantity)}{fieldOf("假設新增本金（TWD）",capital,setCapital)}{fieldOf("計畫停損幅度 %（0=未設定）",stop,setStop)}</div>
   <p className="text-xs pp-readable-muted">最大單筆計畫虧損 {strategy.maxTradeLossTwd?money(strategy.maxTradeLossTwd):"未設定"}。僅計算新增股數的風險，不是整檔持倉的最大虧損。</p>
   <details className="rounded-lg border border-current/10 p-2"><summary className="min-h-9 cursor-pointer text-xs font-medium">費／滑價／稅假設：{fee}／{slip}／{tax} bps</summary><div className="mt-2 grid grid-cols-2 gap-2">{fieldOf("每邊手續費 bps",fee,setFee)}{fieldOf("每邊滑價 bps",slip,setSlip)}{fieldOf("賣出稅 bps",tax,setTax)}</div><p className="mt-2 text-xs pp-readable-muted">100 bps = 1%。固定比例假設；不含最低手續費、交易所特殊費率及整股限制，請按券商標的調整。</p></details>
   <Button type="submit" className="w-full" disabled={selection==="manual"&&unheldCore&&!manualConfirmed}>檢核這筆計畫</Button>
   {outcome?.error&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{outcome.error}</p>}
   {r&&<div data-testid="personal-trade-result" className="space-y-3 rounded-xl border border-current/15 p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><strong>{r.key} · {r.core?"核心":"衛星"}</strong><Badge tone={r.status==="within"?"good":"warn"}>{r.status==="over"?"超出試算限額":r.status==="unknown"?"需補齊風險資料":"通過已設定數值門檻"}</Badge></div>
     <div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs pp-readable-muted">預估買進成本（含費用及滑價）</p><strong>{money(r.buyOutlayTwd)}</strong></div><div><p className="text-xs pp-readable-muted">同幣別試算餘額</p><strong>{money(r.cashAfterTwd)}</strong></div><div><p className="text-xs pp-readable-muted">計畫停損損失</p><strong>{money(r.plannedLossTwd)}</strong></div><div><p className="text-xs pp-readable-muted">壓力跌幅 {pc(r.stressPct)}</p><strong>{money(r.stressLossTwd)}</strong></div></div>
     <div className="grid grid-cols-3 gap-2 text-xs"><div>核心前後<p className="font-semibold">{pc(r.before.corePct)} → {pc(r.coreAfterPct)}</p></div><div>衛星前後<p className="font-semibold">{pc(r.before.satellitePct)} → {pc(r.satelliteAfterPct)}</p></div><div>單檔試算後<p className="font-semibold">{pc(r.positionAfterPct)}</p></div></div>
     <p className="text-sm font-semibold">依已記錄數值的理論股數上限：{r.verifiedShares===null?"尚無法確認":fmt(r.verifiedShares,0)+" 股"}</p>
     {r.verifiedShares===null&&<p className="text-xs pp-readable-muted">已知數值門檻的暫定上限 {fmt(r.upperBound,0)} 股，但不足以判定符合策略。</p>}
     <details open={r.breaches.length>0||undefined}><summary className="min-h-9 cursor-pointer text-xs font-semibold">最嚴格的限制與詳細檢核</summary>{r.limits.slice(0,8).map(l=><div key={l.label} className="flex justify-between gap-2 border-b border-current/10 py-1 text-xs"><span>{l.label}</span><span className="shrink-0">{fmt(l.shares,0)} 股</span></div>)}{r.limits.length>8&&<p className="text-xs pp-readable-muted">其餘 {r.limits.length-8} 項已納入計算。</p>}</details>
     {r.coreBelow&&<p className="text-xs text-amber-800 dark:text-amber-300">核心配置仍低於策略目標；先檢視核心資金需求。</p>}
     {r.unknown&&<p className="text-xs text-amber-800 dark:text-amber-300">衛星產業存在未知曝險，無法確認產業上限。</p>}
     {r.riskMissing&&<p className="text-xs text-amber-800 dark:text-amber-300">請設定單筆風險額度及計畫停損幅度。</p>}
     {r.stopMismatch&&<p className="text-xs text-amber-800 dark:text-amber-300">本次停損幅度與已儲存策略不同，先核對規則。</p>}
     {r.untrackedSettlement&&<p className="text-xs text-amber-800 dark:text-amber-300">有未追蹤交割的交易，試算現金不等於可用交割款。</p>}
     <p className="text-xs pp-readable-muted">現金以同幣別記錄跨帳戶加總，假設本金未必可動用，不代表券商可用餘額；跌停、跳空及流動性不足可能使損失高於試算。數值門檻通過不代表建議購買。</p>
     {onChange&&<div className="border-t border-current/10 pt-2 space-y-2"><label className={field}>本次交易理由<textarea className="field w-full" rows={3} maxLength={1500} value={intent} onChange={e=>{setIntent(e.target.value);setSavedNote(false);}} placeholder="為何值得承擔這筆風險？什麼情況下不交易？"/></label><GhostButton type="button" className="w-full" disabled={savedNote||!intent.trim()} onClick={savePlan}>{savedNote?"已儲存至投資筆記":"儲存此交易前計畫（非成交）"}</GhostButton>{saveError&&<p role="alert" className="text-xs">{saveError}</p>}<p className="text-xs pp-readable-muted">儲存會將本次假設股價及股數設為日後核對上限，保留策略及風險假設；不代表已執行交易。</p></div>}
     <SharedExposureNote/>
   </div>}
  </form>
 </details></CardContent></Card>;
}

function StudySummary({label,w}:{label:string;w:PriceStudyWindow}){
 return <div className="rounded-xl border border-current/15 p-3 space-y-2"><div className="flex flex-wrap items-center justify-between gap-1"><strong className="text-sm">{label}</strong><span className="text-xs pp-readable-muted">{w.start} → {w.end}</span></div><div className="grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs pp-readable-muted">技術研究淨報酬</p><strong>{pc(w.returnPct)}</strong></div><div><p className="text-xs pp-readable-muted">同期加權價格報酬</p><strong>{pc(w.benchmarkPct)}</strong></div><div><p className="text-xs pp-readable-muted">報酬差（百分點）</p><strong>{fmt(w.relativePct,2)}</strong></div><div><p className="text-xs pp-readable-muted">最大回撤</p><strong>{pc(w.maxDrawdownPct)}</strong></div><div><p className="text-xs pp-readable-muted">交易次數</p><strong>{w.trades.length}</strong></div><div><p className="text-xs pp-readable-muted">交易勝率</p><strong>{pc(w.winRatePct)}</strong></div></div><p className="text-xs pp-readable-muted">{w.sessionCount} 個交易日 · 未成交／期末無法進場訊號 {w.unfilledSignals} · 期末結清 {w.trades.filter(t=>t.reason==="window_end").length} 筆</p>{w.trades.length<10&&<Badge tone="warn">交易樣本偏少，不宜推論勝率</Badge>}</div>;
}
export function PersonalPriceStudy({state,strategy,candidate,expanded=false}:{state:AppState;strategy:PersonalStrategy;candidate?:CoachResult;expanded?:boolean}){
 const [market,setMarket]=useState<"TWSE"|"TPEx">(candidate?.market??"TWSE");
 const [code,setCode]=useState(candidate?.code??state.holdings.find(h=>h.market==="TW"&&h.type!=="cash")?.symbol??"");
 const [days,setDays]=useState(20);
 const [fee,setFee]=useState(String(DEFAULT_BACKTEST_COSTS.feeBps)),[slip,setSlip]=useState(String(DEFAULT_BACKTEST_COSTS.slippageBps)),[tax,setTax]=useState(String(DEFAULT_BACKTEST_COSTS.sellTaxBps));
 const [result,setResult]=useState<PriceStudyReport|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
 function cancel(){active.current?.abort();active.current=null;setBusy(false);}
 function clear(){cancel();setResult(null);setError("");}
 async function run(){if(busy){cancel();return;}clear();const c=new AbortController();active.current=c;setBusy(true);try{const r=await loadPersonalPriceStudy(market,code,strategy,days,{feeBps:num(fee),slippageBps:num(slip),sellTaxBps:num(tax)},c.signal);if(!c.signal.aborted)setResult(r);}catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"歷史資料不足");}finally{if(active.current===c){active.current=null;setBusy(false);}}}
 return <Card data-testid="personal-price-study"><CardContent><details open={expanded||undefined}>
 <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-base font-semibold"><History size={18}/>策略技術面歷史驗證</summary>
 <div className="space-y-3 pt-2">
 <p className="text-xs pp-readable-muted">用指定台股或ETF的官方歷史收盤，測試目前策略的回撤、MA20與相對強度條件；本益比、營收、產業排序缺少完整逐日當時資料，因此刻意不回填。不代表完整策略回測。</p>
 <div className="grid grid-cols-2 gap-2"><label className={field}>研究市場<select className="field w-full" value={market} onChange={e=>{setMarket(e.target.value as "TWSE"|"TPEx");clear();}}><option value="TWSE">上市</option><option value="TPEx">上櫃</option></select></label><label className={field}>研究代號<input className="field w-full" value={code} onChange={e=>{setCode(e.target.value);clear();}}/></label><label className={field}>固定持有交易日<select className="field w-full" value={days} onChange={e=>{setDays(Number(e.target.value));clear();}}>{[5,10,20,40,60].map(n=><option key={n} value={n}>{n} 日</option>)}</select></label></div>
 <details className="rounded-lg border border-current/10 p-2"><summary className="min-h-9 cursor-pointer text-xs font-medium">交易成本假設（bps）</summary><div className="grid grid-cols-2 gap-2">{[{label:"每邊手續費",v:fee,set:setFee},{label:"每邊滑價",v:slip,set:setSlip},{label:"賣出稅",v:tax,set:setTax}].map(x=><label key={x.label} className={field}>{x.label}<input className="field w-full" type="number" min="0" step="any" value={x.v} onChange={e=>{x.set(e.target.value);clear();}}/></label>)}</div><p className="text-xs pp-readable-muted">固定費率假設，依標的修改；未含配息、公司行動、最低手續費。</p></details>
 <Button className="w-full" onClick={()=>void run()}>{busy?"取消歷史研究":"執行價格條件研究"}</Button>
 {busy&&<p role="status" className="text-xs">核對官方交易日與歷史收盤…</p>}
 {error&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
 {result&&<div data-testid="personal-price-study-result" className="space-y-2"><Badge>價格條件研究，非完整策略回測</Badge><p className="text-xs pp-readable-muted">{result.symbol} {result.name} · 截點 {result.asOf} · {result.warmupSessions} 日技術暖機。訊號當日收盤形成，下一個交易日收盤模擬成交，固定持有 {result.holdDays} 個交易日或期末結清。本金 NT$100,000，每個區間獨立，單一長倉、無融資。費／滑價／稅 {result.costs.feeBps}／{result.costs.slippageBps}／{result.costs.sellTaxBps} bps。</p><StudySummary label="全期間" w={result.all}/><StudySummary label="前 70% 時間切片" w={result.early}/><StudySummary label="後 30% 時間切片" w={result.late}/><p className="text-xs pp-readable-muted">本研究僅回放價格條件，未回測歷史本益比、營收、市場趨勢及產業輪動規則。後段並非真正未知的未來樣本；改參數後重跑即可能過度擬合。加權價格指數不可直接交易，非總報酬；未還原股價可能受除權息、拆股影響，不推論未來打贏大盤機率。</p>
 <details><summary className="min-h-11 cursor-pointer text-sm font-semibold">全期間交易明細（{result.all.trades.length} 筆）</summary><div className="divide-y divide-current/10">{result.all.trades.map(t=><div key={t.entryDate} className="py-2 text-xs"><p>訊號 {t.signalDate} · 買 {t.entryDate} · 賣 {t.exitDate}</p><p>{fmt(t.entryPrice,2)} → {fmt(t.exitPrice,2)} · 淨 {pc(t.netReturnPct)} · {money(t.pnlTwd)}</p><p className="pp-readable-muted">同期加權 {pc(t.benchmarkPct)} · {t.reason==="window_end"?"期末結清":"固定持有期"}</p></div>)}</div></details>
 <GhostButton onClick={()=>setResult(null)} className="w-full">清除結果</GhostButton></div>}
 </div></details></CardContent></Card>;
}
