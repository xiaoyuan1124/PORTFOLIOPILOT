"use client";
import {useEffect,useState} from "react";
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {chartScale,formatAxis} from "@/lib/chart-scale";
import {validDate,taipeiDate} from "@/lib/stock-decision";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
type Point={date:string;contract:string;close:number};
type Cache={version:1;asOf:string;points:Point[]};
import {MarketMiniChart} from "./market-mini-chart";
export function TxFuturesChart({compact=false}:{compact?:boolean}){
 const [data,setData]=useState<Cache|null>(null),[error,setError]=useState(""),[range,setRange]=useState(20),[date,setDate]=useState<string|null>(null);
 const [settled,setSettled]=useState(false);
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;const base=process.env.NEXT_PUBLIC_BASE_PATH??"";void fetch(base+"/data/tw-tx-futures.json",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("尚未建立官方台指期快取");const v=await r.json() as Cache;const today=taipeiDate();if(v.version!==1||!Array.isArray(v.points)||!v.points.length||v.asOf!==v.points.at(-1)?.date||v.points.some((p,i)=>!validDate(p.date)||p.date>today||!/^\d{6}$/.test(p.contract)||!Number.isFinite(p.close)||p.close<=0||(i>0&&p.date<=v.points[i-1]!.date)))throw Error("官方期貨快取驗證失敗");if(active){setData(v);setError("");setSettled(true);}}).catch(e=>{if(active){setError(e instanceof Error?e.message:"台指期資料無法讀取");setSettled(true);}});return()=>{active=false;};},[resume]);
 const points=data?.points.slice(-range)??[],selected=points.find(p=>p.date===date)??points.at(-1),last=points.at(-1),prev=points.at(-2);
 const scale=chartScale(points.map(p=>p.close),6,1);
 const pct=last&&prev&&last.contract===prev.contract?(last.close/prev.close-1)*100:null;
 const fmt=(v:number)=>v.toLocaleString("zh-TW",{maximumFractionDigits:2});
 if(compact)return <MarketMiniChart loading={!settled} error={!!error} title="台指期 TX（近月）" value={last?fmt(last.close):"—"} date={last?.date??"尚未取得"} change={pct} values={(data?.points??[]).slice(-20).map(p=>p.close)} note={error?error:last?last.contract+" · 日盤收盤 · 點":"期交所一般交易時段"}/>;
 return <section className="space-y-2 min-w-0 border-t border-current/10 pt-3" data-testid="tx-futures-chart"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold">台指期 TX（近月）</h3><strong className="text-xl tabular-nums">{last?fmt(last.close):"—"} 點</strong></div>{pct!==null&&<strong className={"text-xs "+(pct>0?"wb-price-up":pct<0?"wb-price-down":"wb-price-flat")}>{pct>=0?"+":""}{pct.toFixed(2)}%</strong>}</div><p className="text-xs opacity-75">{last?last.date+" · "+last.contract+" 月契約":error||"讀取官方期貨資料"} · 一般交易時段收盤，非即時</p>
 {error&&data&&<p className="text-xs text-amber-700">更新失敗，保留 {data.asOf} 資料。</p>}
 {points.length>1&&<><div className="flex flex-wrap gap-1">{[20,60,120,260].map(n=><button key={n} className="min-h-11 min-w-[44px] rounded border px-2 text-xs" aria-pressed={range===n} onClick={()=>setRange(n)}>{n===260?"全部":n+"日"}</button>)}</div><p className="text-xs opacity-70">顯示 {points.length} 日：{points[0]?.date} ～ {points.at(-1)?.date}（總計 {data?.points.length??0} 日）{range!==260&&points.length<range?" · 歷史不足":""}</p><div className="h-40 min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis dataKey="date" tickFormatter={v=>points.length>120?String(v).slice(0,7):String(v).slice(5)} minTickGap={18} tick={{fontSize:12,fill:"var(--pp-chart-muted)"}}/><YAxis width={68} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:12,fill:"var(--pp-chart-muted)"}}/><Tooltip formatter={v=>[fmt(Number(v))+" 點","收盤價"]} labelFormatter={v=>{const p=points.find(x=>x.date===v);return String(v)+" "+(p?.contract??"");}}/><Area dataKey="close" name="收盤" stroke="#456b58" fill="#456b58" fillOpacity={.12} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div><label className="block text-xs">查看日期 {selected?.date} · {selected?.contract} · <strong>{selected?fmt(selected.close):"—"} 點</strong><input aria-label="查看台指期日期" type="range" className="w-full min-h-11" min={0} max={points.length-1} value={selected?points.indexOf(selected):0} onChange={e=>setDate(points[Number(e.target.value)]?.date??null)}/></label></>}
 <p className="text-xs opacity-65">近月原始價格，換月存在契約價差，不是連續還原報酬；缺資料不補猜。<a className="underline" href="https://www.taifex.com.tw/cht/3/futDailyMarketReport" target="_blank" rel="noreferrer">期交所</a></p></section>;
}
