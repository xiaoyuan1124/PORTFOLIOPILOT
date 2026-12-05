import {readFile,writeFile,rename,rm} from "node:fs/promises";
import {SEC_LISTING_SOURCE,makeSecCandidateCache} from "../src/lib/sec-listing-candidates.ts";
const path="public/data/us-etf-listing-candidates.json";
const contact=process.env.SEC_CONTACT_EMAIL?.trim();
if(!contact||!/^\S+@[^\s@]+\.[^\s@]+$/.test(contact)||/[\r\n]/.test(contact)){
 console.log("SEC candidate refresh skipped: configure SEC_CONTACT_EMAIL with a maintained contact address.");
}else{
 try{
  const disclosure=JSON.parse(await readFile("public/data/tw-etf-disclosures.json","utf8"));
  if(disclosure.version!==1||!Array.isArray(disclosure.history))throw Error("Invalid ETF disclosure cache");
  const response=await fetch(SEC_LISTING_SOURCE,{headers:{"User-Agent":"PortfolioPilot public ETF research "+contact,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error("SEC HTTP "+response.status);
  if(!response.headers.get("content-type")?.includes("json"))throw Error("SEC response is not JSON");
  const raw=await response.text();
  if(raw.length>12_000_000)throw Error("SEC response exceeds size limit");
  const cache=makeSecCandidateCache(JSON.parse(raw),disclosure.history,new Date().toISOString());
  if(!cache.data.length)throw Error("No SEC associations for disclosed US securities");
  await writeFile(path+".tmp",JSON.stringify(cache)+"\n","utf8");
  await rename(path+".tmp",path);
  console.log("SEC listing-candidate cache updated:",cache.data.length,"rows; no historical security verification");
 }catch(e){
  await rm(path+".tmp",{force:true});
  // Do not log request headers, addresses, or raw response bodies.
  console.error("SEC refresh failed; previous successful cache retained:",e instanceof Error?e.message:"unknown error");
  process.exitCode=1;
 }
}
