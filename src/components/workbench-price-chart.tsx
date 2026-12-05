"use client";
import {memo,useCallback,useMemo,useState,type PointerEvent} from "react";
import {useChartViewport,useChartFocus} from "./use-chart-viewport";
import {observedBarIndex} from "@/lib/chart-pointer";
import {CHART_KEYS,parseSimplePreferences,parseChartMode,readChartPreference,writeChartPreference} from "@/lib/chart-preferences";
import {useChartPreference} from "./use-chart-preference";
import {HistoryCoverageNote} from "./history-coverage-note";
import {TechnicalAnalysis} from "./technical-analysis";
import type {TwPriceHistorySeries} from "@/lib/price-history-data";
import {buildWorkbenchBars,type ChartBar} from "@/lib/workbench-chart";
import {taipeiDate} from "@/lib/stock-decision";
const periods=[["day","日"],["week","週"],["month","月"]] as const;
const maKeys=["ma20","ma60","ma240"] as const;
const maColors={ma20:"#c08a34",ma60:"#7999d8",ma240:"#a98bc9"};
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("zh-TW",{maximumFractionDigits:2});
export function WorkbenchPriceChart({history}:{history:TwPriceHistorySeries}){
 const [pro,setPro]=useState(()=>readChartPreference(CHART_KEYS.mode,parseChartMode));
 return <div className="space-y-2 min-w-0" data-testid="workbench-price-chart"><button type="button" className="min-h-11 rounded border border-current/20 px-3 text-sm" onClick={()=>{setPro(!pro);writeChartPreference(CHART_KEYS.mode,pro?"simple":"pro");}}>{pro?"切換簡易圖":"開啟專業技術分析"}</button>{pro?<TechnicalAnalysis key={history.market+":"+history.symbol} history={history}/>:<SimpleWorkbenchPriceChart history={history}/>}</div>;
}
function SimpleWorkbenchPriceChart({history}:{history:TwPriceHistorySeries}){
 const [prefs,setPrefs]=useChartPreference(CHART_KEYS.simple,parseSimplePreferences);
 const {period,mode,count,mas}=prefs;
 const [cursor,setCursor]=useState<string|null>(null),[full,setFull]=useState(false);
 const {ref,layout}=useChartViewport();const close=useCallback(()=>setFull(false),[]);useChartFocus(ref,full,close);
 const {width:W,left,right,height:H}=layout,plotBottom=H-30,priceBottom=plotBottom-45;
 const asOf=taipeiDate();
 const bars=useMemo(()=>buildWorkbenchBars(history.points,history.candles??[],asOf,period),[history,asOf,period]);
 const rows=useMemo(()=>bars.slice(-count),[bars,count]);
 const candleCount=rows.filter(b=>b.open!==null).length;
 const selected=rows.find(b=>b.date===cursor)??rows.at(-1);
 const values=useMemo(()=>rows.flatMap(b=>[b.close,...(mode==="candle"&&b.open!==null?[b.low!,b.high!]:[]),...mas.flatMap(k=>b[k]===null?[]:[b[k]])]),[rows,mode,mas]);
 const lo=Math.min(...values),hi=Math.max(...values),pad=Math.max((hi-lo)*.08,Math.abs(hi)*.001,.01);
 const min=lo-pad,max=hi+pad;
 const x=(i:number)=>left+(i+.5)*(right-left)/Math.max(1,rows.length);
 const y=(v:number)=>16+(max-v)*(priceBottom-16)/(max-min);
 const selectedIndex=selected?rows.indexOf(selected):-1;
 function selectPointer(event:PointerEvent<SVGSVGElement>){const svg=event.currentTarget,matrix=svg.getScreenCTM();if(!matrix)return;const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(matrix.inverse());if(local.y<8||local.y>plotBottom+6)return;const index=observedBarIndex(local.x,left,right,rows.length);if(index>=0)setCursor(rows[index]?.date??null);}
 if(!rows.length)return <p role="status" className="p-3 text-xs">歷史價格缺少有效資料或存在衝突，暫不繪圖。</p>;
 return <section ref={ref} className={"space-y-2 min-w-0 "+(full?"pp-chart-focus":"")} role={full?"dialog":undefined} aria-modal={full?true:undefined} aria-label="簡易歷史價格圖" data-testid="simple-workbench-price-chart">
  <div className="pp-chart-focus-toolbar"><strong className="text-sm">{history.symbol} {history.name} · 價格走勢</strong><button type="button" data-chart-exit={full?true:undefined} className="min-h-11 min-w-[44px] rounded border border-current/15 px-2 text-xs" onClick={()=>setFull(v=>!v)}>{full?"退出全螢幕":"全螢幕"}</button></div>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div role="group" aria-label="K線週期" className="workbench-subtabs">{periods.map(([key,label])=><button type="button" key={key} aria-pressed={period===key} onClick={()=>{setPrefs({...prefs,period:key});setCursor(null);}}>{label}K</button>)}</div>
   <div role="group" aria-label="圖表類型" className="workbench-subtabs">{[["candle","K線"],["close","收盤線"]].map(([key,label])=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>setPrefs({...prefs,mode:key as typeof mode})}>{label}</button>)}</div>
  </div>
  <p className="text-xs opacity-75">原始股價 · 未還原權息</p>
  <details className="rounded-lg border border-current/10 px-3" data-testid="simple-chart-options"><summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium">圖表設定 · 均線與顯示筆數</summary><div className="space-y-2 pb-2"><label className="flex min-h-11 items-center gap-2 text-xs">顯示 <select aria-label="圖表筆數" className="min-h-11 rounded border border-current/15 bg-transparent p-2" value={count} onChange={e=>{setPrefs({...prefs,count:Number(e.target.value)});setCursor(null);}}>{[30,60,120,240].map(n=><option key={n} value={n}>{n} 筆</option>)}</select></label>
  <div className="flex flex-wrap gap-3" role="group" aria-label="日均線">{maKeys.map(k=><label className="flex min-h-11 items-center gap-1 text-xs" key={k}><input type="checkbox" checked={mas.includes(k)} onChange={e=>setPrefs({...prefs,mas:e.target.checked?[...mas,k]:mas.filter(v=>v!==k)})}/><span style={{color:maColors[k]}}>{k.slice(2)}日MA</span></label>)}</div>
  <p className="text-xs pp-readable-muted">均線按日收盤計算，週／月圖顯示區間末日數值。</p>
  </div></details>
  <p className="text-xs opacity-75">{rows[0]?.start} ～ {rows.at(-1)?.date} · {rows.length} 筆 · {candleCount} 筆有完整區間OHLCV</p>
  {mode==="candle"&&candleCount<rows.length?<p className="text-xs text-amber-700 dark:text-amber-300" role="status">缺少開高低或成交量的期間僅畫收盤點，不以收盤價捏造 K 線。週／月為快取內可見交易日聚合，首尾可能是未完整週期。</p>:null}
  {selected?<div className="pp-chart-readout" data-testid="simple-chart-readout"><div className="flex flex-wrap items-baseline justify-between gap-1"><span className="text-xs pp-readable-muted" data-testid="simple-selected-date">{selected.date}</span><strong className="text-lg tabular-nums">收 {fmt(selected.close)}</strong></div><div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums"><span>開 {fmt(selected.open)}</span><span>高 {fmt(selected.high)}</span><span>低 {fmt(selected.low)}</span><span>成交股數 {fmt(selected.volume)}</span></div></div>:null}
  <svg role="img" aria-label="官方歷史價格、日均線與成交股數圖" viewBox={`0 0 ${W} ${H}`} className="pp-chart-scrub pp-responsive-chart w-full" onPointerDown={e=>{if(e.button!==0)return;selectPointer(e);try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}}} onPointerMove={e=>{if(e.pointerType==="mouse"||e.currentTarget.hasPointerCapture(e.pointerId))selectPointer(e);}}>
   <StaticPricePlot rows={rows} mode={mode} mas={mas} min={min} max={max} width={W} left={left} right={right} priceBottom={priceBottom} plotBottom={plotBottom}/>
   {selectedIndex>=0&&selected?<g><line x1={x(selectedIndex)} x2={x(selectedIndex)} y1={12} y2={plotBottom} stroke="currentColor" strokeDasharray="3 3" opacity=".55"/><line x1={left} x2={right} y1={y(selected.close)} y2={y(selected.close)} stroke="currentColor" strokeDasharray="3 3" opacity=".45"/><circle cx={x(selectedIndex)} cy={y(selected.close)} r="3" fill="var(--pp-chart-line)" stroke="currentColor"/></g>:null}
   <text data-chart-axis x={left} y={H-8} fontSize="12" fill="currentColor">{rows[0]?.date.slice(5)}</text><text data-chart-axis x={right} y={H-8} fontSize="12" textAnchor="end" fill="currentColor">{rows.at(-1)?.date.slice(5)}</text><text data-chart-axis x={right+5} y={plotBottom-5} fontSize="12" fill="currentColor">量（股）</text>
  </svg>
  <label className="block text-xs">查看日期：<input type="range" min={0} max={Math.max(0,rows.length-1)} value={Math.max(0,selectedIndex)} onChange={e=>setCursor(rows[Number(e.target.value)]?.date??null)} className="block min-h-11 w-full" aria-label="查看圖表日期"/></label>
  <HistoryCoverageNote history={history}/>
 </section>;
}

// Date-cursor changes only redraw the crosshair and selected metrics. The
// candle/volume/MA geometry retains the same memoized props and is reused.
const StaticPricePlot=memo(function StaticPricePlot({rows,mode,mas,min,max,width,left,right,priceBottom,plotBottom}:{rows:ChartBar[];mode:"candle"|"close";mas:readonly (typeof maKeys)[number][];min:number;max:number;width:number;left:number;right:number;priceBottom:number;plotBottom:number}){
 const x=(i:number)=>left+(i+.5)*(right-left)/Math.max(1,rows.length);
 const y=(v:number)=>16+(max-v)*(priceBottom-16)/(max-min);
 const half=Math.max(.45,Math.min(6,(right-left)/Math.max(1,rows.length)*.33));
 const maxVolume=Math.max(1,...rows.map(b=>b.volume??0));
 const series=(key:"close"|typeof maKeys[number])=>{let d="",prev=false;rows.forEach((b,i)=>{const v=b[key];if(v===null){prev=false;return;}d+=(prev?" L":" M")+x(i)+" "+y(v);prev=true;});return d;};
 return <g data-testid="static-price-plot" data-plot-width={width}>
   {[0,1,2,3].map(i=>{const v=max-(max-min)*i/3;return <g key={i}><line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".12"/><text data-chart-axis x={right+5} y={y(v)+4} fontSize="12" fill="currentColor" opacity=".75">{fmt(v)}</text></g>;})}
   {mode==="close"?<path d={series("close")} fill="none" stroke="currentColor" strokeWidth="1.8"/>:rows.map((b,i)=>b.open===null?<circle key={b.date} cx={x(i)} cy={y(b.close)} r={Math.min(2.2,(right-left)/rows.length/2)} fill="currentColor"/>:<g key={b.date} className={b.close>b.open?"wb-price-up":b.close<b.open?"wb-price-down":"wb-price-flat"}><line x1={x(i)} x2={x(i)} y1={y(b.high!)} y2={y(b.low!)} stroke="currentColor"/><rect x={x(i)-half} y={Math.min(y(b.open),y(b.close))} width={half*2} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))} fill="currentColor"/></g>)}
   {mas.map(k=><path key={k} d={series(k)} fill="none" stroke={maColors[k]} strokeWidth="1.5"/>)}
   {rows.map((b,i)=>b.volume!==null?<rect key={b.date} x={x(i)-half} y={plotBottom-32*b.volume/maxVolume} width={half*2} height={32*b.volume/maxVolume} fill="currentColor" opacity=".25"/>:null)}
   <line x1={left} x2={right} y1={plotBottom} y2={plotBottom} stroke="currentColor" opacity=".18"/>
 </g>;
});
