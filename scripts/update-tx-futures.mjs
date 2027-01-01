import {readFile,writeFile,rename} from "node:fs/promises";
import {API,CSV,DAILY,csvRows,parseTx,mergeTx,parseTxDailyHtml,NIGHT,parseTxNightHtml,OPEN_DAILY_CSV,parseTxOpenDailyCsv} from "./lib/tx-futures.mjs";
import {sampleTxNight} from "./lib/tx-night-observations.mjs";
const path="public/data/tw-tx-futures.json";
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
let old=[],attempts={},night;try{const x=JSON.parse(await readFile(path,"utf8"));if(x.version!==1||!Array.isArray(x.points))throw Error("Invalid cache");old=mergeTx([],x.points);attempts=x.backfillAttempts??{};night=x.night;}catch(e){if(e.code!=="ENOENT")throw e;}
const start=new Date(today+"T00:00:00Z");start.setUTCDate(start.getUTCDate()-28);
const slash=s=>s.replaceAll("-","/");
let incoming=[];
// Keep night retrieval independent of the regular daily source. Never overwrite with a stale report.
const nightRequest=(async()=>{try{const response=await fetch(NIGHT,{signal:AbortSignal.timeout(12_000),headers:{accept:"text/html"}});if(!response.ok)throw Error("night HTTP "+response.status);const latest=parseTxNightHtml(await response.text(),new Date());if(!night||latest.startDate>=night.startDate){
  if(night?.startDate===latest.startDate&&night?.contract===latest.contract&&night?.close===latest.close&&night?.high===latest.high&&night?.low===latest.low&&night?.observations)return {...latest,observations:night.observations};
  try{const r=await fetch("https://www.taifex.com.tw/data_gov/taifex_open_data.asp?data_name=TimeAndSalesData",{signal:AbortSignal.timeout(25_000),redirect:"error"});if(!r.ok||!r.body)throw Error("night trades HTTP "+r.status);return {...latest,observations:await sampleTxNight(r.body,latest)};}catch(e){console.warn("TAIFEX night minute observations unavailable: "+String(e));return latest;}
 }throw Error("Older night report");}catch(e){console.warn("TAIFEX night refresh unavailable: "+String(e));return night;}})();
try{
 const response=await fetch(CSV,{method:"POST",body:new URLSearchParams({down_type:"1",commodity_id:"TX",commodity_id2:"",queryStartDate:slash(start.toISOString().slice(0,10)),queryEndDate:slash(today)}),headers:{"user-agent":"Mozilla/5.0 PortfolioPilot","referer":"https://www.taifex.com.tw/cht/3/futDailyMarketView"},signal:AbortSignal.timeout(18_000)});
 if(!response.ok)throw Error("CSV HTTP "+response.status);
 const bytes=await response.arrayBuffer();
 let text=new TextDecoder("utf-8").decode(bytes);if(!text.includes("交易日期"))text=new TextDecoder("big5").decode(bytes);
 incoming=parseTx(csvRows(text),today);
 if(!incoming.length)throw Error("No verified regular TX observations");
}catch(e){console.warn("TAIFEX history unavailable: "+String(e));}
try{
 const response=await fetch(API,{signal:AbortSignal.timeout(25_000),headers:{accept:"application/json"}});
 if(!response.ok)throw Error("API HTTP "+response.status);
 const rows=await response.json();if(!Array.isArray(rows))throw Error("Invalid API response");
 incoming=mergeTx(incoming,parseTx(rows,today));
}catch(e){console.warn("TAIFEX latest unavailable: "+String(e));}
// Government open-data CSV is an independent documented daily data resource.
if(!incoming.length)try{const response=await fetch(OPEN_DAILY_CSV,{signal:AbortSignal.timeout(12_000),headers:{accept:"text/csv"}});if(!response.ok)throw Error("open daily CSV HTTP "+response.status);const latest=parseTxOpenDailyCsv(await response.text(),today);if(!latest.length)throw Error("No verified regular open daily CSV rows");incoming=mergeTx(incoming,latest);}catch(e){console.warn("TAIFEX open daily CSV unavailable: "+String(e));}
// Recover a small number of missing dates from the public official daily table.
// Use the verified TAIEX calendar, not guessed weekdays or holiday prices.
let dates=[];
try{const b=JSON.parse(await readFile("public/data/tw-benchmarks.json","utf8"));dates=[...new Set((b.benchmarks?.find(s=>s.id==="TWSE:TAIEX-PRICE")?.points??[]).map(p=>p.date))].filter(d=>typeof d==="string"&&d<=today).sort().slice(-260);}catch{/* preserve OpenAPI result */}
const known=new Set([...old,...incoming].map(p=>p.date));
const limit=Number(process.env.TX_BACKFILL_LIMIT??6);
if(!Number.isInteger(limit)||limit<1||limit>24)throw Error("Invalid TX_BACKFILL_LIMIT");
const missing=dates.filter(d=>!known.has(d)).sort((a,b)=>String(attempts[a]??"").localeCompare(String(attempts[b]??""))||b.localeCompare(a)).slice(0,limit);
const started=Date.now();
for(const date of missing){
 if(Date.now()-started>limit*8500)break;
 attempts[date]=new Date().toISOString();
 try{
  const query=new URLSearchParams({commodity_id:"TX",marketCode:"0",queryDate:slash(date)});
  const response=await fetch(DAILY+"?"+query.toString(),{headers:{"user-agent":"Mozilla/5.0 PortfolioPilot",accept:"text/html"},signal:AbortSignal.timeout(7_000)});
  if(!response.ok)throw Error("daily HTTP "+response.status);
  incoming=mergeTx(incoming,parseTxDailyHtml(await response.text(),date));
 }catch(e){console.warn("TAIFEX daily fallback "+date+": "+String(e));}
}
const previousNight=night;
night=await nightRequest;
if(!incoming.length&&(!old.length||!night||JSON.stringify(previousNight)===JSON.stringify(night)))throw Error("No verified TX rows; retain previous cache");
const points=mergeTx(old,incoming);
const payload={version:1,generatedAt:new Date().toISOString(),source:API,historySource:CSV,dailyFallbackSource:DAILY,asOf:points.at(-1).date,points,...(night?{night}:{}),backfillAttempts:Object.fromEntries(Object.entries(attempts).filter(([date])=>dates.includes(date)))};
await writeFile(path+".tmp",JSON.stringify(payload)+"\n","utf8");await rename(path+".tmp",path);
console.log("Verified TX rows",points.length,"through",payload.asOf);
