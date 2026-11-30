"use client";
import {useEffect,useState} from "react";
import {z} from "zod";
import {validDate,taipeiDate} from "@/lib/stock-decision";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
const val=z.number().finite().nullable();
const flow=z.object({sample:z.number().int().nonnegative(),foreignPct:val,trustPct:val});
const schema=z.object({version:z.literal(1),asOf:z.string().refine(validDate),classificationPeriod:z.string(),benchmark5:z.number(),benchmark20:z.number(),archiveAsOf:z.string().nullable(),rows:z.array(z.object({industry:z.string(),universe:z.number().int().positive(),sample:z.number().int().nonnegative(),return5:val,return20:val,relative20:val,momentum:val,quadrant:z.enum(["leading","weakening","improving","lagging"]).nullable(),flow5:flow,flow20:flow}))});
type Data=z.infer<typeof schema>;
const labels={leading:"領先",weakening:"轉弱",improving:"改善",lagging:"落後"};
const fmt=(v:number|null)=>v===null?"—":(v>0?"+":"")+v.toFixed(2)+"%";
export function SectorRotationPanel({expectedDate,onSelect}:{expectedDate:string|null;onSelect:(industry:string)=>void}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[period,setPeriod]=useState<5|20>(5),[show,setShow]=useState(false);
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;const base=process.env.NEXT_PUBLIC_BASE_PATH??"";void fetch(base+"/data/tw-sector-rotation.json",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("每日產業輪動快取尚未建立");const d=schema.parse(await r.json());if(d.asOf>taipeiDate())throw Error("資料日期異常");if(active){setData(d);setError("");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"讀取失敗");});return()=>{active=false;};},[resume]);
 return <section className="rounded-xl border border-current/15 p-3 space-y-3" data-testid="sector-rotation"><h3 className="text-sm font-semibold">產業輪動 · 多日相對強弱</h3><p className="text-xs opacity-75">每日預先計算，無須手機全市場掃描。橫軸為20日相對大盤報酬，縱軸為最近5日與前5日超額報酬之差（百分點）。</p>
 {error&&<p className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
 {data&&<><p className="text-xs">行情 {data.asOf} · 分類 {data.classificationPeriod} · 法人 {data.archiveAsOf??"未取得"}{expectedDate&&expectedDate!==data.asOf?" · 與目前收盤日期不同":""}</p>
 <div className="grid grid-cols-2 gap-2">{(["improving","leading","lagging","weakening"] as const).map(q=><div key={q} className="rounded border border-current/15 p-2 min-w-0"><strong className="text-xs">{labels[q]}</strong><p className="text-xs opacity-65">{data.rows.filter(r=>r.quadrant===q).length} 個產業</p>{data.rows.filter(r=>r.quadrant===q).slice(0,3).map(r=><button key={r.industry} type="button" onClick={()=>onSelect(r.industry)} className="block w-full min-h-9 text-left text-xs break-words">{r.industry} · {fmt(r.relative20)}</button>)}</div>)}</div>
 <div className="flex gap-2 items-center"><strong className="text-xs">法人淨買超／成交量</strong>{([5,20] as const).map(n=><button key={n} type="button" className="min-h-9 rounded border px-2 text-xs" aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n}日</button>)}</div>
 <p className="text-xs opacity-65">個股累計淨買超股數／累計成交股數之產業中位數；不是實際資金金額。至少5家且覆蓋60%才顯示。除權息未還原，分類為目前公司名單。</p>
 {data.rows.slice(0,show?data.rows.length:6).map(r=>{const f=period===5?r.flow5:r.flow20;return <div key={r.industry} className="rounded border border-current/10 p-2 text-xs space-y-1"><button type="button" className="min-h-9 font-semibold text-left" onClick={()=>onSelect(r.industry)}>{r.industry} · {r.quadrant?labels[r.quadrant]:"資料不足"}</button><p>20日 {fmt(r.return20)}｜相對大盤 {fmt(r.relative20)}｜動能 {r.momentum===null?"—":r.momentum.toFixed(2)} pp</p><p>外資 {fmt(f.foreignPct)}｜投信 {fmt(f.trustPct)}｜法人樣本 {f.sample}/{r.universe}；價格 {r.sample}/{r.universe}</p></div>;})}
 {data.rows.length>6&&<button type="button" className="min-h-10 w-full rounded border text-xs" onClick={()=>setShow(v=>!v)}>{show?"收合":"查看全部產業"}</button>}</>}
 </section>;
}
