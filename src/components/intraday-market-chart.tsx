"use client";
import {useMemo,useRef,useState,type PointerEvent} from "react";
import {CartesianGrid,Line,LineChart,ReferenceDot,ReferenceLine,ResponsiveContainer,XAxis,YAxis} from "recharts";
import {intradayPlot,intradayTimeAtPosition,secondsSinceMidnight,validateIntradaySeries,type IntradaySeries} from "@/lib/intraday-market";
import {chartScale,formatAxis} from "@/lib/chart-scale";

const exact=(v:number)=>v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
const clock=(v:number)=>[Math.floor(v/3600),Math.floor(v%3600/60)].map(n=>String(n).padStart(2,"0")).join(":");
function IntradayAxisTick({x=0,y=0,payload}:{x?:number;y?:number;payload?:{value?:number}}){
 const time=Number(payload?.value);
 if(!Number.isFinite(time))return null;
 return <text data-intraday-time={time} x={x} y={y+12} textAnchor="middle" fontSize={10} fill="var(--pp-chart-muted,#78817b)">{clock(time)}</text>;
}
export function IntradayMarketChart({series,asOfDate,maxGapSeconds,embedded=false}:{series:IntradaySeries;asOfDate:string;maxGapSeconds:number;embedded?:boolean}){
 const verified=useMemo(()=>validateIntradaySeries(series,asOfDate),[series,asOfDate]);
 const [chosen,setChosen]=useState<{identity:string;time:string}|null>(null);
 const [missingIdentity,setMissingIdentity]=useState<string|null>(null);
 const origin=useRef<{id:number;x:number;y:number}|null>(null);
 const points=verified?.points??[];
 const identity=verified?verified.instrument+":"+verified.date+":"+(verified.contract??""):"";
 const missing=missingIdentity===identity;
 const selected=points.find(p=>chosen?.identity===identity&&p.time===chosen.time)??points.at(-1);
 if(!verified||!selected||!Number.isFinite(maxGapSeconds)||maxGapSeconds<=0)return <p role="status" className="text-sm pp-readable-muted">分時資料未通過驗證，暫不顯示。</p>;
 const plot=intradayPlot(verified,maxGapSeconds);
 const scale=chartScale(points.map(p=>p.value),6,1);
 const start=verified.instrument==="TAIEX"?32400:31500,end=verified.instrument==="TAIEX"?48600:49500;
 const ticks=[start,36000,39600,43200,end];
 function down(event:PointerEvent<HTMLDivElement>){origin.current=event.isPrimary&&event.button===0?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;}
 function cancel(){origin.current=null;}
 function up(event:PointerEvent<HTMLDivElement>){
  const from=origin.current;origin.current=null;
  if(!from||!event.isPrimary||from.id!==event.pointerId||Math.hypot(from.x-event.clientX,from.y-event.clientY)>10)return;
  const root=event.currentTarget;
  const labels=root.querySelectorAll<SVGTextElement>("[data-intraday-time]");
  const first=labels[0],last=labels[labels.length-1],line=root.querySelector<SVGLineElement>(".recharts-reference-line line");
  if(!first||!last||!line||labels.length<2)return;
  const bounds=line.getBoundingClientRect();
  if(bounds.height<=0||event.clientY<bounds.top||event.clientY>bounds.bottom)return;
  const a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
  const time=intradayTimeAtPosition(event.clientX,{x:a.x+a.width/2,time:Number(first.dataset.intradayTime)},{x:b.x+b.width/2,time:Number(last.dataset.intradayTime)},points,maxGapSeconds);
  if(time){setChosen({identity,time});setMissingIdentity(null);}else setMissingIdentity(identity);
 }
 return <section className="min-w-0 space-y-2" data-testid="intraday-market-chart">
  {!embedded&&<><h3 className="text-base font-semibold">{verified.instrument==="TAIEX"?"加權指數分時":"台指期分時 · "+verified.contract}</h3><p className="text-xs pp-readable-muted">{verified.date} · 台北時間 · 一般交易時段 · 已取得的觀測資料，非即時行情</p></>}
  <div className="rounded-lg border border-current/10 p-2" aria-live="polite" data-testid="intraday-selected"><span className="text-xs pp-readable-muted">{missing?"上次觀測 · ":"觀測時間 · "}{selected.time}</span><strong className="ml-3 text-lg tabular-nums">{exact(selected.value)} 點</strong></div>
  <div className="h-64 min-w-0 md:h-80" data-testid="intraday-plot" onPointerDownCapture={down} onPointerUpCapture={up} onPointerCancelCapture={cancel} onPointerLeave={cancel}>
   <ResponsiveContainer width="100%" height="100%"><LineChart data={plot} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis type="number" dataKey="time" domain={[start,end]} ticks={ticks} interval={0} tick={<IntradayAxisTick/>}/><YAxis width={72} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11}}/><Line type="linear" dataKey="value" stroke="var(--pp-nav-stroke)" strokeWidth={2} connectNulls={false} dot={points.length<=12} isAnimationActive={false}/><ReferenceLine x={secondsSinceMidnight(selected.time)} stroke="var(--pp-chart-muted)" strokeDasharray="4 3"/><ReferenceDot x={secondsSinceMidnight(selected.time)} y={selected.value} r={4} fill="var(--pp-nav-stroke)" stroke="var(--pp-chart-muted)" strokeWidth={1}/></LineChart></ResponsiveContainer>
  </div>
  <label className="block text-xs">查看時間<input type="range" className="min-h-11 w-full" aria-label="查看分時指數時間" aria-valuetext={selected.time+" "+exact(selected.value)+" 點"} min={0} max={points.length-1} value={points.indexOf(selected)} onChange={e=>{const time=points[Number(e.target.value)]?.time;if(time){setChosen({identity,time});setMissingIdentity(null);}}}/></label>
  <p className="text-xs pp-readable-muted" role="status" data-testid="intraday-selection-status">{missing?"此位置沒有可驗證的觀測值。上方保留上次選取，請點選其他時間或使用滑桿。":"點選曲線或使用時間滑桿；僅顯示來源觀測值，缺失區間斷線，不以日收盤價補齊。"}</p>
 </section>;
}
