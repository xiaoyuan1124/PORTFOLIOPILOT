"use client";
import {TaiexChart} from "./taiex-chart";
import {TxFuturesChart} from "./tx-futures-chart";
import {MarketStatusCenter} from "./market-status-center";
import {Card,CardContent} from "./ui";
export function WorkbenchMarket(){
 return <Card data-testid="home-market-summary"><CardContent className="space-y-3 p-3 sm:p-4"><h2 className="text-base font-semibold">市場走勢</h2><p className="text-xs pp-readable-muted">加權指數目前為官方日收盤；台指期若有已核對的分時資料則優先呈現。均非即時行情。</p><div id="home-market-charts" className="space-y-4"><TaiexChart/><TxFuturesChart/></div><MarketStatusCenter/></CardContent></Card>;
}
