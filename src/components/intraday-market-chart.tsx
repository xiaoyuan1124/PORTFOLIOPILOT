"use client";
import {useMemo,useRef,useState,type PointerEvent} from "react";
import {CartesianGrid,Line,LineChart,ReferenceDot,ReferenceLine,ResponsiveContainer,XAxis,YAxis} from "recharts";
import {intradayGesture,intradayPlot,intradayTimeAtPosition,secondsSinceMidnight,validateIntradaySeries,type IntradaySeries} from "@/lib/intraday-market";
import {chartScale,formatAxis} from "@/lib/chart-scale";

const exact=(v:number)=>v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
const clock=(v:number)=>[Math.floor(v/3600),Math.floor(v%3600/60)].map(n=>String(n).padStart(2,"0")).join(":");
function IntradayAxisTick({x=0,y=0,payload}:{x?:number;y?:number;payload?:{value?:number}}){
 const time=Number(payload?.value);
 if(!Number.isFinite(time))return null;
 return <text data-intraday-time={time} x={x} y={y+12} textAnchor="middle" fontSize={10} fill="var(--pp-chart-muted,#78817b)">{clock(time)}</text>;
}
export function IntradayMarketChart({series,asOfDate,maxGapSeconds,embedded=false,bucketSeconds}:{series:IntradaySeries;asOfDate:string;maxGapSeconds:number;embedded?:boolean;bucketSeconds?:number}){
 const verified=useMemo(()=>validateIntradaySeries(series,asOfDate),[series,asOfDate]);
 const [chosen,setChosen]=useState<{identity:string;time:string}|null>(null);
 const [missingIdentity,setMissingIdentity]=useState<string|null>(null);
 const origin=useRef<{id:number;x:number;y:number;mode:"pending"|"scrub"}|null>(null);
 const points=verified?.points??[];
 const identity=verified?verified.instrument+":"+verified.date+":"+(verified.contract??""):"";
 const missing=missingIdentity===identity;
 const selected=points.find(p=>chosen?.identity===identity&&p.time===chosen.time)??points.at(-1);
 if(!verified||!selected||!Number.isFinite(maxGapSeconds)||maxGapSeconds<=0)return <p role="status" className="text-sm pp-readable-muted">分時資料未通過驗證，暫不顯示。</p>;
 const plot=intradayPlot(verified,maxGapSeconds,bucketSeconds);
 const scale=chartScale(points.map(p=>p.value),6,1);
 const start=verified.instrument==="TAIEX"?32400:31500,end=verified.instrument==="TAIEX"?48600:49500;
 const ticks=[start,36000,39600,43200,end];
 function selectAt(surface:HTMLDivElement,x:number,y:number){
  const root=surface.parentElement;
  if(!root)return;
  const labels=root.querySelectorAll<SVGTextElement>("[data-intraday-time]");
  const first=labels[0],last=labels[labels.length-1],line=root.querySelector<SVGLineElement>(".recharts-reference-line line");
  if(!first||!last||!line||labels.length<2)return;
  const bounds=line.getBoundingClientRect();
  if(bounds.height<=0||y<bounds.top||y>bounds.bottom)return;
  const a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
  const time=intradayTimeAtPosition(x,{x:a.x+a.width/2,time:Number(first.dataset.intradayTime)},{x:b.x+b.width/2,time:Number(last.dataset.intradayTime)},points,maxGapSeconds,bucketSeconds);
  if(time){setChosen(prev=>prev?.identity===identity&&prev.time===time?prev:{identity,time});setMissingIdentity(null);}else setMissingIdentity(identity);
 }
 function down(event:PointerEvent<HTMLDivElement>){
  if(!event.isPrimary){origin.current=null;return;}
  origin.current=event.button===0?{id:event.pointerId,x:event.clientX,y:event.clientY,mode:"pending"}:null;
  if(origin.current)event.currentTarget.setPointerCapture(event.pointerId);
 }
 function cancel(){origin.current=null;}
 function move(event:PointerEvent<HTMLDivElement>){
  const from=origin.current;
  if(!from||!event.isPrimary||from.id!==event.pointerId)return;
  if(from.mode==="pending"){
   const mode=intradayGesture(event.clientX-from.x,event.clientY-from.y);
   if(mode==="pending")return;
   if(mode==="scroll"){cancel();return;}
   from.mode="scrub";
  }
  selectAt(event.currentTarget,event.clientX,from.y);
 }
 function up(event:PointerEvent<HTMLDivElement>){
  const from=origin.current;origin.current=null;
  if(!from||!event.isPrimary||from.id!==event.pointerId)return;
  if(from.mode==="scrub"||intradayGesture(event.clientX-from.x,event.clientY-from.y)==="pending")selectAt(event.currentTarget,event.clientX,from.mode==="scrub"?from.y:event.clientY);
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
 }
 return <section className="min-w-0 space-y-2" data-testid="intraday-market-chart">
  {!embedded&&<><h3 className="text-base font-semibold">{verified.instrument==="TAIEX"?"加權指數分時":"台指期分時 · "+verified.contract}</h3><p className="text-xs pp-readable-muted">{verified.date} · 台北時間 · 一般交易時段 · 已取得的觀測資料，非即時行情</p></>}
  <div className="rounded-lg border border-current/10 p-2" aria-live="polite" data-testid="intraday-selected"><span className="text-xs pp-readable-muted">{missing?"上次觀測 · ":"觀測時間 · "}{selected.time}</span><strong className="ml-3 text-lg tabular-nums">{exact(selected.value)} 點</strong></div>
  <div className="relative h-64 min-w-0 md:h-80" data-testid="intraday-plot">
   <ResponsiveContainer width="100%" height="100%"><LineChart data={plot} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis type="number" dataKey="time" domain={[start,end]} ticks={ticks} interval={0} tick={<IntradayAxisTick/>}/><YAxis width={72} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11}}/><Line type="linear" dataKey="value" stroke="var(--pp-nav-stroke)" strokeWidth={2} connectNulls={false} dot={points.length<=12} isAnimationActive={false}/><ReferenceLine x={secondsSinceMidnight(selected.time)} stroke="var(--pp-chart-muted)" strokeDasharray="4 3"/><ReferenceDot x={secondsSinceMidnight(selected.time)} y={selected.value} r={4} fill="var(--pp-nav-stroke)" stroke="var(--pp-chart-muted)" strokeWidth={1}/></LineChart></ResponsiveContainer>
   {/* Stable hit surface: SVG descendants may be replaced during selection updates. Native vertical scrolling and pinch zoom remain enabled. */}
   <div data-testid="intraday-hit-surface" aria-hidden="true" className="absolute inset-0 cursor-crosshair select-none" style={{touchAction:"pan-y pinch-zoom"}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={e=>{if(e.target===e.currentTarget&&origin.current?.id===e.pointerId)cancel();}}/>
  </div>
  <label className="block text-xs">查看時間<input type="range" className="min-h-11 w-full" aria-label="查看分時指數時間" aria-valuetext={selected.time+" "+exact(selected.value)+" 點"} min={0} max={points.length-1} value={points.indexOf(selected)} onChange={e=>{const time=points[Number(e.target.value)]?.time;if(time){setChosen({identity,time});setMissingIdentity(null);}}}/></label>
  <p className="text-xs pp-readable-muted" role="status" data-testid="intraday-selection-status">{missing?"此位置沒有可驗證的觀測值。上方保留上次選取，請點選其他時間或使用滑桿。":"點選或左右拖曳曲線，也可使用滑桿；僅顯示來源觀測值，缺失區間斷線，不以日收盤價補齊。"}</p>
 </section>;
}
