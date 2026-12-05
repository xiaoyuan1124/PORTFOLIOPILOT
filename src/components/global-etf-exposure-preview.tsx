"use client";
import {useEffect,useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import type {TwQuoteCache} from "@/lib/market-data";
import {researchQuotes} from "@/lib/research-data";
import {taipeiDate,validDate} from "@/lib/stock-decision";
import {previewAdditionalEtfExposure} from "@/lib/global-etf-exposure-preview";
import {money} from "@/lib/utils";
import {loadEtfDisclosures,type EtfDisclosureCache} from "./etf-global-disclosure";

function ExposurePreviewBody({state}:{state:AppState}){
 const [attempt,setAttempt]=useState(0);
 const [loaded,setLoaded]=useState<{disclosures:EtfDisclosureCache;quotes:TwQuoteCache}|null>(null);
 const [error,setError]=useState("");
 const [pending,setPending]=useState(true);
 useEffect(()=>{
  let active=true;
  void Promise.all([loadEtfDisclosures(attempt>0),researchQuotes(attempt>0)]).then(([disclosures,quotes])=>{
   if(active){setLoaded({disclosures,quotes});setError("");setPending(false);}
  },()=>{
   if(active){setLoaded(null);setError("官方揭露或台股代號資料載入失敗。原本的穿透結果不受影響。");setPending(false);}
  });
  return()=>{active=false;};
 },[attempt]);
 const preview=useMemo(()=>{
  if(!loaded||loaded.quotes.offlineFallback)return null;
  const today=taipeiDate();
  const identities=loaded.quotes.quotes.filter(q=>validDate(q.date)&&q.date<=today&&q.close>0);
  return previewAdditionalEtfExposure(state,loaded.disclosures.history,loaded.disclosures.sources,identities,today);
 },[loaded,state]);
 const retry=()=>{setPending(true);setError("");setAttempt(v=>v+1);};
 return <div className="space-y-3 pb-3 text-xs">
  <p className="pp-readable-muted">補充試算僅處理未保存成分的台灣掛牌 ETF。以本機現有估值乘官方基金股票權重；不是即時或歷史資產淨值，不會寫入持倉或備份。</p>
  <button type="button" className="min-h-11 underline underline-offset-2" onClick={retry} disabled={pending}>重新讀取官方來源</button>
  {pending?<p role="status">讀取官方基金資產及證券代號…</p>:error?<p role="status">{error}</p>:!preview?<p role="status">目前無可用的線上官方台股代號資料，暫不補算。</p>:<>
   {preview.funds.length>0?<><div className="grid grid-cols-2 gap-2">
    <div className="mini-metric"><span>新增已配對曝險</span><strong className="break-words tabular-nums">{money(preview.after.coveredEtfValueTwd-preview.before.coveredEtfValueTwd)}</strong></div>
    <div className="mini-metric"><span>補算後 ETF 覆蓋率</span><strong className="tabular-nums">{preview.after.etfCoveragePct.toFixed(1)}%</strong></div>
    <div className="mini-metric"><span>原有 ETF 覆蓋率</span><strong className="tabular-nums">{preview.before.etfCoveragePct.toFixed(1)}%</strong></div>
    <div className="mini-metric"><span>仍未解析 ETF 曝險</span><strong className="break-words tabular-nums">{money(preview.after.unresolvedEtfValueTwd)}</strong></div>
   </div>
   {preview.funds.map(f=><div key={f.symbol} className="border-t border-current/10 py-2"><strong>{f.symbol} · {f.asOf}</strong><p>台股配對權重 {f.weightPct.toFixed(2)}% · {money(f.coveredValueTwd)} / {money(f.valueTwd)}</p><a href={f.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">{f.sourceName}</a></div>)}
   <p className="font-semibold">補算影響的公司曝險</p>
   {preview.rows.slice(0,10).map(row=><div key={row.market+":"+row.symbol} className="space-y-1 border-t border-current/10 py-2"><div className="flex flex-wrap justify-between gap-1"><strong className="break-words">{row.symbol} {row.name}</strong><strong className="tabular-nums">{money(row.totalValueTwd)} · {row.portfolioPct.toFixed(2)}%</strong></div><p>直接 {money(row.directValueTwd)} ／ ETF 合計 {money(row.implicitValueTwd)}（本輪增加 {money(row.additionalValueTwd)}）</p></div>)}
   {preview.rows.length>10&&<details><summary className="min-h-11 cursor-pointer">其餘 {preview.rows.length-10} 檔</summary>{preview.rows.slice(10).map(row=><p key={row.market+":"+row.symbol} className="break-words py-1">{row.symbol} {row.name} · {money(row.totalValueTwd)} · {row.portfolioPct.toFixed(2)}%</p>)}</details>}
   </>:<p>未找到可安全補充的基金股票資產。</p>}
   {preview.skipped.length>0&&<details><summary className="min-h-11 cursor-pointer">未補算 {preview.skipped.length} 檔及原因</summary>{preview.skipped.map(s=><p key={s.symbol} className="break-words py-1">{s.symbol}：{s.reason}</p>)}</details>}
   <p className="pp-readable-muted">不重複計入既有成分，不將海外標記或未知權重視為已驗證持股。此區數字是獨立試算，原有首頁與風險頁仍使用本機保存成分。</p>
  </>}
 </div>;
}
export function GlobalEtfExposurePreview({state}:{state:AppState}){
 const [open,setOpen]=useState(false);
 const existing=new Set(state.etfCompositions.map(c=>c.etfMarket+":"+c.etfSymbol.trim().toUpperCase()));
 const missing=state.holdings.some(h=>h.type==="etf"&&h.market==="TW"&&h.quantity>0&&!existing.has("TW:"+h.symbol.trim().toUpperCase()));
 if(!missing)return null;
 return <details className="min-w-0 rounded-xl border border-current/15 px-3" data-testid="global-etf-exposure-preview" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">官方跨市場成分補充試算</summary>
  {open&&<ExposurePreviewBody state={state}/>}
 </details>;
}
