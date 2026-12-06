import {describe,it,expect} from "vitest";
import {normalizeTaifexTradeRows} from "./intraday-taifex-adapter";
const row=(time:string,price:string,extra:Record<string,unknown>={})=>({"交易日期":"20261204","商品代號":"TX","到期月份(週別)":"202612","成交時間":time,"成交價格":price,...extra});
const normalize=(rows:Record<string,unknown>[])=>normalizeTaifexTradeRows(rows,"2026-12-04","202612","2026-12-06");
describe("TAIFEX documented field adapter, synthetic fixtures",()=>{
 it("selects only explicit date, product, month and regular session",()=>{expect(normalize([row("084505","42001"),row("084500","42000"),row("150000","43000"),row("084501","1",{"商品代號":"MTX"}),row("084502","2",{"到期月份(週別)":"202701"}),row("084503","3",{"交易日期":"20261203"})])?.points).toEqual([{time:"08:45:00",value:42000},{time:"08:45:05",value:42001}]);});
 it("omits conflicting same-second trades instead of assuming sequence",()=>{expect(normalize([row("084500","42000"),row("084500","42001"),row("084500","42000"),row("084505","42002"),row("084505","42002")])?.points).toEqual([{time:"08:45:05",value:42002}]);});
 it("rejects invalid matched times and prices",()=>{for(const r of [row("084560","42000"),row("084500","--"),row("084500","0"),row("084500","Infinity")])expect(normalize([r])).toBeNull();});
 it("does not use other contracts or sessions as fallback",()=>{expect(normalize([row("150000","42000"),row("084500","42000",{"到期月份(週別)":"202612W1"})])).toBeNull();});
 it("rejects future date, invalid contract or absent observations",()=>{expect(normalizeTaifexTradeRows([row("084500","42000")],"2026-12-04","202612","2026-12-03")).toBeNull();expect(normalizeTaifexTradeRows([row("084500","42000")],"2026-12-04","202613","2026-12-06")).toBeNull();expect(normalize([])).toBeNull();});
});
