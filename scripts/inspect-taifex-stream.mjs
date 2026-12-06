import {pathToFileURL} from "node:url";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {csvFields} from "./probe-intraday-source.mjs";
const URL="https://www.taifex.com.tw/data_gov/taifex_open_data.asp?data_name=TimeAndSalesData";
const REQUIRED=["交易日期","商品代號","到期月份(週別)","成交時間","成交價格"];
const MAX_BYTES=256*1024*1024, MAX_ROWS=5_000_000, MAX_LINE=16384, MAX_GROUPS=96;
const dateOf=raw=>{const d=/^\d{8}$/.test(raw)?raw.slice(0,4)+"-"+raw.slice(4,6)+"-"+raw.slice(6):raw;if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return null;const n=new Date(d+"T00:00:00Z");return Number.isFinite(+n)&&n.toISOString().slice(0,10)===d?d:null;};
const timeOf=raw=>{const t=/^\d{6}$/.test(raw)?raw.slice(0,2)+":"+raw.slice(2,4)+":"+raw.slice(4):raw;return /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t)?t:null;};
const secs=t=>{const [h,m,s]=t.split(":").map(Number);return h*3600+m*60+s;};
const fmt=t=>[Math.floor(t/3600),Math.floor(t%3600/60),t%60].map(n=>String(n).padStart(2,"0")).join(":");
/** Full-response evidence only. No raw prices, files or inferred near-month contract are published. */
export async function inspectTaifexStream(chunks,{asOfDate,maxBytes=MAX_BYTES,maxRows=MAX_ROWS,reference=null,onCandidate=null}={}){
 if(!dateOf(asOfDate??""))throw Error("Invalid as-of date");
 const decoder=new TextDecoder("utf-8",{fatal:true});
 let bytes=0,rows=0,txRows=0,malformed=0,invalidTx=0,regularTx=0,headers=null,ix=null,carry="";
 const groups=new Map();
 function line(raw){
  if(raw.length>MAX_LINE)throw Error("CSV line exceeds bound");
  if(!raw.trim())return;
  const fields=csvFields(raw);
  if(!headers){
   if(!fields||new Set(fields).size!==fields.length||!REQUIRED.every(k=>fields.includes(k)))throw Error("Unrecognized or duplicated CSV headers");
   headers=fields;ix=Object.fromEntries(REQUIRED.map(k=>[k,headers.indexOf(k)]));return;
  }
  if(++rows>maxRows)throw Error("CSV row limit");
  if(!fields||fields.length!==headers.length){malformed++;return;}
  if(fields[ix["商品代號"]]!=="TX")return;
  txRows++;
  const date=dateOf(fields[ix["交易日期"]]),time=timeOf(fields[ix["成交時間"]]),contract=fields[ix["到期月份(週別)"]],rawPrice=fields[ix["成交價格"]];
  if(!date||date>asOfDate||!time){invalidTx++;return;}
  if(!/^\d{4}(0[1-9]|1[0-2])$/.test(contract))return; // weekly/spread contracts excluded
  if(time<"08:45:00"||time>"13:45:00")return;
  if(!/^\d+(?:\.\d+)?$/.test(rawPrice)||!Number.isFinite(Number(rawPrice))||Number(rawPrice)<=0){invalidTx++;return;}
  regularTx++;
  const key=date+":"+contract;
  if(!groups.has(key)){if(groups.size>=MAX_GROUPS)throw Error("Too many date/contract groups");groups.set(key,{date,contract,prices:new Map(),trades:0});}
  const g=groups.get(key),t=secs(time),v=Number(rawPrice);
  g.trades++;
  if(!g.prices.has(t))g.prices.set(t,v);else if(g.prices.get(t)!==v)g.prices.set(t,null);
 }
 function consume(text,final=false){
  carry+=text;const lines=carry.split("\n");carry=lines.pop()??"";
  for(const l of lines)line(l.replace(/\r$/,""));
  if(carry.length>MAX_LINE)throw Error("CSV line exceeds bound");
  if(final&&carry){line(carry.replace(/\r$/,""));carry="";}
 }
 for await(const chunk of chunks){bytes+=chunk.byteLength;if(bytes>maxBytes)throw Error("CSV byte limit");consume(decoder.decode(chunk,{stream:true}));}
 consume(decoder.decode(),true);
 if(!headers||!rows)throw Error("CSV has no data");
 let candidate=null;
 const summary=[...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.contract.localeCompare(b.contract)).map(g=>{
  const observed=[...g.prices.entries()].filter(([,v])=>v!==null).sort(([a],[b])=>a-b);
  const minute=new Map();let gap=0;
  for(let i=0;i<observed.length;i++){const [t,v]=observed[i];minute.set(Math.floor(t/60),{time:fmt(t),value:v});if(i)gap=Math.max(gap,t-observed[i-1][0]);}
  if(reference&&g.date===reference.date&&g.contract===reference.contract){
   const points=[...minute.values()];
   if(points.length>=271&&points[0]?.time<="08:50:59"&&points.at(-1)?.time>="13:40:00")candidate={version:1,source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",officialClose:reference.close,series:{instrument:"TX",date:g.date,contract:g.contract,session:"regular",points}};
  }
  return {date:g.date,contract:g.contract,trades:g.trades,distinctSeconds:g.prices.size,ambiguousSeconds:g.prices.size-observed.length,observedSeconds:observed.length,first:observed.length?fmt(observed[0][0]):null,last:observed.length?fmt(observed.at(-1)[0]):null,maxGapSeconds:gap,observedMinutes:minute.size,minuteJsonBytes:Buffer.byteLength(JSON.stringify([...minute.values()]))};
 });
 const verified=summary.length>0&&malformed===0&&invalidTx===0;
 const latestDate=summary.at(-1)?.date;
 if(!verified||!reference||!Number.isFinite(reference.close)||reference.close<=0||reference.date!==latestDate)candidate=null;
 if(candidate&&typeof onCandidate==="function")onCandidate(candidate);
 return {complete:true,bytes,headers,rows,malformed,txRows,invalidTx,regularTx,groups:summary,status:verified?"observations-inspected":"coverage-unverified",candidate:candidate?{date:candidate.series.date,contract:candidate.series.contract,points:candidate.series.points.length,bytes:Buffer.byteLength(JSON.stringify(candidate)),lastObservationEqualsOfficialClose:candidate.series.points.at(-1).value===candidate.officialClose}:null};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const asOfDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 try{
  const r=await fetch(URL,{redirect:"error",signal:AbortSignal.timeout(120000),headers:{Accept:"text/csv,application/octet-stream,*/*;q=0.1"}});
  if(!r.ok||!r.body)throw Error("HTTP "+r.status);
  const length=Number(r.headers.get("content-length"));if(length>MAX_BYTES)throw Error("Declared response exceeds byte bound");
  const daily=JSON.parse(readFileSync("public/data/tw-tx-futures.json","utf8"));
  const reference=daily.version===1&&daily.asOf===daily.points?.at(-1)?.date?daily.points.at(-1):null;
  const evidence=await inspectTaifexStream(r.body,{asOfDate,reference,onCandidate:cache=>{
   // Temporary runner file only: never commit or publish to the static site.
   mkdirSync("intraday-validation",{recursive:true});
   writeFileSync("intraday-validation/tx-candidate.json",JSON.stringify(cache)+"\n",{flag:"wx"});
  }});
  console.log("TAIFEX complete response evidence (no prices published): "+JSON.stringify(evidence));
 }catch(e){console.log("TAIFEX complete response unavailable: "+String(e?.message??e));}
}
