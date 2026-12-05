"use client";
import {useMemo} from "react";
import {GlobalEtfOverlapMatrix} from "./global-etf-overlap-matrix";
import {SecListingEvidence} from "./sec-listing-evidence";
import {reviewedUsMatches} from "@/lib/reviewed-us-fund-evidence";
import {analyzeGlobalDisclosure,taiwanIdentityIndex,type ResearchDisclosure,type TaiwanIdentity,type EtfResearchMarket} from "@/lib/global-etf-identity";
const labels:Record<EtfResearchMarket,string>={TW:"台灣（官方代號配對）",US:"美國（來源標記）",JP:"日本（來源標記）",KR:"韓國（來源標記）",HK:"香港（來源標記）",unknown:"未識別市場"};
const pct=(n:number)=>n.toFixed(2)+"%";
export function GlobalEtfResearchSummary({snapshot,history,quotes}:{snapshot:ResearchDisclosure&{url:string};history:readonly ResearchDisclosure[];quotes:readonly TaiwanIdentity[]}){
 const index=useMemo(()=>taiwanIdentityIndex(quotes),[quotes]);
 const analysis=useMemo(()=>analyzeGlobalDisclosure(snapshot,index),[snapshot,index]);
 const reviewed=reviewedUsMatches(snapshot);
 if(!analysis)return null;
 return <details className="min-w-0 rounded-lg border border-current/15 px-3" data-testid="global-etf-research-summary">
  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">全球成分市場與同日重疊</summary>
  <div className="space-y-3 pb-3">
   <div className="grid grid-cols-2 gap-2">
    <div><p className="pp-readable-muted">股票揭露權重</p><strong className="block text-lg tabular-nums">{pct(analysis.disclosedWeightPct)}</strong></div>
    <div><p className="pp-readable-muted">已配對台股權重</p><strong className="block text-lg tabular-nums">{pct(analysis.verifiedWeightPct)}</strong></div>
   </div>
   <p className="pp-readable-muted">資料日 {snapshot.asOf}。原始權重不放大至 100%；海外市場依發行人標記分類，尚未完成獨立證券驗證。</p>
   {analysis.marketWeights.map(x=><div key={x.market} className="space-y-1"><div className="flex justify-between gap-2"><span className="min-w-0 break-words">{labels[x.market]} · {x.count} 檔</span><strong className="shrink-0 tabular-nums">{pct(x.weightPct)}</strong></div><div className="h-2 overflow-hidden rounded bg-current/10"><div className="h-full rounded bg-current/50" style={{width:pct(x.weightPct)}}/></div></div>)}
   <p>未納入股票揭露權重：{pct(analysis.unreportedWeightPct)}（不推定為現金）。</p>
   {reviewed.length>0&&<details className="border-t border-current/10"><summary className="flex min-h-11 cursor-pointer items-center font-medium">當期普通股申報佐證 · {reviewed.length} 檔 · {pct(reviewed.reduce((n,r)=>n+r.weightPct,0))}</summary><p className="pp-readable-muted">僅審查此基金及此揭露日的原始列，並非持續有效的證券主檔。一般比較矩陣仍只配對台股。</p>{reviewed.map(row=><div key={row.ticker} className="border-t border-current/10 py-1"><p>{row.ticker} · {row.exchange} · {pct(row.weightPct)} · 申報日 {row.filedOn}</p><a className="inline-flex min-h-11 items-center underline" href={row.filingUrl} target="_blank" rel="noreferrer">SEC 普通股申報</a></div>)}</details>}
   <SecListingEvidence snapshot={snapshot}/>
   <GlobalEtfOverlapMatrix snapshot={snapshot} history={history} index={index}/>
   <p className="pp-readable-muted">研究預覽，不修改個人資產、交易紀錄或 ETF 穿透資料；不將 PCF 或指數權重當成基金持倉。</p>
  </div>
 </details>;
}
