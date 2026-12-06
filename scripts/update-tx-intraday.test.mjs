import {test,expect} from "vitest";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {refreshTxIntraday} from "./update-tx-intraday.mjs";
const date="2026-12-04",today="2026-12-06",contract="202612";
const daily={version:1,asOf:date,points:[{date,contract,close:40690}]};
const header="交易日期,商品代號,到期月份(週別),成交時間,成交價格";
const csv=(d=date,c=contract,n=301)=>[header,...Array.from({length:n},(_,i)=>{const m=525+i;return [d.replaceAll("-",""),"TX",c,String(Math.floor(m/60)).padStart(2,"0")+String(m%60).padStart(2,"0")+"00",40000+i].join(",");})].join("\n");
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),"pp-tx-"));try{const dailyPath=join(dir,"daily.json"),outputPath=join(dir,"tx.json");await writeFile(dailyPath,JSON.stringify(daily));await run({dailyPath,outputPath,today});}finally{await rm(dir,{recursive:true,force:true});}}
test("writes a valid cache atomically then skips repeat same-date retrieval",()=>fixture(async opts=>{
 const result=await refreshTxIntraday({...opts,fetcher:async()=>new Response(csv())});
 expect(result).toMatchObject({status:"updated",date,contract,points:301});
 const first=await readFile(opts.outputPath,"utf8");
 expect(JSON.parse(first).series.points.at(-1)).toEqual({time:"13:45:00",value:40300});
 expect(JSON.parse(first).officialClose).toBe(40690);
 expect(await refreshTxIntraday({...opts,fetcher:async()=>{throw Error("must not fetch");}})).toMatchObject({status:"unchanged"});
 expect(await readFile(opts.outputPath,"utf8")).toBe(first);
}));
test("preserves prior cache on network error, wrong contract, sparse data and truncated input",()=>fixture(async opts=>{
 const previous=JSON.stringify({series:{date:"2026-12-03"}});
 await writeFile(opts.outputPath,previous);
 for(const fetcher of [async()=>new Response("",{status:503}),async()=>new Response(csv(date,"202701")),async()=>new Response(csv(date,contract,20)),async()=>new Response(csv()+"\nbroken,row")]){
  await expect(refreshTxIntraday({...opts,fetcher})).rejects.toThrow();
  expect(await readFile(opts.outputPath,"utf8")).toBe(previous);
 }
}));
test("does not overwrite newer cache or race a changed daily reference",()=>fixture(async opts=>{
 const newer=JSON.stringify({series:{date:"2026-12-05"}});
 await writeFile(opts.outputPath,newer);
 await expect(refreshTxIntraday({...opts,fetcher:async()=>{throw Error("must not fetch");}})).rejects.toThrow("newer cache");
 await writeFile(opts.outputPath,"{}");
 await expect(refreshTxIntraday({...opts,fetcher:async()=>{await writeFile(opts.dailyPath,JSON.stringify({...daily,points:[{date,contract,close:40691}]}));return new Response(csv());}})).rejects.toThrow("reference changed");
 expect(await readFile(opts.outputPath,"utf8")).toBe("{}");
}));
