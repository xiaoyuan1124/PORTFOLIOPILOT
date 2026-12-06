import {pathToFileURL} from "node:url";
const LIMIT=256*1024;
const EXPECTED=["交易日期","商品代號","到期月份(週別)","成交時間","成交價格"];
const SOURCES=[
 {id:"taifex-government-csv",url:"https://www.taifex.com.tw/data_gov/taifex_open_data.asp?data_name=TimeAndSalesData"},
 {id:"taifex-openapi",url:"https://openapi.taifex.com.tw/v1/TimeAndSalesData"}
];
/** Inspect only format and documented header presence. Never emit market observations. */
export function inspectPrefix(bytes,complete){
 if(bytes[0]===0x50&&bytes[1]===0x4b)return {format:"zip",status:"archive-needs-decoder"};
 if(bytes[0]===0x1f&&bytes[1]===0x8b)return {format:"gzip",status:"archive-needs-decoder"};
 for(const encoding of ["utf-8","big5"]){
  let raw;try{raw=new TextDecoder(encoding,{fatal:false}).decode(bytes).trimStart();}catch{continue;}
  if(/^\s*</.test(raw))return {format:"html",status:"not-a-data-payload"};
  if(raw.startsWith("[")||raw.startsWith("{")){
   if(!complete)return {format:"json",status:"prefix-only",encoding};
   try{
    const v=JSON.parse(raw),row=Array.isArray(v)?v[0]:null;
    const matches=EXPECTED.filter(k=>row&&typeof row==="object"&&Object.hasOwn(row,k));
    return {format:"json",encoding,status:matches.length===EXPECTED.length?"documented-header-present":"schema-unverified",matches,rows:Array.isArray(v)?v.length:null};
   }catch{return {format:"json",status:"invalid-json",encoding};}
  }
  const line=raw.split(/\r?\n/,1)[0]??"";
  const headers=line.split(",").map(s=>s.trim().replace(/^"|"$/g,""));
  const matches=EXPECTED.filter(k=>headers.includes(k));
  if(matches.length===EXPECTED.length)return {format:"csv",status:"documented-header-present",encoding,matches,complete};
 }
 return {format:"unknown",status:"schema-unverified"};
}

export async function probeSource(source){
 const result={source:source.id,url:source.url};
 let reader;
 try{
  const response=await fetch(source.url,{redirect:"error",signal:AbortSignal.timeout(25000),headers:{Accept:"text/csv,application/json,application/octet-stream;q=0.9,*/*;q=0.1"}});
  Object.assign(result,{http:response.status,contentType:response.headers.get("content-type"),declaredBytes:response.headers.get("content-length")});
  if(!response.ok||!response.body)return {...result,status:"unavailable"};
  reader=response.body.getReader();
  const chunks=[];let total=0,complete=false;
  while(total<LIMIT){
   const {done,value}=await reader.read();
   if(done){complete=true;break;}
   const kept=value.subarray(0,LIMIT-total);chunks.push(kept);total+=kept.length;
   if(kept.length<value.length)break;
  }
  const bytes=Buffer.concat(chunks,total);
  return {...result,bytesInspected:total,...inspectPrefix(bytes,complete)};
 }catch(e){return {...result,status:"unavailable",errorType:e?.name??"Error"};}
 finally{if(reader)try{await reader.cancel();}catch{}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const results=await Promise.all(SOURCES.map(probeSource));
 console.log("Intraday source discovery (not publication approval): "+JSON.stringify(results));
 if(!results.some(r=>r.status==="documented-header-present"))console.log("No documented schema confirmed; real-data release remains blocked.");
}
