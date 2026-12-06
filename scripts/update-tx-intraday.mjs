import {readFile,writeFile,rename,unlink} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {inspectTaifexStream} from "./inspect-taifex-stream.mjs";
const SOURCE="https://www.taifex.com.tw/data_gov/taifex_open_data.asp?data_name=TimeAndSalesData";
export const DEFAULT_PATH="public/data/tw-tx-intraday.json";
const DAILY_PATH="public/data/tw-tx-futures.json";
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
export function getDailyReference(raw,today){
 const p=raw?.points?.at?.(-1);
 if(raw?.version!==1||!p||raw.asOf!==p.date||!datePattern.test(p.date)||p.date>today||!/^\d{4}(0[1-9]|1[0-2])$/.test(p.contract)||!Number.isFinite(p.close)||p.close<=0)throw Error("No verified latest daily TX reference");
 return {date:p.date,contract:p.contract,close:p.close};
}
export function matchesReference(cache,ref){
 if(cache?.version!==1||cache.source!=="TAIFEX:TimeAndSalesData"||cache.sampling!=="last-unambiguous-observation-per-minute"||cache.officialClose!==ref.close)return false;
 const s=cache.series,p=s?.points;
 if(s?.instrument!=="TX"||s.date!==ref.date||s.contract!==ref.contract||s.session!=="regular"||!Array.isArray(p)||p.length<271||p.length>301)return false;
 if(p[0]?.time>"08:50:59"||p.at(-1)?.time<"13:40:00")return false;
 let previous="";
 for(const x of p){
  if(!x||typeof x.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(x.time)||x.time<"08:45:00"||x.time>"13:45:00"||x.time.slice(0,5)<=previous||!Number.isFinite(x.value)||x.value<=0)return false;
  previous=x.time.slice(0,5);
 }
 return true;
}
export async function refreshTxIntraday({dailyPath=DAILY_PATH,outputPath=DEFAULT_PATH,today,fetcher=fetch}){
 if(!datePattern.test(today??""))throw Error("Invalid as-of date");
 const reference=getDailyReference(JSON.parse(await readFile(dailyPath,"utf8")),today);
 let old=null;try{old=JSON.parse(await readFile(outputPath,"utf8"));}catch(e){if(e.code!=="ENOENT"&&!(e instanceof SyntaxError))throw e;}
 if(matchesReference(old,reference))return {status:"unchanged",date:reference.date,points:old.series.points.length};
 if(old?.series?.date>reference.date)throw Error("Refusing to overwrite a newer cache with older daily data");
 const response=await fetcher(SOURCE,{redirect:"error",signal:AbortSignal.timeout(120000),headers:{Accept:"text/csv,application/octet-stream,*/*;q=0.1"}});
 if(!response.ok||!response.body)throw Error("TAIFEX HTTP "+response.status);
 if(Number(response.headers.get("content-length"))>256*1024*1024){await response.body.cancel();throw Error("Response exceeds size bound");}
 let candidate=null;
 const evidence=await inspectTaifexStream(response.body,{asOfDate:today,reference,onCandidate:x=>{candidate=x;}});
 if(evidence.status!=="observations-inspected"||!matchesReference(candidate,reference))throw Error("No sufficiently complete intraday series matching current daily reference; prior cache preserved");
 const latest=getDailyReference(JSON.parse(await readFile(dailyPath,"utf8")),today);
 if(JSON.stringify(latest)!==JSON.stringify(reference))throw Error("Daily reference changed during retrieval; retry without replacing prior cache");
 const text=JSON.stringify(candidate)+"\n",temp=outputPath+".tmp-"+process.pid;
 try{await writeFile(temp,text,{flag:"wx"});await rename(temp,outputPath);}finally{await unlink(temp).catch(()=>{});}
 return {status:"updated",date:reference.date,contract:reference.contract,points:candidate.series.points.length,bytes:Buffer.byteLength(text)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const args=process.argv.slice(2);
 // Production writes require the exact explicit flag; CI uses a temporary path.
 const outputPath=args[0]==="--publish"?DEFAULT_PATH:args[0]==="--verify"?"intraday-validation/tx-refresh.json":null;
 if(!outputPath||args.length!==1)throw Error("Use --verify or --publish explicitly");
 if(args[0]==="--verify"){const {mkdir}=await import("node:fs/promises");await mkdir("intraday-validation",{recursive:true});}
 console.log("TX minute cache refresh:",JSON.stringify(await refreshTxIntraday({today,outputPath})));
}
