"use client";
import {useEffect,useMemo,useState} from "react";
import type {AppState,Holding} from "@/lib/types";
import {accountName,holdingIdentityKey} from "@/lib/local-data";
import {localDateKey} from "@/lib/calc";
import {applyQuickTrade,quickTradeAmounts,sameAccountCash} from "@/lib/quick-trade";
import {loadBundledTwQuotes} from "@/lib/market-data";
import {loadBundledRevenue} from "@/lib/revenue-data";
import {buildHoldingLookupCatalog,searchHoldingLookupCatalog,type HoldingLookupCandidate} from "@/lib/holding-autofill";
import {signedAmount,taiwanPnlClass} from "@/lib/position-profit";
import {toast} from "sonner";
import {Button,GhostButton} from "./ui";

export function QuickTradeForm({state,type,onChange,onDone}:{state:AppState;type:"buy"|"sell";onChange:(s:AppState)=>boolean;onDone:()=>void}){
 const holdings=state.holdings.filter(h=>h.type!=="cash");
 const [mode,setMode]=useState<"existing"|"new">(type==="sell"||holdings.length?"existing":"new");
 const [id,setId]=useState(holdings.length===1?holdings[0]!.id:"");
 const [query,setQuery]=useState(""),[candidate,setCandidate]=useState<HoldingLookupCandidate|null>(null);
 const [catalog,setCatalog]=useState<HoldingLookupCandidate[]>([]),[status,setStatus]=useState<"idle"|"ready"|"error">("idle");
 const [retry,setRetry]=useState(0);
 const accounts=[...new Set(["預設帳戶",...state.holdings.map(h=>accountName(h.account))])];
 const [account,setAccount]=useState(accounts.length===2?accounts[1]!:"預設帳戶");
 const [quantity,setQuantity]=useState(""),[price,setPrice]=useState(""),[fee,setFee]=useState(""),[tax,setTax]=useState(""),[funding,setFunding]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [fx,setFx]=useState(String(state.usdTwd)),[note,setNote]=useState(""),[error,setError]=useState("");
 useEffect(()=>{
  if(mode!=="new"||type!=="buy")return;
  let cancelled=false;
  Promise.all([loadBundledTwQuotes(),loadBundledRevenue()]).then(([q,r])=>{if(!cancelled){setCatalog(buildHoldingLookupCatalog(q,r));setStatus("ready");}}).catch(()=>{if(!cancelled)setStatus("error");});
  return()=>{cancelled=true;};
 },[mode,type,retry]);
 const choices=useMemo(()=>query.trim()?searchHoldingLookupCatalog(catalog,query).slice(0,8):[],[catalog,query]);
 const held=mode==="existing"?holdings.find(h=>h.id===id):candidate?holdings.find(h=>holdingIdentityKey(h)===holdingIdentityKey({market:"TW",symbol:candidate.code,account})):undefined;
 const newSecurity:Omit<Holding,"id"|"quantity"|"averageCost">|undefined=mode==="new"&&candidate&&!held?{symbol:candidate.code,name:candidate.name,market:"TW",type:candidate.type,currency:"TWD",sector:candidate.industry||"未分類",account,price:candidate.close,priceSource:candidate.venue,priceAsOf:candidate.date}:undefined;
 const security=held??newSecurity,currency=security?.currency??"TWD";
 let cash:Holding|undefined,cashError="";
 try{if(security)cash=sameAccountCash(state,security);}catch(e){cashError=e instanceof Error?e.message:"現金帳戶無法確認";}
 const q=Number(quantity),p=Number(price),f=Number(fee),t=Number(tax),fund=Number(funding),rate=currency==="USD"?Number(fx):1;
 const amounts=quickTradeAmounts(type,q,p,f,t,held?.averageCost),balance=cash?.price??0;
 const shortfall=Math.max(0,amounts.net-balance),needsFunding=type==="buy"&&shortfall>1e-9;
 const valid=!!security&&!cashError&&[q,p,f,t,fund,rate,amounts.net].every(Number.isFinite)&&q>0&&p>0&&f>=0&&t>=0&&fund>=0&&rate>0&&amounts.net>0&&(security.market!=="TW"||Number.isInteger(q))&&(type==="sell"?!!held&&q<=held.quantity+1e-9:(!needsFunding||fund>=shortfall-1e-9)&&(fund===0||confirmed));
 function resetSelection(){setQuantity("");setPrice("");setFunding("");setConfirmed(false);setError("");}
 function submit(e:React.FormEvent){
  e.preventDefault();if(!valid||!security)return;
  try{
   const txId="quick-"+crypto.randomUUID(),date=localDateKey();
   const next=applyQuickTrade(state,{id:txId,date,type,...(held?{holdingId:held.id}:{position:{...newSecurity!,id:txId+"-security"}}),quantity:q,price:p,fee:f,tax:t,fxRate:rate,funding:type==="buy"?fund:0,fundingConfirmed:confirmed,note});
   if(!onChange(next)){setError("未能安全儲存，請檢查資料狀態。");return;}
   toast.success(type==="buy"?"買進已記錄，庫存與現金已更新":"賣出已記錄，損益與現金已更新");onDone();
  }catch(e){setError(e instanceof Error?e.message:"交易未儲存");}
 }
 return <form onSubmit={submit} className="space-y-3" data-testid="quick-trade-form">
  <p className="text-xs pp-readable-muted">記錄今日已成交的交易，不會向券商下單。現金採成交日記帳，並非券商實際交割後的可動用餘額。</p>
  {type==="buy"&&<div className="grid grid-cols-2 gap-1" role="group" aria-label="買進標的類型">{([["existing","已有持股／加碼"],["new","首次買進／新標的"]] as const).map(([k,l])=><GhostButton type="button" key={k} aria-pressed={mode===k} disabled={k==="existing"&&!holdings.length} className={mode===k?"border-current/40":""} onClick={()=>{setMode(k);resetSelection();}}>{l}</GhostButton>)}</div>}
  {mode==="existing"?<label className="block text-sm font-medium">股票名稱／代號<select aria-label="買賣標的" className="field mt-1 min-w-0 max-w-full" value={id} onChange={e=>{setId(e.target.value);resetSelection();}}><option value="">選擇持股</option>{holdings.map(h=><option key={h.id} value={h.id}>{h.symbol} · {h.name} · {accountName(h.account)} · {h.quantity} 股</option>)}</select></label>:<>
   <label className="block text-sm font-medium">股票名稱／代號<input className="field mt-1" aria-label="搜尋買進標的" value={query} onChange={e=>{setQuery(e.target.value);setCandidate(null);resetSelection();}} placeholder="例如 2330 或台積電"/></label>
   {status==="idle"&&<p role="status" className="text-xs pp-readable-muted">載入台股官方標的…</p>}
   {status==="error"&&<div role="alert" className="text-xs">官方標的暫時無法讀取。<GhostButton type="button" onClick={()=>{setStatus("idle");setRetry(x=>x+1);}}>重試</GhostButton></div>}
   {status==="ready"&&!candidate&&query.trim()&&<div className="max-h-52 overflow-y-auto">{choices.length?choices.map(c=><button key={c.venue+":"+c.code} type="button" className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 border-b border-current/10 px-1 text-left text-sm" onClick={()=>{setCandidate(c);setQuery(c.code+" "+c.name);resetSelection();}}><span className="min-w-0 break-words">{c.code} · {c.name}</span><span className="shrink-0 text-xs pp-readable-muted">{c.venue}</span></button>):<p className="text-xs pp-readable-muted">沒有符合的官方標的。</p>}</div>}
   {candidate&&<p className="text-xs pp-readable-muted">已選 {candidate.code} · {candidate.name}，官方參考價 {candidate.close}（{candidate.date}）；成交價請自行輸入。</p>}
   <label className="block text-sm font-medium">券商／帳戶<select aria-label="買進帳戶" className="field mt-1" value={account} onChange={e=>{setAccount(e.target.value);resetSelection();}}>{accounts.map(a=><option key={a}>{a}</option>)}</select></label>
   {held&&<p className="text-xs pp-readable-muted">此帳戶已有該標的，本次將加碼而非重複建立部位。</p>}
  </>}
  {security&&<div className="rounded-xl border border-current/10 p-3 text-xs"><strong className="block text-sm">{security.symbol} · {security.name}</strong><p className="mt-1 pp-readable-muted">{accountName(security.account)} · {currency}{held?" · 持有 "+held.quantity+" 股 · 均價 "+held.averageCost.toFixed(2):""}</p></div>}
  <div className="grid min-w-0 grid-cols-2 gap-2">
   <label className="min-w-0 text-sm font-medium">股數<input aria-label="成交股數" type="number" min={security?.market==="TW"?1:0.000001} step={security?.market==="TW"?1:"any"} inputMode="decimal" className="field mt-1" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="0"/></label>
   <label className="min-w-0 text-sm font-medium">成交價格（{currency}）<input aria-label="成交價格" type="number" min="0.000001" step="any" inputMode="decimal" className="field mt-1" value={price} onChange={e=>setPrice(e.target.value)} placeholder="0.00"/></label>
  </div>
  {type==="sell"&&held&&<GhostButton type="button" className="w-full" onClick={()=>setQuantity(String(held.quantity))}>全部賣出 · {held.quantity} 股</GhostButton>}
  <details className="rounded-xl border border-current/10 px-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">費稅、匯率及備註{f+t>0?" · 已填":""}</summary><div className="grid grid-cols-2 gap-2 pb-3"><label className="text-xs">手續費<input aria-label="手續費" type="number" min="0" step="any" className="field mt-1" value={fee} onChange={e=>setFee(e.target.value)} placeholder="0"/></label><label className="text-xs">交易稅<input aria-label="交易稅" type="number" min="0" step="any" className="field mt-1" value={tax} onChange={e=>setTax(e.target.value)} placeholder="0"/></label>{currency==="USD"&&<label className="col-span-2 text-xs">成交時匯率<input aria-label="成交匯率" type="number" min="0.000001" step="any" className="field mt-1" value={fx} onChange={e=>setFx(e.target.value)}/></label>}<label className="col-span-2 text-xs">備註<input className="field mt-1" value={note} onChange={e=>setNote(e.target.value)}/></label><p className="col-span-2 text-xs pp-readable-muted">費稅未填以 0 計算，請以實際成交單為準。</p></div></details>
  {security&&<div className="rounded-xl border border-current/10 p-3 text-sm">
   <div className="flex justify-between gap-2"><span>{type==="buy"?"成交總支出":"成交淨收入"}</span><strong className="tabular-nums" data-testid="quick-trade-net">{currency} {Number.isFinite(amounts.net)?amounts.net.toLocaleString("zh-TW",{maximumFractionDigits:2}):"—"}</strong></div>
   {amounts.realized!==null&&q>0&&p>0&&<div className="mt-2 flex justify-between gap-2"><span>本筆已實現損益</span><strong className={taiwanPnlClass(amounts.realized)} data-testid="quick-trade-realized">{signedAmount(amounts.realized,currency)}</strong></div>}
   {held&&q>0&&<p className="mt-2 text-xs pp-readable-muted">成交後股數：{type==="buy"?held.quantity+q:Math.max(0,held.quantity-q)} 股</p>}
   <p className="mt-2 text-xs pp-readable-muted">同帳戶現金 {currency} {balance.toLocaleString()}{!cash?" · 尚無現金帳戶，本次記帳會建立零餘額帳戶。":""}</p>
   {cashError&&<p role="alert" className="text-xs">{cashError}</p>}
   {type==="sell"&&held&&q>held.quantity&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">賣出股數不可超過持有股數。</p>}
   {type==="buy"&&(needsFunding||fund>0)&&<div className="mt-3 space-y-2"><p className="text-xs text-amber-700 dark:text-amber-300">現金不足 {currency} {shortfall.toLocaleString("zh-TW",{maximumFractionDigits:2})}。若今天確有入金，可一併記錄；不會自動創造資金。</p><label className="block text-xs font-medium">今日實際入金<input aria-label="今日實際入金" type="number" min="0" step="any" className="field mt-1" value={funding} onChange={e=>{setFunding(e.target.value);setConfirmed(false);}} placeholder="實際入金金額"/></label><label className="flex min-h-11 items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>確認這筆入金已實際發生，尚未記帳</label></div>}
  </div>}
  {error&&<p role="alert" className="text-sm text-amber-700 dark:text-amber-300">{error}</p>}
  <Button type="submit" className="w-full" disabled={!valid}>確認記錄{type==="buy"?"買進":"賣出"}</Button>
 </form>;
}
