"use client";
import {useState} from "react";
import {TaiexChart} from "./taiex-chart";
import {TxFuturesChart} from "./tx-futures-chart";
import {Card,CardContent} from "./ui";
export function WorkbenchMarket(){
 const [expanded,setExpanded]=useState(false);
 return <Card data-testid="home-market-summary" className="min-w-0"><CardContent className="space-y-2 p-3 sm:p-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h2 className="text-base font-semibold">市場走勢</h2>
   <button type="button" data-testid="home-market-toggle" aria-expanded={expanded} aria-controls="home-market-charts" className="min-h-11 rounded-lg border border-current/20 px-3 text-xs font-medium" onClick={()=>setExpanded(v=>!v)}>{expanded?"收合完整圖表":"展開完整圖表"}</button>
  </div>
  <div id="home-market-charts" className={expanded?"space-y-4":"grid grid-cols-2 gap-3 min-w-0"} data-market-expanded={expanded?"true":"false"}>
   <TaiexChart compact={!expanded}/><TxFuturesChart compact={!expanded}/>
  </div>
 </CardContent></Card>;
}
