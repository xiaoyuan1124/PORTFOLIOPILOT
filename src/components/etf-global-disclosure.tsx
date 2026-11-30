"use client";
import {useEffect,useState} from "react";
import {z} from "zod";
import {taipeiDate,validDate} from "@/lib/stock-decision";
import {createResearchLoader} from "@/lib/research-data";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
const row=z.object({code:z.string(),name:z.string(),shares:z.number().finite().nonnegative(),weightPct:z.number().finite().min(0).max(100)});
const snap=z.object({symbol:z.string(),name:z.string(),issuer:z.string(),url:z.string().url(),kind:z.enum(["assets","pcf"]),asOf:z.string().refine(validDate),stockWeightPct:z.number().finite(),shareBasis:z.literal("basket").optional(),weightBasis:z.literal("issuer_table").optional(),fundMeta:z.object({nav:z.number().positive(),aum:z.number().positive(),units:z.number().positive(),currency:z.literal("TWD"),asOf:z.string().refine(validDate)}).optional(),holdings:z.array(row)});
const schema=z.object({version:z.literal(1),sources:z.array(z.object({symbol:z.string(),status:z.enum(["ok","stale","error"]),error:z.string().optional()})),history:z.array(snap)});
type Cache=z.infer<typeof schema>;
const load=createResearchLoader(async()=>{const r=await fetch((process.env.NEXT_PUBLIC_BASE_PATH??"")+"/data/tw-etf-disclosures.json",{cache:"no-store"});if(!r.ok)throw Error("官方跨市場持股快取尚未建立");return schema.parse(await r.json());});
export const globalDisclosureSymbols=new Set(["00411A","00412A","00418A","00929","00991A","00984A","00993A","00402A","006208","0052","00692","00878"]);
const fmt=(n:number)=>n.toLocaleString("zh-TW",{maximumFractionDigits:4});
export function EtfGlobalDisclosure({symbol}:{symbol:string}){
 const [data,setData]=useState<Cache|null>(null),[error,setError]=useState(""),[date,setDate]=useState(""),[all,setAll]=useState(false);
 const resume=useResumeRefreshKey(120_000);
 const [reload,setReload]=useState(0);
 useEffect(()=>{let active=true;void load(reload>0).then(d=>{if(active){setData(d);setError("");}}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[resume,reload]);
 const history=(data?.history??[]).filter(d=>d.symbol===symbol&&d.asOf<=taipeiDate()).sort((a,b)=>b.asOf.localeCompare(a.asOf)),s=history.find(d=>d.asOf===date)??history[0],previous=s?history.find(d=>d.asOf<s.asOf&&d.kind===s.kind&&d.shareBasis===s.shareBasis&&d.weightBasis===s.weightBasis):undefined;
 const status=data?.sources.find(d=>d.symbol===symbol),old=new Map(previous?.holdings.map(r=>[r.code,r]));
 const gone=previous?.holdings.filter(r=>!s?.holdings.some(x=>x.code===r.code))??[];
 return <section className="space-y-2 rounded-xl border border-current/15 p-3 text-xs" data-testid="etf-global-disclosure"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">官方股票揭露 · {symbol}</h3><button type="button" className="min-h-10 rounded border px-2" onClick={()=>setReload(n=>n+1)}>重新讀取</button></div>
 {error&&<p>{error}</p>}{status?.status!=="ok"&&status&&<p className="text-amber-700 dark:text-amber-300">來源異常，保留最近成功快照：{status.error??status.status}</p>}
 {!s&&!error&&<p>尚無驗證成功的官方快照。</p>}
 {s&&<><p>{s.issuer} · {s.kind==="pcf"?"PCF 申贖揭露":"基金股票資產"} · {s.asOf} · {s.holdings.length} 檔 · 股票權重 {fmt(s.stockWeightPct)}%</p><label>揭露日期<select className="field mt-1 w-full" value={s.asOf} onChange={e=>setDate(e.target.value)}>{history.map(d=><option key={d.asOf}>{d.asOf}</option>)}</select></label>
 {s.fundMeta?.asOf===s.asOf&&<div className="grid grid-cols-2 gap-2"><div className="mini-metric"><span>每單位淨值（TWD）</span><strong>{fmt(s.fundMeta.nav)}</strong></div><div className="mini-metric"><span>基金淨資產（TWD）</span><strong>{fmt(s.fundMeta.aum)}</strong></div><div className="mini-metric"><span>流通受益權單位</span><strong>{fmt(s.fundMeta.units)}</strong></div><div className="mini-metric"><span>淨值日期</span><strong>{s.fundMeta.asOf}</strong></div></div>}
 {s.shareBasis==="basket"&&<p>股數為每申購買回基數的證券數量；權重來自同日投信權重表，不推算全基金實際股數或直接視為實際基金權重。</p>}
 <div className="grid grid-cols-2 gap-2"><div className="mini-metric"><span>最大單一股票權重</span><strong>{fmt(Math.max(...s.holdings.map(r=>r.weightPct)))}%</strong></div><div className="mini-metric"><span>前十大股票權重</span><strong>{fmt([...s.holdings].sort((a,b)=>b.weightPct-a.weightPct).slice(0,10).reduce((sum,r)=>sum+r.weightPct,0))}%</strong></div></div><p>比較基準：{previous?.asOf??"尚無前次資料"}。原始代號保留交易市場資訊；缺少市場標記時不推測。股數與權重變化可能受申贖、公司行動、價格及匯率影響，並非經理人實際交易。</p>
 {s.holdings.slice(0,all?s.holdings.length:10).map(r=>{const p=old.get(r.code),same=p?.name===r.name;return <div key={r.code} className="border-t border-current/10 py-2"><strong>{r.code} {r.name}</strong><p>{s.shareBasis==="basket"?"每基數股數":"股數"} {fmt(r.shares)} · 權重 {fmt(r.weightPct)}%</p><div role="img" aria-label={"權重 "+fmt(r.weightPct)+"%"} className="mt-1 h-1.5 rounded bg-black/5 dark:bg-white/10"><div className="h-full rounded bg-[#537c9e]" style={{width:Math.max(0,Math.min(100,r.weightPct))+"%"}}/></div>{previous&&<p>{same&&p?(s.shareBasis==="basket"?"每基數股數變化 ":"股數變化 ")+fmt(r.shares-p.shares)+" · 權重變化 "+fmt(r.weightPct-p.weightPct)+" pp":p?"名稱異動，暫不比較":"前次未揭露"}</p>}</div>;})}
 {gone.length>0&&<details><summary>本次未揭露 {gone.length} 檔</summary>{gone.map(r=><p key={r.code}>{r.code} {r.name}</p>)}</details>}
 {s.holdings.length>10&&<button type="button" className="min-h-10 w-full rounded border" onClick={()=>setAll(v=>!v)}>{all?"收合":"展開全部股票"}</button>}
 <a href={s.url} target="_blank" rel="noreferrer" className="underline">官方來源</a></>}
 </section>;
}
