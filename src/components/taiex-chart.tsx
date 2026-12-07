"use client";
import {useEffect,useState} from "react";
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {researchBenchmarks} from "@/lib/research-data";
import {benchmarkById} from "@/lib/benchmark";
import {taipeiDate} from "@/lib/stock-decision";
import {chartScale,formatAxis} from "@/lib/chart-scale";
import {verifiedIndexPoints,indexWindow} from "@/lib/home-market-history";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
type Point={date:string;value:number};
const exact=(v:number)=>v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
import {MarketMiniChart} from "./market-mini-chart";
export function TaiexChart({compact=false}:{compact?:boolean}){
 const [rows,setRows]=useState<Point[]>([]),[range,setRange]=useState(60),[selectedDate,setSelectedDate]=useState<string|null>(null),[error,setError]=useState("");
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;void researchBenchmarks().then(cache=>verifiedIndexPoints(benchmarkById(cache,"TWSE:TAIEX-PRICE"),taipeiDate())).then(points=>{if(active){setRows(points);setError("");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"指數讀取失敗");});return()=>{active=false;};},[resume]);
 const points=indexWindow(rows,range),last=rows.at(-1),prev=rows.at(-2),selected=points.find(p=>p.date===selectedDate)??points.at(-1),scale=chartScale(points.map(p=>p.value),6,1);
 const pct=last&&prev?(last.value/prev.value-1)*100:null;
 if(compact)return <MarketMiniChart title="加權指數（現貨）" value={last?exact(last.value):"—"} date={last?.date??"尚未取得"} change={pct} values={rows.slice(-20).map(p=>p.value)} note={error?error:"TWSE 官方收盤 · 點"}/>;
 return <section className="space-y-2 min-w-0" data-testid="taiex-chart"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold">台股加權指數 TAIEX（現貨）</h3><strong className="text-xl tabular-nums">{last?exact(last.value):"—"} 點</strong></div>{pct!==null&&<strong className={"text-sm tabular-nums "+(pct>0?"wb-price-up":pct<0?"wb-price-down":"")}>{pct>=0?"+":""}{pct.toFixed(2)}%</strong>}</div>
 <p className="text-xs opacity-75">{last?last.date+" · TWSE 官方收盤 · 共 "+rows.length+" 交易日":error||"讀取官方加權指數"} · 非即時行情</p>{error&&last&&<p className="text-xs text-amber-700 dark:text-amber-300">更新失敗，保留 {last.date} 資料。</p>}
 {points.length>1&&<><div className="flex flex-wrap gap-1">{[20,60,120,240,480,0].map(n=><button key={n} type="button" className="min-h-11 min-w-11 rounded border px-2 text-xs" aria-pressed={range===n} onClick={()=>{setRange(n);setSelectedDate(null);}}>{n===0?"全部":n+"日"}</button>)}</div><p className="text-xs opacity-70">顯示 {points.length} 日：{points[0]?.date} ～ {points.at(-1)?.date}{range>0&&points.length<range?"（歷史不足）":""}</p>
 <div className="h-64 min-w-0 md:h-80" data-testid="taiex-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis dataKey="date" tickFormatter={v=>points.length>120?String(v).slice(0,7):String(v).slice(5)} minTickGap={18} tick={{fontSize:10}}/><YAxis width={72} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11}}/><Tooltip formatter={v=>[exact(Number(v))+" 點","加權指數"]} labelFormatter={v=>String(v)}/><Area dataKey="value" name="現貨收盤" stroke="#537c9e" fill="#537c9e" fillOpacity={.12} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div>
 <label className="block text-xs">查看日期 <span data-testid="taiex-selected-value">{selected?.date} · <strong>{selected?exact(selected.value):"—"} 點</strong></span><input aria-label="查看加權指數日期" type="range" className="w-full min-h-11" min={0} max={points.length-1} value={selected?points.indexOf(selected):0} onChange={e=>setSelectedDate(points[Number(e.target.value)]?.date??null)}/></label></>}
 <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs pp-readable-muted" data-testid="taiex-source-row"><span>現貨價格指數（非含息）</span><a href="https://www.twse.com.tw/zh/indices/taiex/mi-5min-indices.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-current/20 px-3 underline" data-testid="taiex-official-intraday-link">官方分時查詢</a><a href="https://www.twse.com.tw/zh/indices/taiex/fmtqik.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center underline">證交所日行情</a></div></section>;
}
