"use client";
import {useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import {calculatePortfolioStress,STRESS_PRESETS,type StressScenario} from "@/lib/portfolio-stress";
import {money} from "@/lib/utils";
import {Card,CardContent} from "./ui";
export function PortfolioStressTest({state}:{state:AppState}){
 const [scenario,setScenario]=useState<StressScenario>({twPct:STRESS_PRESETS[0].twPct,usPct:STRESS_PRESETS[0].usPct,fxPct:STRESS_PRESETS[0].fxPct});
 const [open,setOpen]=useState(false);
 const result=useMemo(()=>{if(!open)return null;try{return calculatePortfolioStress(state.holdings,state.usdTwd,scenario);}catch{return null;}},[open,state.holdings,state.usdTwd,scenario]);
 const labels={TW:"台股／台股 ETF",US:"美股／美股 ETF",TWD:"台幣現金",USD:"美元現金"};
 return <Card><CardContent><section data-testid="portfolio-stress-test">
 <button type="button" aria-expanded={open} aria-controls="portfolio-stress-body" onClick={()=>setOpen(v=>!v)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-semibold"><span>市場壓力測試</span><span className="text-xs pp-readable-muted">{open?"收起":"展開"}</span></button>
 {open&&<div id="portfolio-stress-body" className="space-y-3 pt-2 text-sm">
 <p className="text-xs pp-readable-muted">使用目前本機估值，假設各市場證券同步變動；ETF 按掛牌市場直接估算，不再加計成分股。美元現金只受匯率影響。不是市場預測，未含費稅。</p>
 <div className="flex flex-wrap gap-2">{STRESS_PRESETS.map(p=><button className="min-h-11 rounded-lg border border-current/20 px-3 text-xs" type="button" key={p.label} onClick={()=>setScenario({twPct:p.twPct,usPct:p.usPct,fxPct:p.fxPct})}>{p.label}</button>)}</div>
 {([["twPct","台股漲跌"],["usPct","美股漲跌"],["fxPct","美元兌台幣變動"]] as const).map(([key,label])=><label key={key} className="block"><span className="flex justify-between gap-2"><span>{label}</span><strong>{scenario[key]>0?"+":""}{scenario[key]}%</strong></span><input type="range" aria-label={label} className="w-full min-h-11 accent-[#54836c]" min={key==="fxPct"?-30:-60} max={key==="fxPct"?30:40} step={1} value={scenario[key]} onChange={e=>setScenario(s=>({...s,[key]:Number(e.target.value)}))}/></label>)}
 {result&&result.before<=0?<div role="status" data-testid="stress-result" className="rounded-xl border border-current/15 p-3 text-xs pp-readable-muted">尚無有效資產市值，無法估算情境後資產；請先建立有效資產部位。</div>:result?<div className="rounded-xl border border-current/15 p-3 space-y-2" data-testid="stress-result"><p className="text-xs">情境後資產</p><strong className="block break-all text-2xl tabular-nums">{money(result.after)}</strong><p>變動 {result.delta>=0?"+":""}{money(result.delta)}（{result.pct===null?"—":result.pct.toFixed(2)+"%"}）</p>{result.rows.filter(r=>r.before>0).map(r=><div key={r.key} className="flex flex-wrap justify-between gap-2 text-xs"><span>{labels[r.key as keyof typeof labels]}</span><span>{money(r.before)} → {money(r.after)}</span></div>)}</div>:<p role="status">資料無法安全估算。</p>}
 </div>}
 </section></CardContent></Card>;
}
