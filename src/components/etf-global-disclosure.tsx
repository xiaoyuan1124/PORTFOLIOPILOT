"use client";
import {fetchPublicData} from "@/lib/public-data-fetch";
import {useState} from "react";
import {GlobalEtfResearchSummary} from "./global-etf-research-summary";
import type {TaiwanIdentity} from "@/lib/global-etf-identity";
import {z} from "zod";
import {isOfflineBundleResponse} from "@/lib/bundled-data-status";
import {taipeiDate,validDate} from "@/lib/stock-decision";
import {createResearchLoader} from "@/lib/research-data";
const row=z.object({code:z.string(),name:z.string(),shares:z.number().finite().nonnegative(),weightPct:z.number().finite().min(0).max(100)});
const snap=z.object({symbol:z.string(),name:z.string(),issuer:z.string(),url:z.string().url(),kind:z.enum(["assets","pcf"]),asOf:z.string().refine(validDate),stockWeightPct:z.number().finite().min(0).max(105),shareBasis:z.literal("basket").optional(),weightBasis:z.literal("issuer_table").optional(),holdings:z.array(row).min(1)});
const schema=z.object({version:z.literal(1),sources:z.array(z.object({symbol:z.string(),status:z.enum(["ok","stale","error"]),asOf:z.string().refine(validDate).optional(),error:z.string().optional()})),history:z.array(snap)});
export type EtfDisclosureCache=z.infer<typeof schema>&{offlineFallback?:boolean};
export const loadEtfDisclosures=createResearchLoader(async()=>{const r=await fetchPublicData((process.env.NEXT_PUBLIC_BASE_PATH??"")+"/data/tw-etf-disclosures.json",{cache:"no-store"});if(!r.ok)throw Error("官方跨市場持股快取尚未建立");const parsed=schema.parse(await r.json());return isOfflineBundleResponse(r.headers)?{...parsed,offlineFallback:true}:parsed;});
const fmt=(n:number)=>n.toLocaleString("zh-TW",{maximumFractionDigits:4});
export function EtfGlobalDisclosure({symbol,data,error,quotes=[]}:{symbol:string;data:EtfDisclosureCache|null;error:string;quotes?:readonly TaiwanIdentity[]}){
 const [date,setDate]=useState(""),[all,setAll]=useState(false);
 const history=(data?.history??[]).filter(d=>d.symbol===symbol&&d.asOf<=taipeiDate()).sort((a,b)=>b.asOf.localeCompare(a.asOf)),s=history.find(d=>d.asOf===date)??history[0],previous=s?history.find(d=>d.asOf<s.asOf&&d.kind===s.kind):undefined;
 const status=data?.sources.find(d=>d.symbol===symbol),old=new Map(previous?.holdings.map(r=>[r.code,r]));
 const gone=previous?.holdings.filter(r=>!s?.holdings.some(x=>x.code===r.code))??[];
 return <section className="space-y-2 rounded-xl border border-current/15 p-3 text-xs" data-testid="etf-global-disclosure"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">官方股票揭露 · {symbol}</h3></div>
 {error&&<p>{error}</p>}{status?.status!=="ok"&&status&&<p className="text-amber-700 dark:text-amber-300">來源異常，保留最近成功快照：{status.error??status.status}</p>}
 {!s&&!error&&<p>尚無驗證成功的官方快照。</p>}
 {s&&<><p>{s.issuer} · {s.kind==="pcf"?"PCF 申贖揭露（非完整基金持股）":"基金股票資產"} · {s.asOf} · {s.holdings.length} 檔 · 揭露權重合計 {fmt(s.stockWeightPct)}%</p><label>揭露日期<select className="field mt-1 w-full" value={s.asOf} onChange={e=>setDate(e.target.value)}>{history.map(d=><option key={d.asOf}>{d.asOf}</option>)}</select></label>
 {s.weightBasis==="issuer_table"&&<p>權重來自同日發行人指數成分權重表，並非實際基金持股權重；股數為每申贖籃子股數。</p>}<p>比較基準：{previous?.asOf??"尚無前次資料"}。原始代號保留交易市場資訊；缺少市場標記時不推測。股數與權重變化可能受申贖、公司行動、價格及匯率影響，並非經理人實際交易。</p>
 {s.kind==="assets"&&history.filter(x=>x.asOf===s.asOf).length===1&&<GlobalEtfResearchSummary key={s.symbol+":"+s.asOf} snapshot={s} history={data?.history??[]} quotes={quotes}/>}
 {s.holdings.slice(0,all?s.holdings.length:10).map(r=>{const p=old.get(r.code),same=p?.name===r.name;return <div key={r.code} className="border-t border-current/10 py-2"><strong>{r.code} {r.name}</strong><p>{s.kind==="pcf"?"申贖清單股數":"股數"} {fmt(r.shares)} · {s.weightBasis==="issuer_table"?"指數權重":"權重"} {fmt(r.weightPct)}%</p>{previous&&<p>{same&&p?"股數變化 "+fmt(r.shares-p.shares)+" · 權重變化 "+fmt(r.weightPct-p.weightPct)+" pp":p?"名稱異動，暫不比較":"前次未揭露"}</p>}</div>;})}
 {gone.length>0&&<details><summary>本次未揭露 {gone.length} 檔</summary>{gone.map(r=><p key={r.code}>{r.code} {r.name}</p>)}</details>}
 {s.holdings.length>10&&<button type="button" className="min-h-11 w-full rounded border" onClick={()=>setAll(v=>!v)}>{all?"收合":"展開全部股票"}</button>}
 <a href={s.url} target="_blank" rel="noreferrer" className="underline">官方來源</a></>}
 </section>;
}
