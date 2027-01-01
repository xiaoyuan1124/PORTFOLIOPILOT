import {csvFields} from "../probe-intraday-source.mjs";
const fields=["交易日期","商品代號","到期月份(週別)","成交時間","成交價格"];
const secs=t=>{const m=/^(\d{2}):?(\d{2}):?(\d{2})$/.exec(t);return m&&+m[1]<24&&+m[2]<60&&+m[3]<60?+m[1]*3600+ +m[2]*60+ +m[3]:null;};
/** Stream physical-date rows, with second-level ambiguity dropped. Verify the
 * completed session's raw extremes against independent official night OHLC. */
export async function sampleTxNight(chunks,report){
 const decoder=new TextDecoder("utf-8",{fatal:true});
 const start=report.startDate.replaceAll("-",""),end=report.endDate.replaceAll("-","");
 let carry="",bytes=0,rows=0,header=null,ix=null,low=Infinity,high=-Infinity;
 const second=new Map();
 function line(raw){
  if(raw.length>16384)throw Error("Night CSV line too long");
  if(!raw.trim())return;
  const columns=csvFields(raw);
  if(!header){if(!columns||!fields.every(k=>columns.includes(k))||new Set(columns).size!==columns.length)throw Error("Night CSV header");header=columns;ix=fields.map(k=>columns.indexOf(k));return;}
  if(++rows>5000000||!columns||columns.length!==header.length)throw Error("Night CSV row invalid");
  const [day,code,contract,time,price]=ix.map(i=>columns[i]);
  if(code!=="TX"||contract!==report.contract||![start,end].includes(day))return;
  const clock=secs(time);if(clock===null)throw Error("Night CSV time invalid");
  if(day===start&&clock<54000||day===end&&clock>18000)return;
  const t=day===start?clock-54000:clock+32400;
  if(!/^\d+(?:\.\d+)?$/.test(price)||!Number.isFinite(+price)||+price<=0)throw Error("Night CSV price invalid");
  const v=+price;low=Math.min(low,v);high=Math.max(high,v);
  if(!second.has(t))second.set(t,v);else if(second.get(t)!==v)second.set(t,null);
 }
 function consume(s,final=false){carry+=s;const lines=carry.split("\n");carry=lines.pop()??"";for(const raw of lines)line(raw.replace(/\r$/,""));if(carry.length>16384)throw Error("Night CSV line too long");if(final&&carry)line(carry.replace(/\r$/,""));}
 for await(const chunk of chunks){bytes+=chunk.byteLength;if(bytes>256*1024*1024)throw Error("Night CSV byte limit");consume(decoder.decode(chunk,{stream:true}));}
 consume(decoder.decode(),true);
 if(low!==report.low||high!==report.high)throw Error("Night raw extremes disagree with OHLC");
 const minute=new Map();
 for(const [t,v] of [...second].sort(([a],[b])=>a-b))if(v!==null)minute.set(Math.floor(t/60),{second:t,value:v});
 const points=[...minute.values()];
 if(points.length<757||points.length>841||points[0].second>359||points.at(-1).second<50040||points.at(-1).value!==report.close)throw Error("Night minute coverage insufficient");
 return {source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",points};
}
