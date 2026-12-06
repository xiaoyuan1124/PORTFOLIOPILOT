import {validateIntradaySeries,type IntradaySeries} from "./intraday-market";

/** Adapter for the documented TAIFEX daily time-and-sales CSV fields.
 * Input is already decoded into rows. Actual wire payload/encoding must be
 * verified separately. A contract is explicit, never inferred from volume.
 * Trades at the same second have no unique sequence; accept only a unique
 * price or omit that second. No night trades or calendar-day guessing.
 */
type Row=Record<string,unknown>;
export function normalizeTaifexTradeRows(rows:readonly Row[],date:string,contract:string,asOfDate:string):IntradaySeries|null{
 if(!Array.isArray(rows)||rows.length>2_000_000)return null;
 const seconds=new Map<string,number|null>();
 for(const row of rows){
  if(!row||typeof row!=="object")return null;
  const rawDate=String(row["交易日期"]??"").trim();
  const parsedDate=/^\d{8}$/.test(rawDate)?rawDate.slice(0,4)+"-"+rawDate.slice(4,6)+"-"+rawDate.slice(6):rawDate;
  if(parsedDate!==date||String(row["商品代號"]??"").trim()!=="TX"||String(row["到期月份(週別)"]??"").trim()!==contract)continue;
  const rawTime=String(row["成交時間"]??"").trim();
  const time=/^\d{6}$/.test(rawTime)?rawTime.slice(0,2)+":"+rawTime.slice(2,4)+":"+rawTime.slice(4):rawTime;
  if(!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time))return null;
  if(time<"08:45:00"||time>"13:45:00")continue;
  const rawPrice=String(row["成交價格"]??"").trim();
  if(!/^\d+(?:\.\d+)?$/.test(rawPrice))return null;
  const price=Number(rawPrice);
  if(!Number.isFinite(price)||price<=0)return null;
  if(!seconds.has(time))seconds.set(time,price);
  else if(seconds.get(time)!==price)seconds.set(time,null);
 }
 const points=[...seconds.entries()].sort(([a],[b])=>a.localeCompare(b)).flatMap(([time,value])=>value===null?[]:[{time,value}]);
 return validateIntradaySeries({instrument:"TX",date,contract,session:"regular",points},asOfDate);
}
