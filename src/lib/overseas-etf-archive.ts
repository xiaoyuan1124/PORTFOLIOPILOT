import {fetchPublicData} from "./public-data-fetch";
import {z} from "zod";
import {overseasEtfSources,type NportResearch} from "./overseas-etf-nport";
import {isOfflineBundleResponse} from "./bundled-data-status";
const n=z.number().finite().nonnegative();
const position=z.object({name:z.string().min(1),title:z.string().min(1),isin:z.string(),cusip:z.string(),ticker:z.string(),country:z.string(),weightPct:n,valueUsd:n,shares:n});
const schema=z.object({version:z.union([z.literal(1),z.literal(2)]),fundKey:z.string(),sourceUrl:z.string(),registrantCik:z.string().optional(),classId:z.string().optional(),fetchedAt:z.string(),sha256:z.string().regex(/^[a-f0-9]{64}$/),research:z.object({asOf:z.string(),series:z.string(),netAssets:n.positive(),rows:z.array(position).min(1).max(25000),excluded:z.number().int().nonnegative(),totalPositions:z.number().int().min(5).max(25000),stockWeightPct:n})});
export function parseNportArchive(raw:unknown,key:string,now=Date.now()){
 const source=overseasEtfSources.find(s=>s.key===key)?.filing;
 const parsed=schema.parse(raw),data=parsed.research;
 if(!source||parsed.fundKey!==key||data.series!==source.series)throw Error("申報快取與指定基金不符");
 const exactPinned=parsed.sourceUrl===source.xmlUrl&&data.asOf===source.asOf;
 const discovered=parsed.version===2&&parsed.registrantCik===source.cik&&parsed.classId===source.classId&&/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/primary_doc\.xml$/.test(parsed.sourceUrl);
 if(parsed.version===1?!exactPinned:!discovered)throw Error("申報來源或股別不符");
 const asOf=Date.parse(data.asOf+"T00:00:00Z");
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(data.asOf)||!Number.isFinite(asOf)||new Date(asOf).toISOString().slice(0,10)!==data.asOf||asOf>now)throw Error("申報日期異常");
 const fetched=Date.parse(parsed.fetchedAt);
 if(!Number.isFinite(fetched)||fetched>now||fetched<asOf)throw Error("申報快取取得日期異常");
 if(data.totalPositions!==data.rows.length+data.excluded||Math.abs(data.rows.reduce((sum,row)=>sum+row.weightPct,0)-data.stockWeightPct)>1e-6||data.rows.some(row=>Math.abs(row.valueUsd/data.netAssets*100-row.weightPct)>.02))throw Error("申報快取權重或筆數異常");
 const research:NportResearch={...data,rows:[...data.rows].sort((a,b)=>b.weightPct-a.weightPct)};
 return {...parsed,research};
}
export async function loadNportArchive(key:string,signal:AbortSignal){
 const source=overseasEtfSources.find(s=>s.key===key);
 if(!source?.filing)throw Error("尚無指定的 SEC 歷史申報");
 const response=await fetchPublicData((process.env.NEXT_PUBLIC_BASE_PATH??"")+"/data/us-nport-"+source.symbol.toLowerCase()+".json",{cache:"no-store",signal});
 if(!response.ok||isOfflineBundleResponse(response.headers))throw Error("尚無可用的線上申報快取");
 const raw=await response.text();
 if(raw.length>15_000_000)throw Error("申報快取超過大小限制");
 return parseNportArchive(JSON.parse(raw),key);
}
