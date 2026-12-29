"use client";
import {fetchPublicData} from "@/lib/public-data-fetch";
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
const pp=(v:number|null)=>v===null?"—":(v>0?"+":"")+v.toFixed(2)+" pp";
function RotationPlot({rows}:{rows:Data["rows"]}){
 const valid=rows.filter(r=>r.relative20!==null&&r.momentum!==null);
 if(!valid.length)return null;
 const nice=(v:number)=>{const raw=Math.max(v,.1),mag=10**Math.floor(Math.log10(raw));return ([1,2,2.5,5,10].find(n=>n*mag>=raw)??10)*mag;};
 const xmax=nice(Math.max(...valid.map(r=>Math.abs(r.relative20!)))),ymax=nice(Math.max(...valid.map(r=>Math.abs(r.momentum!))));
 const left=47,right=345,top=14,bottom=202,midX=(left+right)/2,midY=(top+bottom)/2;
 const x=(v:number)=>midX+v/xmax*(right-left)/2,y=(v:number)=>midY-v/ymax*(bottom-top)/2;
 const tick=(v:number)=>Number(v.toPrecision(3)).toString();
 const colors={leading:"#b85d54",weakening:"#b28a48",improving:"#5f86bd",lagging:"#2e9371"};
 return <figure className="m-0 min-w-0"><svg role="img" aria-label="產業相對強弱四象限散點圖，橫軸20日超額報酬，縱軸5日超額報酬變化，單位百分點" viewBox="0 0 360 247" className="block w-full">
 <rect x={left} y={top} width={midX-left} height={midY-top} fill={colors.improving} opacity=".07"/><rect x={midX} y={top} width={right-midX} height={midY-top} fill={colors.leading} opacity=".07"/><rect x={left} y={midY} width={midX-left} height={bottom-midY} fill={colors.lagging} opacity=".07"/><rect x={midX} y={midY} width={right-midX} height={bottom-midY} fill={colors.weakening} opacity=".07"/>
 {[-1,-.5,0,.5,1].map(v=><g key={v}><line x1={x(v*xmax)} y1={top} x2={x(v*xmax)} y2={bottom} stroke="currentColor" opacity={v===0?.6:.14}/><text x={x(v*xmax)} y={bottom+15} textAnchor="middle" fontSize="10" fill="currentColor">{tick(v*xmax)}</text><line x1={left} y1={y(v*ymax)} x2={right} y2={y(v*ymax)} stroke="currentColor" opacity={v===0?.6:.14}/><text x={left-6} y={y(v*ymax)+3} textAnchor="end" fontSize="10" fill="currentColor">{tick(v*ymax)}</text></g>)}
 <text x={left+5} y={top+12} fontSize="10" fill="currentColor">改善</text><text x={right-5} y={top+12} textAnchor="end" fontSize="10" fill="currentColor">領先</text><text x={left+5} y={bottom-5} fontSize="10" fill="currentColor">落後</text><text x={right-5} y={bottom-5} textAnchor="end" fontSize="10" fill="currentColor">轉弱</text>
 {valid.map(r=><circle key={r.industry} cx={x(r.relative20!)} cy={y(r.momentum!)} r="4.8" fill={colors[r.quadrant??"lagging"]} stroke="currentColor" strokeWidth=".5" opacity=".85"><title>{r.industry} · 20日超額 {pp(r.relative20)} · 動能 {pp(r.momentum)}</title></circle>)}
 <text x={midX} y="239" fontSize="10" textAnchor="middle" fill="currentColor">20日相對大盤報酬（百分點）</text><text x="11" y={midY} fontSize="10" textAnchor="middle" transform={"rotate(-90 11 "+midY+")"} fill="currentColor">5日相對動能變化（百分點）</text>
 </svg><figcaption className="text-xs opacity-90">每個點為一個符合覆蓋率門檻的產業；個別數值見下方清單。</figcaption></figure>;
}

export function SectorRotationPanel({expectedDate,onSelect}:{expectedDate:string|null;onSelect:(industry:string)=>void}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[period,setPeriod]=useState<5|20>(5),[show,setShow]=useState(false);
 const resume=useResumeRefreshKey();
 useEffect(()=>{let active=true;const base=process.env.NEXT_PUBLIC_BASE_PATH??"";void fetchPublicData(base+"/data/tw-sector-rotation.json",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("每日產業輪動快取尚未建立");const d=schema.parse(await r.json());if(d.asOf>taipeiDate())throw Error("資料日期異常");if(active){setData(d);setError("");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"讀取失敗");});return()=>{active=false;};},[resume]);
 return <section className="rounded-xl border border-current/15 p-3 space-y-3" data-testid="sector-rotation"><h3 className="text-sm font-semibold">產業輪動 · 多日相對強弱</h3><p className="text-xs opacity-75">每日預先計算，無須手機全市場掃描。橫軸為20日相對大盤報酬，縱軸為最近5日與前5日超額報酬之差（百分點）。</p>
 {error&&<p className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
 {data&&<><p className="text-xs">行情 {data.asOf} · 分類 {data.classificationPeriod} · 法人 {data.archiveAsOf??"未取得"}{expectedDate&&expectedDate!==data.asOf?" · 與目前收盤日期不同":""}</p>
 <details className="border-t border-current/15"><summary className="flex min-h-11 items-center cursor-pointer text-sm font-medium">展開輪動圖與法人明細</summary><div className="space-y-3"><RotationPlot rows={data.rows}/>
 <div className="grid grid-cols-2 gap-2">{(["improving","leading","lagging","weakening"] as const).map(q=><div key={q} className="rounded border border-current/15 p-2 min-w-0"><strong className="text-xs">{labels[q]}</strong><p className="text-xs opacity-90">{data.rows.filter(r=>r.quadrant===q).length} 個產業</p>{data.rows.filter(r=>r.quadrant===q).slice(0,3).map(r=><button key={r.industry} type="button" onClick={()=>onSelect(r.industry)} className="block w-full min-h-11 text-left text-xs break-words">{r.industry} · {pp(r.relative20)}</button>)}</div>)}</div>
 <div className="flex gap-2 items-center"><strong className="text-xs">法人淨買超／成交量</strong>{([5,20] as const).map(n=><button key={n} type="button" className="min-h-11 rounded border px-2 text-xs" aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n}日</button>)}</div>
 <p className="text-xs opacity-90">個股累計淨買超股數／累計成交股數之產業中位數；不是實際資金金額。至少5家且覆蓋60%才顯示。除權息未還原，分類為目前公司名單。</p>
 {data.rows.slice(0,show?data.rows.length:6).map(r=>{const f=period===5?r.flow5:r.flow20;return <div key={r.industry} className="rounded border border-current/10 p-2 text-xs space-y-1"><button type="button" className="min-h-11 font-semibold text-left" onClick={()=>onSelect(r.industry)}>{r.industry} · {r.quadrant?labels[r.quadrant]:"資料不足"}</button><p>20日 {fmt(r.return20)}｜相對大盤 {pp(r.relative20)}｜動能 {r.momentum===null?"—":r.momentum.toFixed(2)} pp</p><p>外資 {fmt(f.foreignPct)}｜投信 {fmt(f.trustPct)}｜法人樣本 {f.sample}/{r.universe}；價格 {r.sample}/{r.universe}</p></div>;})}
 {data.rows.length>6&&<button type="button" className="min-h-11 w-full rounded border text-xs" onClick={()=>setShow(v=>!v)}>{show?"收合":"查看全部產業"}</button>}</div></details></>}
 </section>;
}
