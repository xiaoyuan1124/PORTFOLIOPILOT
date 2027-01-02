"use client";
import {fetchPublicData} from "@/lib/public-data-fetch";
import {useEffect,useState} from "react";
import {IntradayMarketChart} from "./intraday-market-chart";
import {validateTxIntradayCache,type TxIntradayCache} from "@/lib/tx-intraday-cache";
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {chartScale,formatAxis} from "@/lib/chart-scale";
import {validDate,taipeiDate} from "@/lib/stock-decision";
import {validateTxNightReport,validateTxNightObservations,txNightPlot,txNightClock} from "@/lib/tx-night-report";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
type Point={date:string;contract:string;close:number};
type Cache={version:1;asOf:string;points:Point[];night?:unknown};
import {MarketMiniChart} from "./market-mini-chart";
export function TxFuturesChart({compact=false}:{compact?:boolean}){
 const [data,setData]=useState<Cache|null>(null),[error,setError]=useState(""),[range,setRange]=useState(20),[date,setDate]=useState<string|null>(null);
 const [intraday,setIntraday]=useState<TxIntradayCache|null>(null),[mode,setMode]=useState<"intraday"|"daily">("intraday");
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;const base=process.env.NEXT_PUBLIC_BASE_PATH??"";void fetchPublicData(base+"/data/tw-tx-futures.json",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("尚未建立官方台指期快取");const v=await r.json() as Cache;const today=taipeiDate();if(v.version!==1||!Array.isArray(v.points)||!v.points.length||v.asOf!==v.points.at(-1)?.date||v.points.some((p,i)=>!validDate(p.date)||p.date>today||!/^\d{6}$/.test(p.contract)||!Number.isFinite(p.close)||p.close<=0||(i>0&&p.date<=v.points[i-1]!.date)))throw Error("官方期貨快取驗證失敗");if(active){setData(v);setError("");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"台指期資料無法讀取");});return()=>{active=false;};},[resume]);
 const points=data?.points.slice(-range)??[],selected=points.find(p=>p.date===date)??points.at(-1),last=points.at(-1),prev=points.at(-2);
 const reference=data?.points.at(-1);
 const night=validateTxNightReport(data?.night);
 const nightPoints=night?validateTxNightObservations(night):null;
 const nightScale=chartScale(nightPoints?.map(p=>p.value)??[],6,1);
 useEffect(()=>{
  if(compact||!reference)return;
  let active=true;
  const base=process.env.NEXT_PUBLIC_BASE_PATH??"";
  void fetchPublicData(base+"/data/tw-tx-intraday.json",{cache:"no-store"}).then(async r=>{
   if(!r.ok)throw Error("intraday unavailable");
   const raw:unknown=await r.json();return validateTxIntradayCache(raw,reference,taipeiDate());
  }).then(cache=>{if(active)setIntraday(cache);}).catch(()=>{if(active)setIntraday(null);});
  return()=>{active=false;};
 },[compact,reference,resume]);
 const verified=intraday&&reference?validateTxIntradayCache(intraday,reference,taipeiDate()):null;
 const showIntraday=!!verified&&mode==="intraday";
 const scale=chartScale(points.map(p=>p.close),6,1);
 const pct=last&&prev&&last.contract===prev.contract?(last.close/prev.close-1)*100:null;
 const fmt=(v:number)=>v.toLocaleString("zh-TW",{maximumFractionDigits:2});
 if(compact)return <MarketMiniChart title="台指期 TX（近月）" value={last?fmt(last.close):"—"} date={last?.date??"尚未取得"} change={pct} values={(data?.points??[]).slice(-20).map(p=>p.close)} note={error?error:last?last.contract+" · 日盤收盤 · 點":"期交所一般交易時段"}/>;
 return <section className="space-y-2 min-w-0 border-t border-current/10 pt-3" data-testid="tx-futures-chart"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold">台指期 TX（近月）</h3><strong className="text-xl tabular-nums" data-testid="tx-official-close">{last?fmt(last.close):"—"} 點</strong><span className="ml-2 text-xs pp-readable-muted">日盤收盤</span></div>{pct!==null&&<strong className={"text-xs "+(pct>=0?"wb-price-up":"wb-price-down")}>{pct>=0?"+":""}{pct.toFixed(2)}%</strong>}</div><p className="text-xs opacity-75">{last?last.date+" · "+last.contract+" 月契約":error||"讀取官方期貨資料"} · 非即時行情</p>
 {night?<section className="rounded-lg border border-current/10 p-3 text-xs space-y-2" data-testid="tx-night-report"><div className="flex items-center justify-between flex-wrap gap-2"><h4 className="font-semibold">台指期夜盤（已完成）</h4><strong className="text-base tabular-nums">{fmt(night.close)} 點</strong></div><p>{night.startDate} 15:00 ～ {night.endDate} 05:00（台北時間）</p><p>交易歸屬日 {night.tradingDate} · {night.contract} 月契約 · 非即時行情{night.startDate<(data?.asOf??"")?" · 較日盤舊":""}</p><div className="grid grid-cols-2 gap-2"><span>開 {fmt(night.open)}</span><span>高 {fmt(night.high)}</span><span>低 {fmt(night.low)}</span><span>量 {fmt(night.volume)} 口</span></div>{nightPoints&&<div className="h-52 min-w-0" data-testid="tx-night-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={txNightPlot(nightPoints)} margin={{top:8,right:8,bottom:4,left:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis dataKey="second" type="number" domain={[0,50400]} ticks={[0,10800,21600,32400,43200,50400]} tickFormatter={txNightClock} tick={{fontSize:10}}/><YAxis width={68} domain={nightScale.domain} ticks={nightScale.ticks} tickFormatter={v=>formatAxis(Number(v),nightScale.step)} tick={{fontSize:10}}/><Tooltip labelFormatter={v=>txNightClock(Number(v))} formatter={v=>[fmt(Number(v))+" 點","觀測價"]}/><Area dataKey="value" stroke="#456b58" fill="#456b58" fillOpacity={.12} connectNulls={false} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div>}<p className="pp-readable-muted">官方最後成交價，非結算價。{nightPoints?"每分鐘抽樣觀測，非分鐘收盤，缺漏不補猜。":"僅有夜盤整體行情，未取得分時資料，不繪製虛構走勢。"}<a href="https://data.gov.tw/dataset/11319" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">期交所每日行情資料集</a> · <a href="https://data.gov.tw/license" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">政府資料開放授權第1版</a>{nightPoints&&<> · <a href="https://data.gov.tw/dataset/20668" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">逐筆成交資料集</a></>}</p></section>:<p className="text-xs pp-readable-muted">夜盤官方完成行情尚未取得或未通過核對。</p>}
 {error&&data&&<p className="text-xs text-amber-700">更新失敗，保留 {data.asOf} 資料。</p>}
 {verified&&<div className="flex gap-2" role="group" aria-label="台指期圖表期間"><button type="button" className="min-h-11 min-w-11 rounded border px-3 text-xs" aria-pressed={showIntraday} onClick={()=>setMode("intraday")}>分時</button><button type="button" className="min-h-11 min-w-11 rounded border px-3 text-xs" aria-pressed={!showIntraday} onClick={()=>setMode("daily")}>日線</button></div>}
 {showIntraday&&verified&&<><IntradayMarketChart series={verified.series} asOfDate={taipeiDate()} maxGapSeconds={120} embedded/><p className="text-xs pp-readable-muted" data-testid="tx-observation-source">台北時間 · 每分鐘抽樣觀測，非分鐘收盤。來源：臺灣期貨交易所、金融監督管理委員會證券期貨局；PortfolioPilot 篩選及抽樣處理。<a href="https://data.gov.tw/dataset/20668" target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center underline">開放資料集</a> · <a href="https://data.gov.tw/license" target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center justify-center underline">政府資料開放授權第1版</a>。</p></>}
 {!showIntraday&&<p className="text-xs pp-readable-muted">{verified?"顯示歷史日收盤":"分時資料尚未取得或未通過核對，以下為日收盤歷史。"}</p>}
 {!showIntraday&&points.length>1&&<><div className="flex flex-wrap gap-1">{[20,60,120,260].map(n=><button key={n} className="min-h-11 min-w-11 rounded border px-2 text-xs" aria-pressed={range===n} onClick={()=>setRange(n)}>{n===260?"全部":n+"日"}</button>)}</div><p className="text-xs opacity-70">顯示 {points.length} 日：{points[0]?.date} ～ {points.at(-1)?.date}（總計 {data?.points.length??0} 日）{range!==260&&points.length<range?" · 歷史不足":""}</p><div className="h-64 min-w-0 md:h-80" data-testid="tx-futures-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} opacity={.2}/><XAxis dataKey="date" tickFormatter={v=>points.length>120?String(v).slice(0,7):String(v).slice(5)} minTickGap={18} tick={{fontSize:10}}/><YAxis width={68} domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)} tick={{fontSize:11}}/><Tooltip formatter={v=>[fmt(Number(v))+" 點","收盤價"]} labelFormatter={v=>{const p=points.find(x=>x.date===v);return String(v)+" "+(p?.contract??"");}}/><Area dataKey="close" name="收盤" stroke="#456b58" fill="#456b58" fillOpacity={.12} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div><label className="block text-xs">查看日期 {selected?.date} · {selected?.contract} · <strong>{selected?fmt(selected.close):"—"} 點</strong><input aria-label="查看台指期日期" type="range" className="w-full min-h-11" min={0} max={points.length-1} value={selected?points.indexOf(selected):0} onChange={e=>setDate(points[Number(e.target.value)]?.date??null)}/></label></>}
 <p className="text-xs opacity-65">{showIntraday?"近月契約日盤資料。":"近月原始價格，換月存在契約價差，不是連續還原報酬；缺資料不補猜。"}<a className="inline-flex min-h-11 min-w-11 items-center justify-center underline" href="https://www.taifex.com.tw/cht/3/futDailyMarketReport" target="_blank" rel="noreferrer">期交所</a></p></section>;
}
