"use client";
import {useMemo,useState} from "react";
import {ClipboardCheck,ChartNoAxesCombined} from "lucide-react";
import {Badge,Button,Card,CardContent,GhostButton} from "./ui";
import type {AppState} from "@/lib/types";
import type {PersonalPlanRecord} from "@/lib/personal-plan-record-schema";
import {confirmPlanTrade,eligiblePlanTrades,reviewPlanTrade,unlinkPlanTrade,taipeiIsoDate} from "@/lib/personal-discipline";
import {historicalRoleReview,matchedCapitalReview} from "@/lib/personal-performance-review";
import {benchmarkById,type BenchmarkSeries} from "@/lib/benchmark";
import {researchBenchmarks} from "@/lib/research-data";
import {taipeiDate} from "@/lib/stock-decision";

const money=(n:number)=>"NT$"+n.toLocaleString("zh-TW",{maximumFractionDigits:0});
const display=(n:number)=>n.toLocaleString("zh-TW",{maximumFractionDigits:4});
const tone=(status:string)=>status==="within"?"good" as const:status==="unpaired"?"neutral" as const:"warn" as const;
const labels={within:"未超過已核對的上限",deviation:"存在成交差異",changed:"原紀錄已變更／失效",unpaired:"尚未配對"} as const;
function PlanReview({state,p,onChange}:{state:AppState;p:PersonalPlanRecord;onChange?:(s:AppState)=>boolean}){
 const [selected,setSelected]=useState(""),[error,setError]=useState("");
 const now=new Date().toISOString();
 const r=reviewPlanTrade(state,p,now);
 const candidates=p.link?[]:eligiblePlanTrades(state,p,now);
 function link(){
  if(!onChange)return;
  try{if(onChange(confirmPlanTrade(state,p.id,selected,new Date().toISOString()))){setSelected("");setError("");}}catch(e){setError(e instanceof Error?e.message:"核對失敗");}
 }
 function unlink(){
  if(!onChange)return;
  try{if(onChange(unlinkPlanTrade(state,p.id))){setSelected("");setError("");}}catch(e){setError(e instanceof Error?e.message:"解除配對失敗");}
 }
 return <div className="min-w-0 rounded-xl border border-current/10 p-3 space-y-2">
  <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong>{p.key}</strong><p className="text-xs pp-readable-muted">{taipeiIsoDate(p.savedAt)} · {p.profile.name} · {p.revision?"v"+p.revision:"未記錄版本"}</p></div><Badge tone={r.status==="within"&&p.preflight!=="within"?"warn":tone(r.status)}>{labels[r.status]}</Badge></div>
  <p className="text-xs pp-readable-muted">原試算：{p.preflight==="within"?"數值門檻通過":p.preflight==="over"?"超出限額":"資料不足"} · {p.profile.coreSymbols.includes(p.key)?"核心":"衛星"}</p>
  <div className="grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs pp-readable-muted">價格上限（{p.key.startsWith("TW:")?"TWD":"USD"}）</p>{display(p.maxEntryPrice)}</div><div><p className="text-xs pp-readable-muted">股數上限</p>{display(p.maxQuantity)}</div><div><p className="text-xs pp-readable-muted">預估成本</p>{money(p.plannedOutlayTwd)}</div><div><p className="text-xs pp-readable-muted">計畫停損損失</p>{p.plannedLossTwd===null?"未設定":money(p.plannedLossTwd)}</div></div>
  {(r.status==="within"||r.status==="deviation")&&<div className="rounded-lg bg-current/5 p-2 space-y-2"><p className="text-xs pp-readable-muted">實際記帳 · {r.activity.date} {r.activity.time??"時間未記錄"}</p><div className="grid grid-cols-2 gap-2 text-sm"><div>成交價 {display(r.activity.price)}</div><div>股數 {display(r.activity.quantity)}</div><div>成本 {money(r.outlay)}</div><div>記帳費稅 {money(r.fees)}</div></div><p className="text-xs">假設原停損價 {r.stop===null?"未設定":display(r.stop)}；依實際成本、原出口費稅與滑價估計損失 {r.stopLoss===null?"—":money(r.stopLoss)}。</p>{r.deviations.length>0&&<ul className="list-disc pl-4 text-xs">{r.deviations.map(d=><li key={d}>{d}</li>)}</ul>}<p className="text-xs pp-readable-muted">不是實際停損成交或全套策略合規；不重建當時配置、基本面、帳戶可用資金或未來匯率。</p></div>}
  {r.status==="changed"&&<p className="text-xs">原成交已刪除、修改或不再符合配對條件。請解除後重新核對。</p>}
  {p.link&&onChange&&<GhostButton type="button" className="w-full" onClick={unlink}>解除成交配對</GhostButton>}
  {!p.link&&onChange&&<>{candidates.length>0?<><label className="block space-y-1 text-xs">選擇本人確認的買進紀錄<select className="field w-full" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">請選擇</option>{candidates.map(a=><option key={a.id} value={a.id}>{a.date} {a.time??""} · {display(a.quantity)} 股 @ {display(a.price)}</option>)}</select></label><GhostButton type="button" className="w-full" disabled={!selected} onClick={link}>確認配對（不改記帳）</GhostButton></>:<p className="text-xs pp-readable-muted">沒有可核對的較晚買進紀錄；與計畫同日但缺時間、僅匯入帳本或已配對紀錄不列入。可在快速買進的費稅區填寫實際成交時間（選填）。</p>}</>}
  {error&&<p role="alert" className="text-xs">{error}</p>}
 </div>;
}

export function PersonalStrategyReview({state,onChange}:{state:AppState;onChange?:(s:AppState)=>boolean}){
 const [series,setSeries]=useState<BenchmarkSeries|null>(null),[requested,setRequested]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [page,setPage]=useState(0);
 const today=taipeiDate(),plans=state.personalTradePlans??[];
 const roles=useMemo(()=>historicalRoleReview(state,today),[state,today]);
 const report=useMemo(()=>requested?matchedCapitalReview(state,series,today):null,[state,series,requested,today]);
 async function load(){setBusy(true);setError("");try{const data=await researchBenchmarks(true);setSeries(benchmarkById(data,"TWSE:TAIEX-TR"));setRequested(true);}catch(e){setError(e instanceof Error?e.message:"無法取得報酬指數");setSeries(null);setRequested(false);}finally{setBusy(false);}}
 const pageCount=Math.max(1,Math.ceil(plans.length/5)),visiblePage=Math.min(page,pageCount-1);
 return <div className="space-y-3">
 <Card data-testid="personal-performance-review"><CardContent><details><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold"><ChartNoAxesCombined size={18}/>績效拆解與大盤比較</summary><div className="space-y-3 pt-2">
  <p className="text-xs pp-readable-muted">以相同起始淨值及已記錄資金流，模擬投入台灣加權報酬指數（含息），用新台幣比較期末金額。不是正式超額報酬或因果歸因。</p>
  <Button type="button" className="w-full" disabled={busy} onClick={load}>{busy?"讀取官方指數…":"計算同資金大盤比較"}</Button>
  {error&&<p role="alert" className="text-xs">{error}</p>}
  {report?.status==="insufficient"&&<div className="rounded-lg border border-current/10 p-3 text-sm" data-testid="personal-matched-result"><Badge tone="warn">資料不足</Badge><p className="mt-2">{report.reason}</p></div>}
  {report?.status==="available"&&<div className="space-y-2 rounded-lg border border-current/10 p-3" data-testid="personal-matched-result"><p className="text-xs pp-readable-muted">{report.start} 至 {report.end} · {report.matchedSnapshots} 個相符快照</p><div className="grid grid-cols-2 gap-3 text-sm">{[["起始淨值",report.startTotal],["實際期末",report.endTotal],["淨出入金",report.netExternal],["證券範圍資金流",report.netScope],["實際損益差額",report.actualPnl],["假設指數損益",report.benchmarkPnl],["期末指數情境",report.benchmarkEnd],["兩者期末差額",report.residual]].map(([label,n])=><div key={label}><p className="text-xs pp-readable-muted">{label}</p><strong className="break-words">{money(n as number)}</strong></div>)}</div><p className="text-xs pp-readable-muted">實際損益差額＝假設指數損益＋兩者差額。差額仍包含配置、現金、交易時點、費用、稅、匯率與資料差異，不能視為選股能力。</p><p className="text-xs pp-readable-muted">快照記錄時間不明，假設起始日交易已納入；之後 {report.flowCount} 筆資金流按同日收盤指數計算。未追蹤交割按證券範圍流量而非銀行入金計入。指數沒有交易成本；若持有美股，台股指數僅是對照情境。</p><a className="text-xs underline" href={report.source} target="_blank" rel="noreferrer">TWSE 官方報酬指數（資料截至 {report.asOf}）</a></div>}
  <div className="border-t border-current/10 pt-3 space-y-2"><h4 className="text-sm font-semibold">歷史策略下的已實現記帳損益</h4><p className="text-xs pp-readable-muted">按賣出日期之前生效的策略區分核心／衛星；同日改版或無歷史版本均列未知。只含算術可核對的平均成本賣出，不是完整持倉報酬，也不證明策略效果。</p>{roles.groups.map(g=><div key={g.role} className="flex justify-between gap-2 text-sm"><span>{g.role==="core"?"核心":g.role==="satellite"?"衛星":"策略未知"} · {g.count} 筆</span><strong>{g.count&&Number.isFinite(g.pnlTwd)?money(g.pnlTwd):"—"}</strong></div>)}<p className="text-xs pp-readable-muted">排除未能核對的賣出：{roles.excluded} 筆。</p></div>
 </div></details></CardContent></Card>
 <Card data-testid="personal-discipline"><CardContent><details><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold"><ClipboardCheck size={18}/>交易計畫與實際成交紀律</summary><div className="space-y-3 pt-2"><p className="text-xs pp-readable-muted">本人手動配對一份計畫與一筆較晚買進；不猜測舊筆記、部分成交或交易動機，也不下單。配對後若記帳更正，必須重新核對。</p>
 {plans.length===0?<p className="text-sm pp-readable-muted">尚無結構化交易計畫。先在買進前風險試算儲存計畫。</p>:<><p className="text-xs pp-readable-muted">{plans.length} 份計畫 · 已配對 {plans.filter(p=>p.link).length} 份（包含待重新核對）</p>{plans.slice(visiblePage*5,(visiblePage+1)*5).map(p=><PlanReview key={p.id} state={state} p={p} onChange={onChange}/>)}{pageCount>1&&<div className="flex items-center justify-between gap-2"><GhostButton disabled={visiblePage===0} onClick={()=>setPage(visiblePage-1)}>上一頁</GhostButton><span className="text-xs">{visiblePage+1} / {pageCount}</span><GhostButton disabled={visiblePage+1===pageCount} onClick={()=>setPage(visiblePage+1)}>下一頁</GhostButton></div>}</>}
 </div></details></CardContent></Card></div>;
}
