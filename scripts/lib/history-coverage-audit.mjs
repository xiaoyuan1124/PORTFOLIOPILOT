import {validQuoteDate} from "./quote-data.mjs";
export function auditCurrentUniverse(buckets,quotes,asOf){
 const map=new Map();for(const b of buckets)for(const [symbol,s] of Object.entries(b.securities??{}))map.set(b.market+":"+symbol,s);
 const output={TWSE:{quoted:0,history:0,latestClose:0,latestCandle:0,ma240Ready:0,closeOnly:0,quotesAheadOfHistory:0,missing:[]},TPEx:{quoted:0,history:0,latestClose:0,latestCandle:0,ma240Ready:0,closeOnly:0,quotesAheadOfHistory:0,missing:[]}};
 const seen=new Set();
 for(const q of quotes){
  const s=output[q.market],key=q.market+":"+String(q.code).trim().toUpperCase();
  if(!s||seen.has(key)||!validQuoteDate(q.date)||!Number.isFinite(q.close)||q.close<=0)continue;
  seen.add(key);s.quoted++;
  if(q.date>asOf)s.quotesAheadOfHistory++;
  const h=map.get(key);if(!h?.points?.some(p=>p[0]<=asOf)){s.missing.push(key);continue;}
  s.history++;
  const dates=new Map(h.points.filter(p=>p[0]<=asOf)),candles=new Set((h.candles??[]).filter(c=>dates.get(c[0])===c[4]).map(c=>c[0]));
  if(dates.size>=240)s.ma240Ready++;
  if(dates.get(q.date)===q.close)s.latestClose++;
  if(dates.get(q.date)===q.close&&candles.has(q.date))s.latestCandle++;
  s.closeOnly+=dates.size-candles.size;
 }
 return output;
}
