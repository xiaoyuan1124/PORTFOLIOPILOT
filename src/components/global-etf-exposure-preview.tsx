"use client";
import {useState} from "react";
import {useSharedExposure} from "./shared-exposure";
import type {AppState} from "@/lib/types";
import {etfAnalysisDate,selectEffectiveEtfCompositions} from "@/lib/etf-composition-catalog";
import {money} from "@/lib/utils";

function ExposurePreviewBody(){
 const shared=useSharedExposure();
 const preview=shared?.preview??null,pending=shared?.pending??false,error=shared?.error??"";
 const retry=()=>shared?.retry();
 return <div className="space-y-3 pb-3 text-xs">
  <p className="pp-readable-muted">共用補充結果僅處理缺少有效本機成分的台灣掛牌 ETF。以本機現有估值乘官方基金股票權重；不是即時或歷史資產淨值，不會寫入持倉或備份。</p>
  <button type="button" className="min-h-11 underline underline-offset-2" onClick={retry} disabled={pending}>重新讀取官方來源</button>
  {pending?<p role="status">讀取官方基金資產及證券代號…</p>:error?<p role="status">{error}</p>:!preview?<p role="status">目前無可用的線上官方台股代號資料，暫不補算。</p>:<>
   {preview.funds.length>0?<><div className="grid grid-cols-2 gap-2">
    <div className="mini-metric"><span>新增已配對曝險</span><strong className="break-words tabular-nums">{money(preview.after.coveredEtfValueTwd-preview.before.coveredEtfValueTwd)}</strong></div>
    <div className="mini-metric"><span>補算後 ETF 覆蓋率</span><strong className="tabular-nums">{preview.after.etfCoveragePct.toFixed(1)}%</strong></div>
    <div className="mini-metric"><span>原有 ETF 覆蓋率</span><strong className="tabular-nums">{preview.before.etfCoveragePct.toFixed(1)}%</strong></div>
    <div className="mini-metric"><span>仍未解析 ETF 曝險</span><strong className="break-words tabular-nums">{money(preview.after.unresolvedEtfValueTwd)}</strong></div>
   </div>
   {preview.funds.map(f=><div key={f.symbol} className="border-t border-current/10 py-2"><strong>{f.symbol} · {f.asOf}</strong><p>配對合計 {f.weightPct.toFixed(2)}%（台股 {f.twWeightPct.toFixed(2)}%{f.reviewedUsWeightPct>0?"；申報佐證美股 "+f.reviewedUsWeightPct.toFixed(2)+"%":""}） · {money(f.coveredValueTwd)} / {money(f.valueTwd)}</p><a href={f.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">{f.sourceName}</a></div>)}
   <p className="font-semibold">補算影響的公司曝險</p>
   {preview.rows.slice(0,10).map(row=><div key={row.market+":"+row.symbol} className="space-y-1 border-t border-current/10 py-2"><div className="flex flex-wrap justify-between gap-1"><strong className="break-words">{row.symbol} {row.name}</strong><strong className="tabular-nums">{money(row.totalValueTwd)} · {row.portfolioPct.toFixed(2)}%</strong></div><p>直接 {money(row.directValueTwd)} ／ ETF 合計 {money(row.implicitValueTwd)}（本輪增加 {money(row.additionalValueTwd)}）</p></div>)}
   {preview.rows.length>10&&<details><summary className="min-h-11 cursor-pointer">其餘 {preview.rows.length-10} 檔</summary>{preview.rows.slice(10).map(row=><p key={row.market+":"+row.symbol} className="break-words py-1">{row.symbol} {row.name} · {money(row.totalValueTwd)} · {row.portfolioPct.toFixed(2)}%</p>)}</details>}
   </>:<p>未找到可安全補充的基金股票資產。</p>}
   {preview.marketEstimates.length>0&&<details className="border-t border-current/10" data-testid="issuer-market-amounts"><summary className="min-h-11 cursor-pointer flex items-center font-semibold">基金市場標記金額（含未解析股票）</summary><p className="pp-readable-muted">僅按發行人市場標記和目前基金市值估算，並非公司註冊地、營收地區或完整證券身分驗證；與上方公司曝險重疊，不可加總。</p>{preview.marketEstimates.map(f=><div key={f.symbol} className="space-y-1 border-t border-current/10 py-2"><p className="font-medium">{f.symbol} · {f.asOf} · {money(f.valueTwd)}</p>{f.rows.map(row=><div key={row.market} className="flex justify-between gap-2"><span>{{TW:"台灣配對",US:"美國標記",JP:"日本標記",KR:"韓國標記",HK:"香港標記",unknown:"未識別市場",not_disclosed:"未納入股票揭露"}[row.market]}</span><strong className="tabular-nums text-right">{row.weightPct.toFixed(2)}% · {money(row.valueTwd)}</strong></div>)}</div>)}</details>}
   {preview.skipped.length>0&&<details><summary className="min-h-11 cursor-pointer">未補算 {preview.skipped.length} 檔及原因</summary>{preview.skipped.map(s=><p key={s.symbol} className="break-words py-1">{s.symbol}：{s.reason}</p>)}</details>}
   <p className="pp-readable-muted">不重複計入既有成分，只納入當期已審查的美股普通股佐證；其餘海外標記或未知權重不補猜。首頁、穿透、風險、持股重疊及報告使用同一組補充結果。</p>
  </>}
 </div>;
}
export function GlobalEtfExposurePreview({state}:{state:AppState}){
 const [open,setOpen]=useState(false);
 const shared=useSharedExposure();
 const existing=new Set(selectEffectiveEtfCompositions(state.etfCompositions,shared?.asOf??etfAnalysisDate()).map(c=>c.etfMarket+":"+c.etfSymbol.trim().toUpperCase()));
 const missing=state.holdings.some(h=>h.type==="etf"&&h.market==="TW"&&h.quantity>0&&!existing.has("TW:"+h.symbol.trim().toUpperCase()));
 if(!missing)return null;
 return <details className="min-w-0 rounded-xl border border-current/15 px-3" data-testid="global-etf-exposure-preview" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">官方跨市場成分補充試算</summary>
  {open&&<ExposurePreviewBody/>}
 </details>;
}
