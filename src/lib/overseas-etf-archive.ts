import {z} from "zod";
import {overseasEtfSources,type NportResearch} from "./overseas-etf-nport";
import {isOfflineBundleResponse} from "./bundled-data-status";
const n=z.number().finite().nonnegative();
const position=z.object({name:z.string().min(1),title:z.string().min(1),isin:z.string(),cusip:z.string(),ticker:z.string(),country:z.string(),weightPct:n,valueUsd:n,shares:n});
const schema=z.object({version:z.literal(1),fundKey:z.string(),sourceUrl:z.string(),fetchedAt:z.string(),sha256:z.string().regex(/^[a-f0-9]{64}$/),research:z.object({asOf:z.string(),series:z.string(),netAssets:n.positive(),rows:z.array(position).min(1).max(25000),excluded:z.number().int().nonnegative(),totalPositions:z.number().int().min(5).max(25000),stockWeightPct:n})});
export function parseNportArchive(raw:unknown,key:string,now=Date.now()){
 const source=overseasEtfSources.find(s=>s.key===key)?.filing;
 const parsed=schema.parse(raw),data=parsed.research;
 if(!source||parsed.fundKey!==key||parsed.sourceUrl!==source.xmlUrl||data.series!==source.series||data.asOf!==source.asOf)throw Error("申報快取與指定基金或日期不符");
 const fetched=Date.parse(parsed.fetchedAt);
 if(!Number.isFinite(fetched)||fetched>now||fetched<Date.parse(data.asOf+"T00:00:00Z"))throw Error("申報快取取得日期異常");
 if(data.totalPositions!==data.rows.length+data.excluded||Math.abs(data.rows.reduce((sum,row)=>sum+row.weightPct,0)-data.stockWeightPct)>1e-6||data.rows.some(row=>Math.abs(row.valueUsd/data.netAssets*100-row.weightPct)>.02))throw Error("申報快取權重或筆數異常");
 const research:NportResearch={...data,rows:[...data.rows].sort((a,b)=>b.weightPct-a.weightPct)};
 return {...parsed,research};
}
export async function loadNportArchive(key:string,signal:AbortSignal){
 const source=overseasEtfSources.find(s=>s.key===key);
 if(!source?.filing)throw Error("尚無指定的 SEC 歷史申報");
 const response=await fetch((process.env.NEXT_PUBLIC_BASE_PATH??"")+"/data/us-nport-"+source.symbol.toLowerCase()+".json",{cache:"no-store",signal});
 if(!response.ok||isOfflineBundleResponse(response.headers))throw Error("尚無可用的線上申報快取");
 const raw=await response.text();
 if(raw.length>15_000_000)throw Error("申報快取超過大小限制");
 return parseNportArchive(JSON.parse(raw),key);
}
