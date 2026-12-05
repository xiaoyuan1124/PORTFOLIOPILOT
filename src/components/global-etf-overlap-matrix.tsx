"use client";
import {useMemo,useState} from "react";
import {buildEtfOverlapMatrix,sameDateMatrixCandidates,MAX_MATRIX_FUNDS} from "@/lib/global-etf-overlap-matrix";
import type {ResearchDisclosure,TaiwanIdentity} from "@/lib/global-etf-identity";
const pct=(n:number)=>n.toFixed(2)+"%";
export function GlobalEtfOverlapMatrix({snapshot,history,index}:{snapshot:ResearchDisclosure;history:readonly ResearchDisclosure[];index:ReadonlyMap<string,readonly TaiwanIdentity[]>}){
 const [selected,setSelected]=useState<string[]>([]);
 const [pair,setPair]=useState("");
 const candidates=useMemo(()=>sameDateMatrixCandidates(history,snapshot.asOf,index),[history,snapshot.asOf,index]);
 const anchor=candidates.find(x=>x.symbol===snapshot.symbol.trim().toUpperCase());
 const options=candidates.filter(x=>x.symbol!==anchor?.symbol);
 const active=selected.filter(s=>options.some(x=>x.symbol===s)).slice(0,MAX_MATRIX_FUNDS-1);
 const funds=anchor?[anchor,...active.flatMap(s=>options.filter(x=>x.symbol===s))].map(x=>x.snapshot):[];
 const matrix=buildEtfOverlapMatrix(funds,index);
 const pairKey=(a:string,b:string)=>[a,b].sort().join("|");
 const current=matrix?.pairs.find(p=>pairKey(p.left,p.right)===pair)??matrix?.pairs[0];
 function toggle(s:string){
  setSelected(old=>old.includes(s)?old.filter(x=>x!==s):old.filter(x=>options.some(v=>v.symbol===x)).length<MAX_MATRIX_FUNDS-1?[...old.filter(x=>options.some(v=>v.symbol===x)),s]:old);
  setPair("");
 }
 return <div className="min-w-0 space-y-3 border-t border-current/10 pt-2" data-testid="global-etf-overlap-matrix">
  <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">同日 ETF 重疊矩陣</h4><span className="pp-readable-muted">{snapshot.asOf} · {anchor?active.length+1:0}/{MAX_MATRIX_FUNDS} 檔</span></div>
  <p className="pp-readable-muted">選擇最多五檔其他基金。只比較同日、可唯一配對的基金台股資產，不使用 PCF 或指數權重。較高已知重疊不等於報酬相關性；0% 也不代表全球持股完全不重疊。</p>
  {!anchor?<p role="status">本基金沒有足夠可驗證的同日台股成分，暫不比較。</p>:!options.length?<p role="status">目前沒有其他可用的同日基金股票資產。</p>:<>
   <div className="flex flex-wrap items-center gap-2"><span className="font-medium">固定比較 {anchor.symbol}</span><button type="button" className="min-h-11 rounded-lg border border-current/15 px-3" onClick={()=>{setSelected(options.slice(0,MAX_MATRIX_FUNDS-1).map(x=>x.symbol));setPair("");}}>選取前 {Math.min(options.length,MAX_MATRIX_FUNDS-1)} 檔</button>{active.length>0&&<button type="button" className="min-h-11 px-2 underline" onClick={()=>{setSelected([]);setPair("");}}>清除其他基金</button>}</div>
   <fieldset className="grid min-w-0 gap-1 sm:grid-cols-2"><legend className="sr-only">選擇同日比較基金</legend>{options.map(x=><label key={x.symbol} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-current/10 px-2 py-1"><input type="checkbox" checked={active.includes(x.symbol)} disabled={!active.includes(x.symbol)&&active.length>=MAX_MATRIX_FUNDS-1} onChange={()=>toggle(x.symbol)}/><span className="min-w-0 break-words">{x.symbol} {x.snapshot.name}<span className="block pp-readable-muted">配對權重 {pct(x.verifiedWeightPct)}</span></span></label>)}</fieldset>
   {!matrix?<p role="status">請至少選擇一檔其他基金。</p>:<>
    <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="ETF 重疊矩陣，可橫向捲動">
     <table className="w-full min-w-max border-separate border-spacing-1 text-center tabular-nums"><caption className="sr-only">同日已知台股權重重疊率</caption><thead><tr><th scope="col">ETF</th>{matrix.funds.map(f=><th scope="col" key={f.symbol} className="px-1">{f.symbol}<span className="block font-normal pp-readable-muted">{pct(f.verifiedWeightPct)}</span></th>)}</tr></thead>
      <tbody>{matrix.funds.map((f,i)=><tr key={f.symbol}><th scope="row" className="px-1">{f.symbol}</th>{matrix.funds.map((g,j)=>{const cell=matrix.cells[i]?.[j];return <td key={g.symbol} className="p-0">{cell?<button type="button" aria-label={f.symbol+" 與 "+g.symbol+" 已知重疊 "+pct(cell.overlapWeightPct)} aria-pressed={current?pairKey(current.left,current.right)===pairKey(f.symbol,g.symbol):false} className="min-h-11 min-w-[70px] rounded-md border border-current/15 px-1 font-medium" style={{backgroundColor:"rgba(69,107,88,"+(0.04+0.38*Math.min(cell.overlapWeightPct,100)/100)+")"}} onClick={()=>setPair(pairKey(f.symbol,g.symbol))}>{pct(cell.overlapWeightPct)}</button>:<span className="pp-readable-muted">—</span>}</td>})}</tr>)}</tbody>
     </table>
    </div>
    <p className="pp-readable-muted">欄標題下方為各基金已配對權重。橫向滑動查看完整矩陣，點選交叉格查看共同成分。</p>
    {matrix.pairs[0]&&<p className="font-medium">已知重疊最高：{matrix.pairs[0].left} × {matrix.pairs[0].right} · {pct(matrix.pairs[0].overlapWeightPct)}</p>}
    {current&&<section className="min-w-0 space-y-2 rounded-lg border border-current/15 p-2" data-testid="global-etf-matrix-pair"><h5 className="font-semibold">{current.left} × {current.right} · 共同台股 {current.shared.length} 檔 · {pct(current.overlapWeightPct)}</h5><p className="pp-readable-muted">{current.left} 配對 {pct(current.leftVerifiedWeightPct)} ／ {current.right} 配對 {pct(current.rightVerifiedWeightPct)}</p>
     {current.shared.slice(0,10).map(row=><div key={row.symbol} className="flex flex-wrap items-center justify-between gap-1 border-t border-current/10 py-1"><span className="min-w-0 break-words">{row.symbol} {row.name}</span><span className="tabular-nums">{pct(row.leftWeightPct)} ／ {pct(row.rightWeightPct)}</span></div>)}
     {current.shared.length>10&&<details><summary className="min-h-11 cursor-pointer">其餘 {current.shared.length-10} 檔共同成分</summary>{current.shared.slice(10).map(row=><p key={row.symbol} className="break-words py-1">{row.symbol} {row.name} · {pct(row.leftWeightPct)} ／ {pct(row.rightWeightPct)}</p>)}</details>}
    </section>}
   </>}
  </>}
 </div>;
}
