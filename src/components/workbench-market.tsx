"use client";
import {TaiexChart} from "./taiex-chart";
import {TxFuturesChart} from "./tx-futures-chart";
import {Card,CardContent} from "./ui";
export function WorkbenchMarket({onExplore}:{onExplore:()=>void}){
 return <Card><CardContent className="space-y-3 p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">市場收盤</h2><button type="button" className="min-h-10 text-xs underline" onClick={onExplore}>市場詳情</button></div><TaiexChart/><TxFuturesChart/></CardContent></Card>;
}
