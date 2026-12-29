"use client";
import {fetchPublicData} from "@/lib/public-data-fetch";
import {useEffect,useState} from "react";
import {readSecCandidateCache,summarizeSecCandidates,SEC_CACHE_MAX_AGE_MS} from "@/lib/sec-candidate-cache";
import {SEC_LISTING_SOURCE} from "@/lib/sec-listing-candidates";
import {createResearchLoader} from "@/lib/research-data";
import {isOfflineBundleResponse} from "@/lib/bundled-data-status";
import type {ResearchDisclosure} from "@/lib/global-etf-identity";
const load=createResearchLoader(async()=>{
 const response=await fetchPublicData((process.env.NEXT_PUBLIC_BASE_PATH??"")+"/data/us-etf-listing-candidates.json",{cache:"no-store"});
 if(!response.ok||isOfflineBundleResponse(response.headers))throw Error("No online SEC candidate cache");
 return readSecCandidateCache(await response.json());
});
const labels={listing_candidate:"代號及名稱相符",ambiguous:"代號衝突",missing:"未找到支援上市關聯",name_mismatch:"名稱不一致",not_applicable:"不適用"};
function Evidence({snapshot}:{snapshot:ResearchDisclosure}){
 const [cache,setCache]=useState<Awaited<ReturnType<typeof load>>|null>(null);
 const [error,setError]=useState(false);
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{let active=true;void load().then(v=>{if(active)setCache(v);},()=>{if(active)setError(true);});return()=>{active=false;};},[]);
 useEffect(()=>{const tick=()=>setClock(Date.now());const timer=window.setInterval(tick,60_000);document.addEventListener("visibilitychange",tick);return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};},[]);
 const expired=cache&&(cache.stale||clock-Date.parse(cache.fetchedAt)>SEC_CACHE_MAX_AGE_MS);
 const result=cache&&!expired?summarizeSecCandidates(snapshot.holdings,cache.listings):null;
 return <div className="space-y-2 pb-2 text-xs" data-testid="sec-listing-evidence">
  <p>SEC 上市關聯只核對目前的公司名稱及代號，不能證明基金揭露日的證券類別、ADR 或歷史身分，不納入資產曝險或重疊率。</p>
  {error?<p role="status">尚無可用的線上 SEC 官方快取。海外權重仍未驗證。</p>:!cache?<p role="status">讀取官方上市關聯…</p>:<><p>SEC 取得日期 {cache.fetchedAt.slice(0,10)} · 基金揭露日 {snapshot.asOf}</p>{expired?<p role="status">快取超過七天，暫停候選配對。</p>:result&&<><p className="font-semibold">上市關聯候選 {result.matchedCount}/{result.rows.length} 檔 · {result.matchedWeightPct.toFixed(2)}% 基金權重（非已解析曝險）</p>{result.rows.map(r=><div key={r.code} className="border-t border-current/10 py-1"><p className="break-words">{r.code} {r.name} · {r.weightPct.toFixed(2)}%</p><p>{labels[r.match.status]}{r.match.status==="listing_candidate"?" · "+r.match.listing.exchange+" · CIK "+r.match.listing.cik:""}</p></div>)}</>}</>}
  <a className="inline-flex min-h-11 items-center underline" href={SEC_LISTING_SOURCE} target="_blank" rel="noreferrer">SEC 官方來源</a>
 </div>;
}
export function SecListingEvidence({snapshot}:{snapshot:ResearchDisclosure}){
 const [open,setOpen]=useState(false);
 if(!snapshot.holdings.some(r=>/\s+US$/i.test(r.code.trim())))return null;
 return <details className="border-t border-current/10" onToggle={e=>setOpen(e.currentTarget.open)}><summary className="min-h-11 flex cursor-pointer items-center font-medium">美股上市關聯核對</summary>{open&&<Evidence snapshot={snapshot}/>}</details>;
}
