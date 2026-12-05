"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {parseNportResearch,overseasEtfSources,NPORT_FILE_LIMIT,type NportResearch} from "@/lib/overseas-etf-nport";
import {taipeiDate} from "@/lib/stock-decision";
import {loadNportArchive} from "@/lib/overseas-etf-archive";
import {issuerObservationFor} from "@/lib/issuer-etf-observations";

export function OverseasEtfResearch({fundKey}:{fundKey:string}){
 const source=overseasEtfSources.find(s=>s.key===fundKey);
 const [data,setData]=useState<NportResearch|null>(null),[error,setError]=useState(""),[query,setQuery]=useState(""),[limit,setLimit]=useState(30),[busy,setBusy]=useState(false);
 const sequence=useRef(0);
 const [archive,setArchive]=useState<Awaited<ReturnType<typeof loadNportArchive>>|null>(null),[archiveStatus,setArchiveStatus]=useState(""),[mode,setMode]=useState<"archive"|"local">("archive");
 useEffect(()=>{if(!source?.filing)return;const controller=new AbortController();void loadNportArchive(fundKey,controller.signal).then(a=>{if(!controller.signal.aborted){setArchive(a);setArchiveStatus("");}},()=>{if(!controller.signal.aborted)setArchiveStatus("尚未取得可用的歷史申報快取，仍可在下方本機讀取原始 XML。");});return()=>controller.abort();},[fundKey,source]);
 const display=mode==="archive"?archive?.research??null:data;
 const rows=useMemo(()=>{const needle=query.trim().toUpperCase();return (display?.rows??[]).filter(r=>!needle||[r.name,r.title,r.isin,r.cusip,r.ticker,r.country].some(v=>v.toUpperCase().includes(needle)));},[display,query]);
 if(!source)return null;
 const filing=source.filing;
 const observation=issuerObservationFor(fundKey,taipeiDate());
 async function read(file:File){
  const id=++sequence.current;setMode("local");setData(null);setError("");setBusy(true);setQuery("");setLimit(30);
  try{
   if(file.size>NPORT_FILE_LIMIT)throw Error("檔案超過 15 MB");
   const result=parseNportResearch(await file.text(),fundKey,taipeiDate());
   if(id===sequence.current)setData(result);
  }catch(e){if(id===sequence.current)setError(e instanceof Error?e.message:"無法解析申報檔");}
  finally{if(id===sequence.current)setBusy(false);}
 }
 return <section className="min-w-0 space-y-3 rounded-xl border border-current/15 p-3 text-xs" data-testid="overseas-etf-research">
  <h3 className="text-sm font-semibold">海外基金持股來源 · {source.symbol}</h3>
  <a className="inline-flex min-h-11 items-center underline" href={source.url} target="_blank" rel="noreferrer">發行人官方基金資料</a>
  {observation&&<div className="space-y-2 border-t border-current/10 pt-2" data-testid="issuer-observation">
   <h4 className="font-semibold">{observation.kind==="partial_assets"?"官方部分持股":"投信定審參考權重"} · {observation.asOf}</h4>
   <p className="pp-readable-muted">{observation.kind==="partial_assets"?"發行人頁面前十筆，並非完整清單。":"定審公告的參考權重，非已驗證基金實際持股。"} 手動核對日 {observation.reviewedOn}；不是即時更新，不納入個人曝險或重疊計算。</p>
   <div className="grid grid-cols-2 gap-2"><div className="mini-metric"><span>列示權重</span><strong>{observation.observedWeightPct.toFixed(2)}%</strong></div><div className="mini-metric"><span>列示部位</span><strong>{observation.rows.length}{observation.reportedTotal?"/"+observation.reportedTotal:""} 筆</strong></div></div>
   <details><summary className="flex min-h-11 cursor-pointer items-center font-medium">查看列示標的及權重</summary>{observation.rows.map(row=><div key={row.symbol??row.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-current/10 py-2"><span className="break-words">{row.symbol?row.symbol+" · ":""}{row.name}</span><strong className="tabular-nums">{row.weightPct.toFixed(2)}%</strong></div>)}</details>
   <a className="inline-flex min-h-11 items-center underline" href={observation.sourceUrl} target="_blank" rel="noreferrer">{observation.sourceName}</a>
  </div>}
  {filing?<><p>SEC Form N-PORT 是基金定期資產申報，不是每日持股或 PCF。以下備用連結為已核對基金 series 的歷史申報（{filing.asOf}），不宣稱最新。</p>
  <a href={filing.indexUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">SEC 備用申報索引 · {filing.asOf}</a>
  {archive?<div className="space-y-2"><p className="font-medium" data-testid="nport-archive-ready">已取得歷史申報快取 · {archive.research.asOf} · {archive.research.rows.length} 筆股票部位</p><p className="pp-readable-muted">取得日 {archive.fetchedAt.slice(0,10)} · 依 SEC 基金 series 申報，包含共同基金各股別共用資產，非 ETF 專屬淨資產。不是每日持股，也不保證為最新已發布申報。</p><a href={archive.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">本次快取的 SEC 原始申報</a><button type="button" className="min-h-11 rounded-lg border border-current/15 px-3" onClick={()=>{setMode("archive");setQuery("");setLimit(30);setError("");}}>查看歷史申報快取</button></div>:<p role="status">{archiveStatus||"讀取歷史申報快取…"}</p>}
  <details><summary className="flex min-h-11 cursor-pointer items-center font-medium">讀取官方原始 XML，瀏覽完整申報股票</summary>
   <p className="mb-2 pp-readable-muted">在 SEC 申報索引下載 primary_doc.xml 原始檔，再選擇檔案。只在本機解析；不驗證檔案下載來源、不儲存、不上傳、不寫入資產，也不把申報國別當作上市交易所。</p>
   <label className="block">選擇 NPORT-P XML<input aria-label="選擇 NPORT-P XML" type="file" accept=".xml,text/xml,application/xml" className="field mt-1 w-full min-w-0" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void read(file);}}/></label>
   {busy&&<p role="status">本機解析中…</p>}{error&&<p role="alert">{error}</p>}
  </details>
   {display&&<div className="space-y-2 pt-2" data-testid="nport-research-result">
    <div className="grid grid-cols-2 gap-2"><div className="mini-metric"><span>申報日期</span><strong>{display.asOf}</strong></div><div className="mini-metric"><span>公司股票部位</span><strong>{display.rows.length} 筆</strong></div><div className="mini-metric"><span>申報股票權重</span><strong>{display.stockWeightPct.toFixed(2)}%</strong></div><div className="mini-metric"><span>排除其他部位</span><strong>{display.excluded} / {display.totalPositions} 筆</strong></div></div>
    <p className="pp-readable-muted">{mode==="archive"?"歷史官方快取":"使用者本機檔案，下載來源未驗證"}。僅列申報中多頭、公司普通股類別 EC、以股數計量之部位；不重編權重、不合併重複部位、不保證權重總和為 100%。為歷史研究，不納入現時財務曝險。</p>
    <input className="field w-full min-w-0" aria-label="搜尋申報股票" placeholder="搜尋名稱、ISIN、CUSIP、代號或國別" value={query} onChange={e=>{setQuery(e.target.value);setLimit(30);}}/>
    <p>顯示 {Math.min(limit,rows.length)} / {rows.length} 筆 · 權重由高至低</p>
    {rows.slice(0,limit).map((row,i)=><div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-current/10 py-2"><div className="min-w-0"><strong className="block break-words">{row.ticker?row.ticker+" · ":""}{row.name}</strong><p className="break-words">{row.title} · {row.country||"國別未揭露"}</p><p className="break-words pp-readable-muted">{row.isin||row.cusip||"未提供識別碼"}</p></div><strong className="tabular-nums">{row.weightPct.toFixed(4)}%</strong></div>)}
    {!rows.length&&<p role="status">無符合的申報部位。</p>}{rows.length>limit&&<button type="button" className="min-h-11 w-full rounded-lg border border-current/15" onClick={()=>setLimit(v=>v+100)}>顯示更多</button>}
   </div>}
  </>:<><p className="pp-readable-muted">已核對發行人入口，完整基金資產來源尚未驗證成功；不以指數成分、新聞權重或其他基金申報代替。</p>{source.pcfUrl&&<a href={source.pcfUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">官方申購買回清單（PCF，非完整持股）</a>}</>}
 </section>;
}
