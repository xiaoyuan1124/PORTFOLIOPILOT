"use client";
import {useEffect,useState} from "react";
import type {AppState} from "@/lib/types";
import {TRACKED_EVENT,readTracked,type TrackedSeries} from "@/lib/tracked-analysis";
export function TrackedResearchPanel({state,onOpen}:{state:AppState;onOpen:(key:string,type:"stock"|"etf")=>void}){
 const [data,setData]=useState<TrackedSeries[]>([]),[show,setShow]=useState(false);
 useEffect(()=>{let active=true;const refresh=()=>{if(active)setData(readTracked());};void Promise.resolve().then(refresh);window.addEventListener(TRACKED_EVENT,refresh);window.addEventListener("storage",refresh);return()=>{active=false;window.removeEventListener(TRACKED_EVENT,refresh);window.removeEventListener("storage",refresh);};},[]);
 const tracked=new Map<string,"stock"|"etf">();
 for(const w of state.watchlist??[])tracked.set(w.venue+":"+w.symbol.trim().toUpperCase(),w.type);
 for(const h of state.holdings){if(h.market!=="TW"||h.type==="cash"||h.quantity<=0)continue;if(h.priceSource==="TWSE"||h.priceSource==="TPEx")tracked.set(h.priceSource+":"+h.symbol.trim().toUpperCase(),h.type);else{const matches=data.filter(s=>s.key.split(":")[1]===h.symbol.trim().toUpperCase());if(matches.length===1)tracked.set(matches[0]!.key,h.type);}}
 if(!tracked.size)return null;
 const fmt=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("zh-TW",{maximumFractionDigits:2});
 return <details className="rounded-xl border border-current/15 p-3" data-testid="tracked-research"><summary className="cursor-pointer text-sm font-semibold" onClick={()=>setShow(v=>!v)}>持股與自選 · 每日研究快照（{tracked.size}）</summary><p className="text-xs mt-2 opacity-75">先讀取本機上次成功結果；App 開啟或回到前景會自動補充最近30根已驗證日資料。原始價格變動非含息報酬。</p>{[...tracked].slice(0,show?100:8).map(([key,type])=>{const s=data.find(x=>x.key===key),last=s?.rows.at(-1);return <div key={key} className="mt-2 rounded border border-current/15 p-2 text-xs"><button type="button" className="font-semibold min-h-10 text-left" onClick={()=>onOpen(key,type)}>{key.split(":")[1]} {s?.name??""} · {type==="etf"?"ETF":"個股"}</button><p>{last?last.date+" · 收盤 "+fmt(last.close)+" · 原始日變動 "+fmt(last.rawPct)+"%":"尚無已驗證快照，等待官方資料預載"}</p>{last&&<><p>20MA {fmt(last.ma20)} · 乖離 {fmt(last.bias)}% · RSI {fmt(last.rsi)} · DIF {fmt(last.dif)} · KD {fmt(last.k)}/{fmt(last.d)}</p><details className="mt-1"><summary className="cursor-pointer">最近 {s?.rows.length} 日</summary><div className="max-h-52 overflow-y-auto">{s?.rows.slice().reverse().map(r=><div key={r.date} className="flex flex-wrap justify-between gap-1 border-t border-current/10 py-1"><span>{r.date}</span><span>{fmt(r.close)}</span><span>{fmt(r.rawPct)}%</span><span>RSI {fmt(r.rsi)}</span></div>)}</div></details></>}</div>;})}<p className="mt-2 text-xs opacity-65">最多保存100檔；不含尚未接入的美股行情、ETF成分及財報變動。非即時行情。</p></details>;
}
