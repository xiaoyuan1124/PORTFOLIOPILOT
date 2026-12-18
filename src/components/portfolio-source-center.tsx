"use client";
import type {AppState} from "@/lib/types";
import {useSharedExposure,SharedExposureNote} from "./shared-exposure";
import {calculatePortfolioRisk} from "@/lib/portfolio-risk";
import {chooseCurrentEtfCompositions} from "@/lib/etf-composition-catalog";
const sources=[["證交所","https://www.twse.com.tw/","上市行情及公開市場資訊"],["櫃買中心","https://www.tpex.org.tw/","上櫃行情及公開市場資訊"],["公開資訊觀測站","https://mops.twse.com.tw/","營收、財報與重大訊息"],["台灣期貨交易所","https://www.taifex.com.tw/","期貨公開行情"]] as const;
function safeUrl(value:string){try{const url=new URL(value);return url.protocol==="https:"||url.protocol==="http:"?url.href:null;}catch{return null;}}
export function PortfolioSourceCenter({state}:{state:AppState}){
 const shared=useSharedExposure();
 const effective=shared?.compositions??state.etfCompositions;
 const risk=calculatePortfolioRisk(state.holdings,effective,state.usdTwd);
 const securities=state.holdings.filter(h=>h.type!=="cash"&&h.quantity>0);
 const key=(market:string,symbol:string)=>market+":"+symbol.trim().toUpperCase();
 const etfs=new Map(securities.filter(h=>h.type==="etf").map(h=>[key(h.market,h.symbol),h]));
 const held=chooseCurrentEtfCompositions(effective).filter(c=>etfs.has(key(c.etfMarket,c.etfSymbol)));
 const covered=new Set(held.map(c=>key(c.etfMarket,c.etfSymbol)));
 const missing=[...etfs.entries()].filter(([id])=>!covered.has(id)).map(([,h])=>h);
 const latest=[...new Set(held.map(c=>c.asOf))].sort();
 return <details className="mt-3 rounded-xl border border-current/10 px-3" data-testid="portfolio-source-center"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">資料來源與持倉覆蓋率</summary><div className="space-y-2 pb-3 text-xs"><SharedExposureNote/><div className="grid grid-cols-2 gap-2"><div className="rounded-lg border border-current/10 p-2">已知公司曝險覆蓋<strong className="block text-lg tabular-nums">{risk.investedValueTwd>0?risk.riskCoveragePct.toFixed(1)+"%":"—"}</strong></div><div className="rounded-lg border border-current/10 p-2">未解析 ETF 占總資產<strong className="block text-lg tabular-nums">{risk.investedValueTwd>0?risk.unresolvedEtfPct.toFixed(1)+"%":"—"}</strong></div></div><p>持倉有效價格日期：{securities.filter(h=>h.price>0&&h.priceAsOf).length}/{securities.length} 筆有紀錄。日期存在不代表已是最新交易日。</p><p>{etfs.size?`持有 ETF 可用成份：${covered.size}/${etfs.size} 檔有可用快照；資料日 ${latest.length?latest.join("、"):"尚無"}。`:"尚無 ETF 持倉，成份覆蓋率不適用。"}</p>{missing.length>0&&<details><summary className="min-h-11 flex items-center cursor-pointer text-amber-700 dark:text-amber-300">查看 {missing.length} 檔缺少成份的 ETF</summary><div className="space-y-1">{missing.map(h=><p key={key(h.market,h.symbol)}>{h.market} · {h.symbol} {h.name}</p>)}</div></details>}<div className="divide-y divide-current/10">{sources.map(([name,url,detail])=><a key={url} href={url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-between gap-2"><span className="font-medium underline">{name}</span><span className="text-right pp-readable-muted">{detail}</span></a>)}{held.map((c,i)=>{const url=safeUrl(c.sourceUrl);return <div key={c.etfMarket+":"+c.etfSymbol+":"+c.asOf+":"+i} className="py-2"><p>{c.etfSymbol} · {c.asOf} · {c.sourceName}</p>{url&&<a className="inline-flex min-h-11 items-center underline break-all" href={url} target="_blank" rel="noreferrer">查看成份來源</a>}</div>})}</div><p className="pp-readable-muted">列出本機保存及本次工作階段補充的持有 ETF 來源；未覆蓋成份不會以零權重或猜測填補。其他研究資料仍於各分析頁保留個別日期。</p></div></details>;
}
