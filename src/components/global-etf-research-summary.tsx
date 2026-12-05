"use client";
import {useMemo,useState} from "react";
import {analyzeGlobalDisclosure,compareVerifiedDisclosure,taiwanIdentityIndex,type ResearchDisclosure,type TaiwanIdentity,type EtfResearchMarket} from "@/lib/global-etf-identity";
const labels:Record<EtfResearchMarket,string>={TW:"台灣（官方代號配對）",US:"美國（來源標記）",JP:"日本（來源標記）",KR:"韓國（來源標記）",HK:"香港（來源標記）",unknown:"未識別市場"};
const pct=(n:number)=>n.toFixed(2)+"%";
export function GlobalEtfResearchSummary({snapshot,history,quotes}:{snapshot:ResearchDisclosure;history:readonly ResearchDisclosure[];quotes:readonly TaiwanIdentity[]}){
 const [target,setTarget]=useState("");
 const index=useMemo(()=>taiwanIdentityIndex(quotes),[quotes]);
 const analysis=useMemo(()=>analyzeGlobalDisclosure(snapshot,index),[snapshot,index]);
 const candidates=useMemo(()=>{
  const same=history.filter(x=>x.asOf===snapshot.asOf&&x.symbol!==snapshot.symbol&&x.kind==="assets"&&!x.weightBasis);
  const counts=new Map<string,number>();for(const x of same)counts.set(x.symbol,(counts.get(x.symbol)??0)+1);
  return same.filter(x=>counts.get(x.symbol)===1&&analyzeGlobalDisclosure(x,index)!==null).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 },[history,snapshot,index]);
 const other=candidates.find(x=>x.symbol===target);
 const result=useMemo(()=>other?compareVerifiedDisclosure(snapshot,other,index):null,[snapshot,other,index]);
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
   <div className="space-y-2 border-t border-current/10 pt-2">
    <label className="block font-medium">同日基金持股比較<select className="field mt-1 w-full min-w-0" value={other?.symbol??""} onChange={e=>setTarget(e.target.value)} aria-label="同日基金持股比較"><option value="">選擇另一檔 ETF</option>{candidates.map(x=><option key={x.symbol} value={x.symbol}>{x.symbol} {x.name}</option>)}</select></label>
    {!candidates.length&&<p className="pp-readable-muted">目前沒有同日可用的基金股票資產快照。</p>}
    {other&&!result&&<p role="status">目前缺少足夠可驗證的台股身分，暫不計算重疊。</p>}
    {result&&<div className="space-y-2" data-testid="global-etf-verified-overlap"><p className="font-semibold">已知共同台股 {result.shared.length} 檔 · 權重重疊 {pct(result.overlapWeightPct)}</p><p className="pp-readable-muted">已配對權重：本基金 {pct(result.leftVerifiedWeightPct)} ／ 比較基金 {pct(result.rightVerifiedWeightPct)}。以共同股票較小權重加總，僅為已驗證台股部分，不代表完整全球重疊率。</p>
     {result.shared.slice(0,10).map(x=><div key={x.symbol} className="flex items-center justify-between gap-2 border-t border-current/10 py-1"><span className="min-w-0 break-words">{x.symbol} {x.name}</span><span className="shrink-0 tabular-nums">{pct(x.leftWeightPct)} ／ {pct(x.rightWeightPct)}</span></div>)}
     {result.shared.length>10&&<details><summary className="min-h-11 cursor-pointer">其餘 {result.shared.length-10} 檔共同成分</summary>{result.shared.slice(10).map(x=><p key={x.symbol} className="break-words py-1">{x.symbol} {x.name} · {pct(x.leftWeightPct)} ／ {pct(x.rightWeightPct)}</p>)}</details>}
    </div>}
   </div>
   <p className="pp-readable-muted">研究預覽，不修改個人資產、交易紀錄或 ETF 穿透資料；不將 PCF 或指數權重當成基金持倉。</p>
  </div>
 </details>;
}
