"use client";
import {useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import {etfAnalysisDate} from "@/lib/etf-composition-catalog";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import {heldEtfOverlap,compareEtfOverlap} from "@/lib/etf-overlap";
import {Card,CardContent} from "./ui";
export function EtfOverlap({state}:{state:AppState}){
 const [open,setOpen]=useState(false),[left,setLeft]=useState(""),[right,setRight]=useState("");
 const shared=useSharedExposure();
 const effective=shared?.compositions??state.etfCompositions;
 const today=shared?.asOf??etfAnalysisDate();
 const funds=useMemo(()=>open?heldEtfOverlap(state.holdings,effective,today):[],[open,state.holdings,effective,today]);
 const a=funds.find(f=>f.key===left)??funds[0],b=funds.find(f=>f.key===right&&f.key!==a?.key)??funds.find(f=>f.key!==a?.key);
 const result=useMemo(()=>a&&b?compareEtfOverlap(a,b,effective,today):null,[a,b,effective,today]);
 return <Card><CardContent><section data-testid="etf-overlap">
 <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex w-full min-h-11 items-center justify-between gap-2 text-left font-semibold"><span>ETF 成分重疊比較</span><span className="text-xs pp-readable-muted">{open?"收起":"展開"}</span></button>
 {open&&<div className="space-y-3 text-sm pt-2"><SharedExposureNote/>
 <p className="text-xs pp-readable-muted">以持有的兩檔 ETF 已揭露成分權重比較，取共同股票較小權重加總；資料缺漏不補猜，市場與代號共同辨識，不合併 ADR 與本地股票。</p>
 {funds.length<2?<p>持有至少兩檔不同 ETF 後即可比較。</p>:<>
 <div className="grid gap-2 sm:grid-cols-2">
 <label className="min-w-0 text-xs">ETF A<select aria-label="ETF A" className="block w-full min-h-11 rounded-lg border border-current/20 bg-transparent px-2" value={a?.key??""} onChange={e=>setLeft(e.target.value)}>{funds.map(f=><option key={f.key} value={f.key}>{f.symbol} {f.name}</option>)}</select></label>
 <label className="min-w-0 text-xs">ETF B<select aria-label="ETF B" className="block w-full min-h-11 rounded-lg border border-current/20 bg-transparent px-2" value={b?.key??""} onChange={e=>setRight(e.target.value)}>{funds.filter(f=>f.key!==a?.key).map(f=><option key={f.key} value={f.key}>{f.symbol} {f.name}</option>)}</select></label>
 </div>
 {result?<div data-testid="etf-overlap-result" className="space-y-2">
 <p>{result.complete?"已揭露權重重疊":"已知權重重疊下限"} <strong className="text-xl tabular-nums">{result.lower.toFixed(2)}%</strong></p>
 <p className="text-xs pp-readable-muted">A：覆蓋 {result.coverageA.toFixed(2)}% · {result.asOfA} · {result.sourceA}</p>
 <p className="text-xs pp-readable-muted">B：覆蓋 {result.coverageB.toFixed(2)}% · {result.asOfB} · {result.sourceB}</p>
 {result.asOfA!==result.asOfB&&<p className="text-xs">兩檔資料日不同，並非同日持倉比較。</p>}
 <p className="font-medium text-xs">共同成分 {result.common.length} 檔（最多先顯示 8 檔）</p>
 {result.common.slice(0,8).map(v=><div key={v.key} className="rounded-lg border border-current/10 p-2"><p className="font-semibold break-words">{v.key} {v.name}</p><p className="text-xs tabular-nums">A {v.weightA.toFixed(2)}% · B {v.weightB.toFixed(2)}% · 重疊 {v.overlap.toFixed(2)}%</p></div>)}
 {!result.common.length&&<p className="text-xs">目前揭露成分沒有共同標的；若覆蓋不完整，不能判定實際完全不重疊。</p>}
 </div>:<p role="status">至少一檔沒有可用的成分資料，無法計算重疊程度。</p>}
 </>}
 </div>}
 </section></CardContent></Card>;
}
