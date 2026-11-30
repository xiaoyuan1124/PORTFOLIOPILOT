import type {TwQuoteCache} from "./market-data";
import type {RevenueCache} from "./revenue-data";
import {cacheMarketFreshness} from "./market-data";
import {latestRevenuePeriod} from "./revenue-data";
export function marketBreadth(quotes:TwQuoteCache,revenue:RevenueCache){
 const latest=cacheMarketFreshness(quotes),period=latestRevenuePeriod(revenue);
 const universe=new Set(revenue.rows.filter(r=>r.period===period).map(r=>r.market+":"+r.code));
 const byKey=new Map<string,TwQuoteCache["quotes"][number]|null>();
 for(const q of quotes.quotes){const k=q.market+":"+q.code;if(!universe.has(k)||q.date!==latest[q.market])continue;byKey.set(k,byKey.has(k)?null:q);}
 const markets=(["TWSE","TPEx"] as const).map(market=>{
  const rows=[...byKey.values()].filter(q=>q?.market===market&&typeof q.changePct==="number"&&Number.isFinite(q.changePct)&&q.close>0);
  const changes=rows.map(q=>q!.changePct!);
  const expected=[...universe].filter(k=>k.startsWith(market+":")).length;
  return {market,date:latest[market],expected,sample:changes.length,up:changes.filter(v=>v>0).length,down:changes.filter(v=>v<0).length,flat:changes.filter(v=>v===0).length};
 });
 return {markets,aligned:!!latest.TWSE&&latest.TWSE===latest.TPEx,offline:!!quotes.offlineFallback};
}
