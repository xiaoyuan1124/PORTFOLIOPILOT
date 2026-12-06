import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
const [mode,sha,pageUrl]=process.argv.slice(2);
if(!/^[a-f0-9]{40}$/.test(sha??""))throw Error("Invalid release commit");
function sha256(data){return createHash("sha256").update(data).digest("hex");}
function quoteEvidence(data){
  const cache=JSON.parse(data.toString("utf8"));
  if(!Number.isFinite(Date.parse(cache.generatedAt))||!Array.isArray(cache.quotes)||!cache.quotes.length)throw Error("Invalid quote cache");
  const marketDates={};
  for(const market of ["TWSE","TPEx"]){
    const dates=cache.quotes.filter(q=>q.market===market&&/^\d{4}-\d{2}-\d{2}$/.test(q.date)).map(q=>q.date).sort();
    if(!dates.length)throw Error("No dated quotes for "+market);
    marketDates[market]=dates.at(-1);
  }
  return {sha256:sha256(data),generatedAt:cache.generatedAt,marketDates};
}
const txPath="data/tw-tx-intraday.json";
function txEvidence(root){const path=root+"/"+txPath;if(!existsSync(path))return null;const data=readFileSync(path);const cache=JSON.parse(data.toString("utf8"));if(cache.version!==1||cache.source!=="TAIFEX:TimeAndSalesData"||cache.series?.instrument!=="TX"||!Array.isArray(cache.series?.points)||cache.series.points.length<271||cache.series.points.length>301)throw Error("Invalid TX minute publication cache");return {sha256:sha256(data),date:cache.series.date,contract:cache.series.contract,points:cache.series.points.length};}
const txExpected=txEvidence("public");
const expected=quoteEvidence(readFileSync("public/data/tw-quotes.json"));
if(mode==="stamp"){
  const built=quoteEvidence(readFileSync("out/data/tw-quotes.json"));
  if(built.sha256!==expected.sha256)throw Error("Built quote data differs from committed source");
  const txBuilt=txEvidence("out");if(JSON.stringify(txBuilt)!==JSON.stringify(txExpected))throw Error("Built TX minute cache differs from committed source");
  writeFileSync("out/release.json",JSON.stringify({sha,quotes:expected,txIntraday:txExpected})+"\n");
  console.log("Release stamp:",sha,expected);
}else if(mode==="verify"||mode==="probe"){
  const base=new URL(pageUrl.endsWith("/")?pageUrl:pageUrl+"/");
  if(base.protocol!=="https:")throw Error("Expected HTTPS deployment URL");
  async function read(path){
    const url=new URL(path,base);url.searchParams.set("verify",Date.now().toString());
    const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error(path+" HTTP "+r.status);
    return Buffer.from(await r.arrayBuffer());
  }
  let lastError;
  const attempts=mode==="probe"?1:6;
  for(let attempt=1;attempt<=attempts;attempt++){
    try{
      const marker=JSON.parse((await read("release.json")).toString("utf8"));
      if(marker.sha!==sha||marker.quotes?.sha256!==expected.sha256)throw Error("Published release marker does not match this build");
      const actual=quoteEvidence(await read("data/tw-quotes.json"));
      if(actual.sha256!==expected.sha256)throw Error("Published quote cache differs from committed payload");
      if(JSON.stringify(marker.txIntraday??null)!==JSON.stringify(txExpected))throw Error("Published TX cache marker mismatch");
      if(txExpected&&sha256(await read(txPath))!==txExpected.sha256)throw Error("Published TX minute cache differs from committed payload");
      console.log("Verified public release:",sha,actual,"TX minute cache:",txExpected);lastError=undefined;break;
    }catch(error){lastError=error;console.warn("Publication check "+attempt+":",String(error));if(attempt<attempts)await delay(15000);}
  }
  if(lastError)throw lastError;
}else throw Error("Use stamp, verify or probe");
