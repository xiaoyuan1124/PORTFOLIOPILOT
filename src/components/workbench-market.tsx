"use client";
import {TaiexChart} from "./taiex-chart";
import {TxFuturesChart} from "./tx-futures-chart";
import {MarketStatusCenter} from "./market-status-center";
import {Card,CardContent} from "./ui";
export function WorkbenchMarket(){
 return <Card data-testid="home-market-summary"><CardContent className="space-y-3 p-3 sm:p-4"><h2 className="text-base font-semibold">市場走勢</h2><div id="home-market-charts" className="space-y-4"><TaiexChart/><TxFuturesChart/></div><MarketStatusCenter/></CardContent></Card>;
}
