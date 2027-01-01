"use client";
import {isTaiwanSecuritiesOnly} from "@/lib/settlement-links";
import {useEffect,useMemo,useRef,useState} from "react";
import type {AppState,Holding} from "@/lib/types";
import {accountName} from "@/lib/local-data";
import {matchesVerifiedSecurity,candidateAccountMatch} from "@/lib/contextual-trade";
import {localDateKey} from "@/lib/calc";
import {manualUsSecurity} from "@/lib/manual-us-security";
import {applyQuickTrade,quickTradeAmounts,sameAccountCash} from "@/lib/quick-trade";
import {researchQuotes as loadBundledTwQuotes,researchRevenue as loadBundledRevenue} from "@/lib/research-data";
import {buildHoldingLookupCatalog,searchHoldingLookupCatalog,type HoldingLookupCandidate} from "@/lib/holding-autofill";
import {signedAmount,taiwanPnlClass} from "@/lib/position-profit";
import {toast} from "sonner";
import {CheckCircle2,AlertCircle} from "lucide-react";
import {Button,GhostButton} from "./ui";

export function QuickTradeForm({state,type,onChange,onDone,initialHoldingId,initialCandidate,lockHolding=false}:{state:AppState;type:"buy"|"sell";onChange:(s:AppState)=>boolean;onDone:()=>void;initialHoldingId?:string;initialCandidate?:HoldingLookupCandidate;lockHolding?:boolean}){
 const holdings=state.holdings.filter(h=>h.type!=="cash"&&(!lockHolding||h.id===initialHoldingId)&&(!initialCandidate||type!=="sell"||matchesVerifiedSecurity(h,initialCandidate)));
 const initialHeld=holdings.find(h=>h.id===initialHoldingId);
 const seeded=type==="buy"?initialCandidate:undefined;
 const [mode,setMode]=useState<"existing"|"new"|"us">(seeded?"new":type==="sell"||holdings.length?"existing":"new");
 const [id,setId]=useState(initialHeld?.id??(!initialCandidate&&holdings.length===1?holdings[0]!.id:""));
 const [query,setQuery]=useState(seeded?seeded.code+" "+seeded.name:""),[candidate,setCandidate]=useState<HoldingLookupCandidate|null>(seeded??null);
 const [catalog,setCatalog]=useState<HoldingLookupCandidate[]>([]),[status,setStatus]=useState<"idle"|"ready"|"error">("idle");
 const [retry,setRetry]=useState(0);
 const accounts=[...new Set(["預設帳戶",...state.holdings.map(h=>accountName(h.account))])];
 const [account,setAccount]=useState(initialHeld?accountName(initialHeld.account):accounts.length===2?accounts[1]!:"預設帳戶");
 const [quantity,setQuantity]=useState(""),[price,setPrice]=useState(""),[fee,setFee]=useState(""),[tax,setTax]=useState(""),[funding,setFunding]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [usSymbol,setUsSymbol]=useState(""),[usName,setUsName]=useState(""),[usType,setUsType]=useState<"stock"|"etf">("stock"),[usConfirmed,setUsConfirmed]=useState(false);
 const submitted=useRef(false);
 const [executionTime,setExecutionTime]=useState("");
 const [fx,setFx]=useState(String(state.usdTwd)),[note,setNote]=useState(""),[error,setError]=useState("");
 const needsCatalog=type==="buy"&&mode!=="us"&&!initialCandidate&&!lockHolding&&query.trim().length>0;
 useEffect(()=>{
  if(!needsCatalog)return;
  let cancelled=false;
  Promise.all([loadBundledTwQuotes(retry>0),loadBundledRevenue(retry>0)]).then(([q,r])=>{if(!cancelled){setCatalog(buildHoldingLookupCatalog(q,r));setStatus("ready");}}).catch(()=>{if(!cancelled)setStatus("error");});
  return()=>{cancelled=true;};
 },[needsCatalog,retry]);
 const choices=useMemo(()=>query.trim()?searchHoldingLookupCatalog(catalog,query).slice(0,8):[],[catalog,query]);
 const filteredHoldings=holdings.filter(h=>!query.trim()||query.trim().toLowerCase().split(/\s+/).every(term=>`${h.symbol} ${h.name} ${accountName(h.account)}`.toLowerCase().includes(term)));
 const matchingHoldings=filteredHoldings.slice(0,8);
 const matchedAccount=mode==="new"&&candidate?candidateAccountMatch(state.holdings,candidate,account):null;
 const us=mode==="us"?manualUsSecurity(state,{symbol:usSymbol,name:usName,type:usType,account,price:Number(price),date:localDateKey()}):null;
 const held=mode==="us"?us?.holding:mode==="existing"?holdings.find(h=>h.id===id):matchedAccount?.holding;
 const newSecurity:Omit<Holding,"id"|"quantity"|"averageCost">|undefined=mode==="us"?us?.position:mode==="new"&&candidate&&!held&&!matchedAccount?.conflict?{symbol:candidate.code,name:candidate.name,market:"TW",type:candidate.type,currency:"TWD",sector:candidate.industry||"未分類",account,price:candidate.close,priceSource:candidate.venue,priceAsOf:candidate.date}:undefined;
 const security=held??newSecurity,currency=mode==="us"?"USD":security?.currency??"TWD";
 const deferred=security?.market==="TW"&&security.currency==="TWD";
 const securitiesOnly=!!security&&isTaiwanSecuritiesOnly(state,security);
 let cash:Holding|undefined,cashError="";
 try{if(security&&!deferred)cash=sameAccountCash(state,security);}catch(e){cashError=e instanceof Error?e.message:"現金帳戶無法確認";}
 const q=Number(quantity),p=Number(price),f=Number(fee),t=Number(tax),fund=Number(funding),rate=currency==="USD"?Number(fx):1;
 const amounts=quickTradeAmounts(type,q,p,f,t,held?.averageCost),balance=cash?.price??0;
 const shortfall=Math.max(0,amounts.net-balance),needsFunding=!deferred&&type==="buy"&&shortfall>1e-9;
 const valid=!!security&&(mode!=="us"||usConfirmed)&&!cashError&&[q,p,f,t,fund,rate,amounts.net].every(Number.isFinite)&&q>0&&p>0&&f>=0&&t>=0&&fund>=0&&rate>0&&amounts.net>0&&(security.market!=="TW"||Number.isInteger(q))&&(type==="sell"?!!held&&q<=held.quantity+1e-9:(deferred||((!needsFunding||fund>=shortfall-1e-9)&&(fund===0||confirmed))));
 const postQuantity=type==="buy"?(held?.quantity??0)+q:Math.max(0,(held?.quantity??0)-q);
 const postAverage=type==="buy"&&valid?(held?held.quantity*held.averageCost+amounts.net:amounts.net)/postQuantity:null;
 const reference=security&&security.market==="TW"&&(security.priceSource==="TWSE"||security.priceSource==="TPEx")&&security.priceAsOf&&Number.isFinite(security.price)&&security.price>0?security:null;
 const money=(n:number)=>currency+" "+n.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
 function resetSelection(){setQuantity("");setPrice("");setFee("");setTax("");setFunding("");setConfirmed(false);setExecutionTime("");setNote("");setFx(String(state.usdTwd));setError("");}
 function submit(e:React.FormEvent){
  e.preventDefault();if(!valid||!security||submitted.current)return;
  submitted.current=true;
  try{
   const txId="quick-"+crypto.randomUUID(),date=localDateKey();
   const next=applyQuickTrade(state,{id:txId,date,time:executionTime||undefined,type,...(held?{holdingId:held.id}:{position:{...newSecurity!,id:txId+"-security"}}),quantity:q,price:p,fee:f,tax:t,fxRate:rate,funding:type==="buy"&&!deferred?fund:0,fundingConfirmed:!deferred&&confirmed,deferTaiwanSettlement:deferred,securitiesOnly,note});
   if(!onChange(next)){submitted.current=false;setError("未能安全儲存，請檢查資料狀態。請先確認目前庫存再重試。");return;}
   const impact=next.activities.find(a=>a.id===txId)?.inventoryImpact;
   const receipt=impact?.kind==="trade"?[impact.after?(type==="buy"?"持有 ":"剩餘 ")+impact.after.quantity+" 股 · 均價 "+money(impact.after.averageCost):"已清倉",...(type==="sell"?["本筆已實現損益 "+signedAmount(impact.realizedPnl,currency)]:[])].join(" · "):"";
   toast.success(securitiesOnly?(type==="buy"?"買進已記錄，持股已更新":"賣出已記錄，持股及損益已更新"):deferred?(type==="buy"?"買進已記錄，持股及待交割已更新":"賣出已記錄，損益及待交割已更新"):(type==="buy"?"買進已記錄，庫存與現金已更新":"賣出已記錄，損益與現金已更新"),{description:security.symbol+" · "+accountName(security.account)+(receipt?" · "+receipt:""),icon:<CheckCircle2 className="pp-success-icon" size={20}/>,duration:5000});onDone();
  }catch(e){submitted.current=false;setError(e instanceof Error?e.message:"交易未儲存");}
 }
 return <form onSubmit={submit} className="space-y-3" data-testid="quick-trade-form">
  <p className="text-xs pp-readable-muted">記錄今日已成交的交易，不會向券商下單。台股成交與 T+2 交割分開記錄，無須先入金。</p>
  {type==="buy"&&!initialCandidate&&!lockHolding&&<div role="group" aria-label="買進市場" className="grid grid-cols-2 gap-1"><GhostButton type="button" aria-pressed={mode!=="us"} onClick={()=>{setMode("existing");setId("");setCandidate(null);setQuery("");resetSelection();}}>台股／既有持股</GhostButton><GhostButton type="button" aria-pressed={mode==="us"} onClick={()=>{setMode("us");setId("");setCandidate(null);setQuery("");setUsConfirmed(false);resetSelection();}}>新增美股（手動）</GhostButton></div>}
  {type==="sell"?<>{!lockHolding&&<label className="block text-sm font-medium">股票名稱／代號<input aria-label="搜尋賣出標的" className="field mt-1" value={query} onChange={e=>{setQuery(e.target.value);setId("");resetSelection();}} placeholder="搜尋持股代號、名稱或帳戶"/></label>}<label className="block text-sm font-medium">選擇賣出部位<select aria-label="買賣標的" className="field mt-1 min-w-0 max-w-full" value={id} onChange={e=>{setId(e.target.value);resetSelection();}}><option value="">選擇持股</option>{(lockHolding?holdings:filteredHoldings).map(h=><option key={h.id} value={h.id}>{h.symbol} · {h.name} · {accountName(h.account)} · {h.quantity} 股</option>)}</select></label>{!lockHolding&&!filteredHoldings.length&&<p role="status" className="text-xs pp-readable-muted">沒有符合的持股，請修改搜尋條件。</p>}</>:mode==="us"?<div className="space-y-2" data-testid="manual-us-trade"><p className="text-xs pp-readable-muted">尚無已驗證的免費美股行情來源。請依成交單輸入；新部位估值暫以實際成交價標記為手動，並非最新收盤價。</p><div className="grid grid-cols-2 gap-2"><label className="text-xs">美股代號<input className="field mt-1" value={usSymbol} onChange={e=>{setUsSymbol(e.target.value);setUsConfirmed(false);resetSelection();}} placeholder="VOO"/></label><label className="text-xs">類型<select aria-label="美股類型" className="field mt-1" value={usType} onChange={e=>{setUsType(e.target.value as "stock"|"etf");setUsConfirmed(false);resetSelection();}}><option value="stock">股票</option><option value="etf">ETF</option></select></label></div><label className="block text-xs">美股名稱<input className="field mt-1" value={usName} onChange={e=>{setUsName(e.target.value);setUsConfirmed(false);resetSelection();}}/></label><label className="block text-xs">券商／帳戶<select className="field mt-1" value={account} onChange={e=>{setAccount(e.target.value);setUsConfirmed(false);resetSelection();}}>{accounts.map(a=><option key={a}>{a}</option>)}</select></label><label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={usConfirmed} onChange={e=>setUsConfirmed(e.target.checked)}/>我已核對代號、類型及美元成交資料</label>{us?.error&&price&&<p role="status" className="text-xs text-amber-700 dark:text-amber-300">{us.error}</p>}</div>:<>
   {initialCandidate||lockHolding?<p className="text-sm font-medium">{initialCandidate?.code??initialHeld?.symbol} · {initialCandidate?.name??initialHeld?.name}</p>:<label className="block text-sm font-medium">股票名稱／代號<input className="field mt-1" aria-label="搜尋買進標的" value={query} onChange={e=>{setQuery(e.target.value);setId("");setCandidate(null);setMode("existing");resetSelection();}} placeholder="搜尋持股或新台股標的"/></label>}
   {(!held&&!candidate)||query.trim()&&!candidate&&mode==="existing"&&!id?<div className="max-h-56 overflow-y-auto divide-y divide-current/10">
     {matchingHoldings.map(h=><button key={h.id} type="button" onClick={()=>{setMode("existing");setId(h.id);setQuery("");setCandidate(null);resetSelection();}} className="flex min-h-11 w-full items-center justify-between gap-2 px-1 text-left text-sm"><span className="min-w-0 break-words">{h.symbol} · {h.name}<span className="block text-xs pp-readable-muted">{accountName(h.account)} · {h.quantity} 股</span></span><span className="shrink-0 text-xs pp-readable-muted">加碼</span></button>)}
     {query.trim()&&choices.map(c=><button key={c.venue+":"+c.code} type="button" onClick={()=>{setMode("new");setCandidate(c);setId("");setQuery(c.code+" "+c.name);resetSelection();}} className="flex min-h-11 w-full items-center justify-between gap-2 px-1 text-left text-sm"><span className="min-w-0 break-words">{c.code} · {c.name}</span><span className="shrink-0 text-xs pp-readable-muted">選擇帳戶</span></button>)}
     {query.trim()&&status==="ready"&&!matchingHoldings.length&&!choices.length&&<p className="py-2 text-xs pp-readable-muted">沒有符合的持股或台股官方標的。</p>}
   </div>:null}
   {query.trim()&&!candidate&&!held&&status==="idle"&&<p role="status" className="text-xs pp-readable-muted">載入台股官方標的…</p>}
   {query.trim()&&!candidate&&!held&&status==="error"&&<div role="alert" className="text-xs">台股官方標的暫時無法讀取；既有持股仍可使用。<GhostButton type="button" onClick={()=>{setStatus("idle");setRetry(x=>x+1);}}>重試</GhostButton></div>}
   {candidate&&<><p className="text-xs pp-readable-muted">官方參考價 {candidate.close}（{candidate.date}）；成交價請自行輸入。</p><label className="block text-sm font-medium">券商／帳戶<select aria-label="買進帳戶" className="field mt-1" value={account} onChange={e=>{setAccount(e.target.value);resetSelection();}}>{accounts.map(a=><option key={a}>{a}</option>)}</select></label>{held&&<p className="text-xs pp-readable-muted">此帳戶已有該標的，本次將加碼。</p>}</>}
   {matchedAccount?.conflict&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">此帳戶存在重複部位或市場身分衝突，請先核對持倉。</p>}
   {!initialCandidate&&!lockHolding&&(held||candidate)&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>{setId("");setQuery("");setCandidate(null);setMode("existing");resetSelection();}}>更換標的／帳戶</button>}
  </>}
  {security&&<div className="rounded-xl border border-current/10 p-3 text-xs"><strong className="block text-sm">{security.symbol} · {security.name}</strong><p className="mt-1 pp-readable-muted">{accountName(security.account)} · {currency}{held?" · 持有 "+held.quantity+" 股 · 均價 "+held.averageCost.toFixed(2):""}</p></div>}
  <div className="grid min-w-0 grid-cols-2 gap-2">
   <label className="min-w-0 text-sm font-medium">股數<input aria-label="成交股數" type="number" min={security?.market==="TW"?1:0.000001} step={security?.market==="TW"?1:"any"} inputMode="decimal" className="field mt-1" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="0"/></label>
   <label className="min-w-0 text-sm font-medium">成交價格（{currency}）<input aria-label="成交價格" type="number" min="0.000001" step="any" inputMode="decimal" className="field mt-1" value={price} onChange={e=>setPrice(e.target.value)} placeholder="0.00"/></label>
  </div>
  {reference&&!price&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="pp-readable-muted">參考收盤價 {money(reference.price)}（{reference.priceAsOf}），非成交價。</span><GhostButton type="button" className="text-xs" onClick={()=>setPrice(String(reference.price))}>成交單價格相同，填入參考價</GhostButton></div>}
  {type==="sell"&&held&&<div className="grid grid-cols-4 gap-1" role="group" aria-label="快速賣出股數">{[25,50,75,100].map(pct=><GhostButton key={pct} type="button" className="px-1 text-xs" onClick={()=>setQuantity(String(pct===100?held.quantity:held.market==="TW"?Math.floor(held.quantity*pct/100):Math.floor(held.quantity*pct/100*1e6)/1e6))}>{pct===100?"全部":pct+"%"}</GhostButton>)}</div>}
  <details className="rounded-xl border border-current/10 px-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">費稅、成交時間及備註{f+t>0?" · 已填":""}</summary><div className="grid grid-cols-2 gap-2 pb-3"><label className="text-xs">手續費<input aria-label="手續費" type="number" min="0" step="any" className="field mt-1" value={fee} onChange={e=>setFee(e.target.value)} placeholder="0"/></label><label className="text-xs">交易稅<input aria-label="交易稅" type="number" min="0" step="any" className="field mt-1" value={tax} onChange={e=>setTax(e.target.value)} placeholder="0"/></label>{currency==="USD"&&<label className="col-span-2 text-xs">成交時匯率<input aria-label="成交匯率" type="number" min="0.000001" step="any" className="field mt-1" value={fx} onChange={e=>setFx(e.target.value)}/></label>}<label className="col-span-2 text-xs">實際成交時間（台灣時間，選填）<input type="time" className="field mt-1" value={executionTime} onChange={e=>setExecutionTime(e.target.value)}/></label><p className="col-span-2 text-xs pp-readable-muted">若需核對同一天的交易前計畫，請依成交單填寫時間；不知道可留空。</p><label className="col-span-2 text-xs">備註<input className="field mt-1" value={note} onChange={e=>setNote(e.target.value)}/></label><p className="col-span-2 text-xs pp-readable-muted">費稅未填以 0 計算，請以實際成交單為準。</p></div></details>
  {security&&<div className="rounded-xl border border-current/10 p-3 text-sm">
   <div className="flex justify-between gap-2"><span>{type==="buy"?"成交總支出":"成交淨收入"}</span><strong className="tabular-nums" data-testid="quick-trade-net">{currency} {Number.isFinite(amounts.net)?amounts.net.toLocaleString("zh-TW",{maximumFractionDigits:2}):"—"}</strong></div>
   {amounts.realized!==null&&q>0&&p>0&&<div className="mt-2 flex justify-between gap-2"><span>本筆已實現損益</span><strong className={taiwanPnlClass(amounts.realized)} data-testid="quick-trade-realized">{signedAmount(amounts.realized,currency)}</strong></div>}
   {security&&q>0&&<p className="mt-2 text-xs pp-readable-muted">成交後股數：{postQuantity} 股</p>}
   {postAverage!==null&&Number.isFinite(postAverage)&&<p className="mt-2 text-xs pp-readable-muted" data-testid="quick-trade-after-cost">預估成交後均價（含費稅）：{money(postAverage)}</p>}
   {deferred?<p className="mt-2 text-xs pp-readable-muted" data-testid="quick-trade-settlement">台股 T+2 交割 · {securitiesOnly?(type==="buy"?"買進支出":"賣出收入"):(type==="buy"?"待交割應付":"待交割應收")} TWD {Number.isFinite(amounts.net)&&amounts.net>0?amounts.net.toLocaleString("zh-TW",{maximumFractionDigits:2}):"—"}。{securitiesOnly?"只記錄股票，銀行交割不追蹤。":"本次不變更銀行現金、不新增入金。"}</p>:<p className="mt-2 text-xs pp-readable-muted">同帳戶現金 {currency} {balance.toLocaleString()}{!cash?" · 尚無現金帳戶，本次記帳會建立零餘額帳戶。":""}</p>}
   {cashError&&<p role="alert" className="text-xs">{cashError}</p>}
   {type==="sell"&&held&&q>held.quantity&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">賣出股數不可超過持有股數。</p>}
   {!deferred&&type==="buy"&&(needsFunding||fund>0)&&<div className="mt-3 space-y-2"><p className="text-xs text-amber-700 dark:text-amber-300">現金不足 {currency} {shortfall.toLocaleString("zh-TW",{maximumFractionDigits:2})}。若今天確有入金，可一併記錄；不會自動創造資金。</p><label className="block text-xs font-medium">今日實際入金<input aria-label="今日實際入金" type="number" min="0" step="any" className="field mt-1" value={funding} onChange={e=>{setFunding(e.target.value);setConfirmed(false);}} placeholder="實際入金金額"/></label><label className="flex min-h-11 items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>確認這筆入金已實際發生，尚未記帳</label></div>}
  </div>}
  {error&&<div role="alert" className="pp-status-panel flex items-start gap-2 p-3 text-sm"><AlertCircle size={18} className="mt-0.5 shrink-0"/><p>{error}</p></div>}
  <Button type="submit" className="w-full" disabled={!valid}>確認記錄{type==="buy"?"買進":"賣出"}</Button>
 </form>;
}
