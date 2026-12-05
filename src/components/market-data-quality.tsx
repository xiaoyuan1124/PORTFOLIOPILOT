"use client";

import {useRef,useState} from "react";
import {RefreshCw} from "lucide-react";
import type {TwQuoteCache} from "@/lib/market-data";
import type {TwPriceHistoryIndex} from "@/lib/price-history-data";
import {researchQuotes,researchHistoryIndex} from "@/lib/research-data";
import {summarizeMarketDataQuality} from "@/lib/market-data-quality";
import {GhostButton} from "./ui";

const formatCount=(n:number|null)=>n===null?"未確認":n.toLocaleString("zh-TW");
const formatRate=(n:number|null)=>n===null?"未確認":(n*100).toFixed(2)+"%";
type Result={quotes:TwQuoteCache|null;history:TwPriceHistoryIndex|null;checkedAt:string};
export function MarketDataQuality(){
  const [result,setResult]=useState<Result|null>(null);
  const [loading,setLoading]=useState(false);
  const busy=useRef(false);
  async function reload(force=false){
    if(busy.current)return;
    busy.current=true;setLoading(true);
    try{
      const [quotes,history]=await Promise.allSettled([researchQuotes(force),researchHistoryIndex(force)]);
      setResult({quotes:quotes.status==="fulfilled"?quotes.value:null,history:history.status==="fulfilled"?history.value:null,checkedAt:new Date().toISOString()});
    }finally{busy.current=false;setLoading(false);}
  }
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const quality=result?summarizeMarketDataQuality(result.quotes,result.history,today):null;
  return <details className="mt-3 rounded-xl border border-black/8 px-3 dark:border-white/10" data-testid="market-data-quality" onToggle={e=>{if(e.currentTarget.open&&!result)void reload();}}>
    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">市場行情品質與來源</summary>
    <div className="space-y-3 pb-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">{loading?"讀取公開資料中…":result?"已檢查公開快取":"展開後讀取公開快取"}</p>
        <GhostButton className="min-h-11" disabled={loading} onClick={()=>void reload(true)}><RefreshCw size={14}/>重新檢查</GhostButton>
      </div>
      {quality&&<>
        {quality.issues.length>0&&<div role="status" className="rounded-lg border border-amber-500/40 p-2"><p className="font-semibold">需要注意</p>{quality.issues.map(issue=><p key={issue}>{issue}</p>)}</div>}
        <div className="grid grid-cols-2 gap-2">
          {quality.venues.map(v=><div key={v.market} className="min-w-0 rounded-lg border border-current/10 p-2"><p className="font-semibold">{v.market==="TWSE"?"上市":"上櫃"}</p><p className="mt-1 text-sm font-semibold">{v.date??"未確認"}</p><p>當日收盤標的 {formatCount(v.date?v.quoteCount:null)}</p><p>完整日 K {formatRate(v.rate)}</p></div>)}
        </div>
        <div className="rounded-lg border border-current/10 p-3">
          <p className="font-semibold">全市場歷史日 K</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatRate(quality.rate)}</p>
          <p>{quality.start??"未確認"} 至 {quality.end??"未確認"}</p>
          <p>完整日 K {formatCount(quality.candles)} ／ 收盤價 {formatCount(quality.points)}</p>
          <p>僅收盤或缺少完整日 K：{formatCount(quality.missing)}</p>
          <p className="mt-1 pp-readable-muted">完整率以已有收盤價為分母，不等於每個標的歷史都完整；均線及其他指標須於個股頁檢查有效樣本。</p>
          <p className="mt-1">未解決歷史請求：{formatCount(quality.failed?.length??null)}</p>
          {!!quality.failed?.length&&<details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">查看失敗原因</summary><ul className="space-y-1">{quality.failed.map((f,i)=><li key={f.market+f.date+i} className="break-words">{f.market} {f.date}：{f.message}</li>)}</ul></details>}
        </div>
        <div className="rounded-lg border border-current/10 p-2"><p className="font-semibold">還原權息：未開放</p><p>完整官方權息事件覆蓋尚未確認，目前仍使用原始股價。</p></div>
        <details><summary className="flex min-h-11 cursor-pointer items-center font-semibold">更新時間與官方來源</summary><div className="space-y-1 break-words">
          <p>收盤快取：{quality.quoteGeneratedAt??"未確認"}</p><p>歷史快取：{quality.historyGeneratedAt??"未確認"}</p><p>本次檢查：{result?.checkedAt}</p>
          <p><a className="underline" href="https://www.twse.com.tw/" target="_blank" rel="noreferrer">證交所 TWSE</a> · <a className="underline" href="https://www.tpex.org.tw/" target="_blank" rel="noreferrer">櫃買中心 TPEx</a></p>
          <p>重新檢查僅重新讀取公開快取，不會觸發交易所抓取或修改個人資產。</p>
        </div></details>
      </>}
    </div>
  </details>;
}
