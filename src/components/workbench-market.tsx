"use client";
import {useState} from "react";
import {TaiexChart} from "./taiex-chart";
import {TxFuturesChart} from "./tx-futures-chart";
import {MarketStatusCenter} from "./market-status-center";
import {Card,CardContent} from "./ui";
export function WorkbenchMarket(){
 const [expanded,setExpanded]=useState(false);
 return <Card data-testid="home-market-summary"><CardContent className="space-y-2 p-3 sm:p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">市場收盤</h2><button type="button" aria-expanded={expanded} aria-controls="home-market-charts" className="min-h-11 text-xs font-medium underline underline-offset-2" onClick={()=>setExpanded(v=>!v)}>{expanded?"收合完整走勢":"展開完整走勢"}</button></div><div id="home-market-charts" className={expanded?"space-y-3":"grid grid-cols-2 gap-3"}><TaiexChart compact={!expanded}/><TxFuturesChart compact={!expanded}/></div><p className="text-xs opacity-75">最近20筆官方收盤摘要 · 非即時；期貨換月有價差。</p><details className="border-t border-current/10"><summary className="min-h-11 flex items-center cursor-pointer text-xs font-medium">資料狀態與來源</summary><MarketStatusCenter/></details></CardContent></Card>;
}
