import {readFile,readdir,writeFile,rename} from "node:fs/promises";
import {calculateSectorRotation} from "./lib/sector-rotation.mjs";
const data="public/data",dir=data+"/tw-price-history";
const read=async p=>JSON.parse(await readFile(p,"utf8"));
const [quotes,revenue,bm,index]=await Promise.all([read(data+"/tw-quotes.json"),read(data+"/tw-revenue.json"),read(data+"/tw-benchmarks.json"),read(dir+"/index.json")]);
let archive=null;try{archive=await read(data+"/tw-institutional-history.json");}catch(e){if(e.code!=="ENOENT")throw e;}
const buckets=[];for(const file of (await readdir(dir)).filter(f=>/^(twse|tpex)-[A-Z0-9_]{2}\.json$/i.test(f)))buckets.push(await read(dir+"/"+file));
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const result=calculateSectorRotation({quotes,revenue,benchmark:bm.benchmarks.find(x=>x.id==="TWSE:TAIEX-PRICE"),index,buckets,archive,today});
const path=data+"/tw-sector-rotation.json";
await writeFile(path+".tmp",JSON.stringify(result)+"\n");await rename(path+".tmp",path);
console.log("Sector rotation",result.asOf,result.rows.filter(r=>r.quadrant).length,"sectors; flow5 coverage",result.rows.filter(r=>r.flow5.foreignPct!==null).length);
