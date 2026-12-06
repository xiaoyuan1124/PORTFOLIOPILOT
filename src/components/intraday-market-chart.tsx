"use client";
import {useMemo,useState} from "react";
import {CartesianGrid,Line,LineChart,ReferenceLine,ResponsiveContainer,XAxis,YAxis} from "recharts";
import {intradayPlot,secondsSinceMidnight,validateIntradaySeries,type IntradaySeries} from "@/lib/intraday-market";
import {chartScale,formatAxis} from "@/lib/chart-scale";

const exact=(v:number)=>v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
const clock=(v:number)=>[Math.floor(v/3600),Math.floor(v%3600/60)].map(n=>String(n).padStart(2,"0")).join(":");
export function IntradayMarketChart({series,asOfDate,maxGapSeconds}:{series:IntradaySeries;asOfDate:string;maxGapSeconds:number}){
 const verified=useMemo(()=>validateIntradaySeries(series,asOfDate),[series,asOfDate]);
 const [chosen,setChosen]=useState<string|null>(null);
 const points=verified?.points??[];
 const selected=points.find(p=>p.time===chosen)??points.at(-1);
 if(!verified||!selected||!Number.isFinite(maxGapSeconds)||maxGapSeconds<=0)return <p role="status" className="text-sm pp-readable-muted">分時資料未通過驗證，暫不顯示。</p>;
 const plot=intradayPlot(verified,maxGapSeconds);
 const scale=chartScale(points.map(p=>p.value),6,1);
 const start=verified.instrument==="TAIEX"?32400:31500,end=verified.instrument==="TAIEX"?48600:49500;
 const ticks=[start,36000,39600,43200,end];
 return <section className="min-w-0 space-y-2" data-testid="intraday-market-chart">
  <h3 className="text-base font-semibold">{verified.instrument==="TAIEX"?"加權指數分時":"台指期分時 · "+verified.contract}</h3>
  <p className="text-xs pp-readable-muted">{verified.date} · 台北時間 · 一般交易時段 · 已取得的觀測資料，非即時行情</p>
  <div className="rounded-lg border border-current/10 p-2" aria-live="polite" data-testid="intraday-selected"><span className="text-xs pp-readable-muted">{selected.time}</span><strong className="ml-3 text-lg tabular-nums">{exact(selected.value)} 點</strong></div>
  <div className="h-64 min-w-0 md:h-80" data-testid="intraday-plot">
   <ResponsiveContainer width="100%" height="100%"><LineChart data={plot} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis type="number" dataKey="time" domain={[start,end]} ticks={ticks} tickFormatter={clock} tick={{fontSize:11}}/><YAxis width={72} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11}}/><Line type="linear" dataKey="value" stroke="var(--pp-nav-stroke)" strokeWidth={2} connectNulls={false} dot={points.length<=12} isAnimationActive={false}/><ReferenceLine x={secondsSinceMidnight(selected.time)} stroke="var(--pp-chart-muted)" strokeDasharray="4 3"/></LineChart></ResponsiveContainer>
  </div>
  <label className="block text-xs">查看時間<input type="range" className="min-h-11 w-full" aria-label="查看分時指數時間" min={0} max={points.length-1} value={points.indexOf(selected)} onChange={e=>setChosen(points[Number(e.target.value)]?.time??null)}/></label>
  <p className="text-xs pp-readable-muted">僅顯示來源觀測值；缺失區間斷線，不以日收盤價補齊。</p>
 </section>;
}
