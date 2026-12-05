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
 const [settled,setSettled]=useState(false);
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;void researchBenchmarks().then(cache=>verifiedIndexPoints(benchmarkById(cache,"TWSE:TAIEX-PRICE"),taipeiDate())).then(points=>{if(active){setRows(points);setError("");setSettled(true);}}).catch(e=>{if(active){setError(e instanceof Error?e.message:"指數讀取失敗");setSettled(true);}});return()=>{active=false;};},[resume]);
 const points=indexWindow(rows,range),last=rows.at(-1),prev=rows.at(-2),selected=points.find(p=>p.date===selectedDate)??points.at(-1),scale=chartScale(points.map(p=>p.value),6,1);
 const pct=last&&prev?(last.value/prev.value-1)*100:null;
 if(compact)return <MarketMiniChart loading={!settled} error={!!error} title="加權指數（現貨）" value={last?exact(last.value):"—"} date={last?.date??"尚未取得"} change={pct} values={rows.slice(-20).map(p=>p.value)} note={error?error:"TWSE 官方收盤 · 點"}/>;
 return <section className="space-y-2 min-w-0" data-testid="taiex-chart"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold">台股加權指數 TAIEX（現貨）</h3><strong className="text-xl tabular-nums">{last?exact(last.value):"—"} 點</strong></div>{pct!==null&&<strong className={"text-sm tabular-nums "+(pct>0?"wb-price-up":pct<0?"wb-price-down":"")}>{pct>=0?"+":""}{pct.toFixed(2)}%</strong>}</div>
 <p className="text-xs opacity-75">{last?last.date+" · TWSE 官方收盤 · 共 "+rows.length+" 交易日":error||(settled?"無有效官方加權指數":"讀取官方加權指數")} · 非即時行情</p>{error&&last&&<p className="text-xs text-amber-700 dark:text-amber-300">更新失敗，保留 {last.date} 資料。</p>}
 {points.length>1&&<><div className="flex flex-wrap gap-1">{[20,60,120,240,480,0].map(n=><button key={n} type="button" className="min-h-11 min-w-[44px] rounded border px-2 text-xs" aria-pressed={range===n} onClick={()=>{setRange(n);setSelectedDate(null);}}>{n===0?"全部":n+"日"}</button>)}</div><p className="text-xs opacity-70">顯示 {points.length} 日：{points[0]?.date} ～ {points.at(-1)?.date}{range>0&&points.length<range?"（歷史不足）":""}</p>
 <div className="h-44 min-w-0" data-testid="taiex-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis dataKey="date" tickFormatter={v=>points.length>120?String(v).slice(0,7):String(v).slice(5)} minTickGap={18} tick={{fontSize:12,fill:"var(--pp-chart-muted)"}}/><YAxis width={72} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:12,fill:"var(--pp-chart-muted)"}}/><Tooltip formatter={v=>[exact(Number(v))+" 點","加權指數"]} labelFormatter={v=>String(v)}/><Area dataKey="value" name="現貨收盤" stroke="#537c9e" fill="#537c9e" fillOpacity={.12} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div>
 <label className="block text-xs">查看日期 <span data-testid="taiex-selected-value">{selected?.date} · <strong>{selected?exact(selected.value):"—"} 點</strong></span><input aria-label="查看加權指數日期" type="range" className="w-full min-h-11" min={0} max={points.length-1} value={selected?points.indexOf(selected):0} onChange={e=>setSelectedDate(points[Number(e.target.value)]?.date??null)}/></label></>}
 <p className="text-xs opacity-65">現貨價格指數，非含息報酬。<a href="https://www.twse.com.tw/zh/indices/taiex/fmtqik.html" target="_blank" rel="noreferrer" className="underline">證交所</a></p></section>;
}
