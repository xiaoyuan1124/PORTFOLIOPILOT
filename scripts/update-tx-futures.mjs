import {readFile,writeFile,rename} from "node:fs/promises";
import {API,CSV,csvRows,parseTx,mergeTx} from "./lib/tx-futures.mjs";
const path="public/data/tw-tx-futures.json";
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
let old=[];try{const x=JSON.parse(await readFile(path,"utf8"));if(x.version!==1||!Array.isArray(x.points))throw Error("Invalid cache");old=mergeTx([],x.points);}catch(e){if(e.code!=="ENOENT")throw e;}
const start=new Date(today+"T00:00:00Z");start.setUTCDate(start.getUTCDate()-28);
const slash=s=>s.replaceAll("-","/");
let incoming=[];
try{
 const response=await fetch(CSV,{method:"POST",body:new URLSearchParams({down_type:"1",commodity_id:"TX",commodity_id2:"",queryStartDate:slash(start.toISOString().slice(0,10)),queryEndDate:slash(today)}),headers:{"user-agent":"Mozilla/5.0 PortfolioPilot","referer":"https://www.taifex.com.tw/cht/3/futDailyMarketView"},signal:AbortSignal.timeout(45_000)});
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
if(!incoming.length)throw Error("No verified new TX rows; retain previous cache");
const points=mergeTx(old,incoming);
const payload={version:1,generatedAt:new Date().toISOString(),source:API,historySource:CSV,asOf:points.at(-1).date,points};
await writeFile(path+".tmp",JSON.stringify(payload)+"\n","utf8");await rename(path+".tmp",path);
console.log("Verified TX rows",points.length,"through",payload.asOf);
