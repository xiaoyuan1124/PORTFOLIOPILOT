/** SEC EDGAR associations are issuer/listing candidates, not share-class or historical identity proof.
 * This module intentionally never supplies exposure keys or mutates portfolio state. */
export type SecListing={cik:number;name:string;ticker:string;exchange:"Nasdaq"|"NYSE"};
export const SEC_LISTING_SOURCE="https://www.sec.gov/files/company_tickers_exchange.json";
const normalizeName=(value:string)=>value.toUpperCase()
 .replace(/\s*\/(?:DE|NY|CA|MA|TX|MD|NV|OH|FL)\/?\s*$/,"")
 .replace(/[^A-Z0-9]+/g," ").trim().split(/\s+/)
 .map(token=>token==="CORPORATION"?"CORP":token==="INCORPORATED"?"INC":token==="LIMITED"?"LTD":token).join(" ");
export function parseSecListingDirectory(value:unknown):SecListing[]{
 if(!value||typeof value!=="object")throw Error("SEC directory is not an object");
 const {fields,data}=value as {fields?:unknown;data?:unknown};
 if(!Array.isArray(fields)||fields.length!==4||fields.join(",")!=="cik,name,ticker,exchange"||!Array.isArray(data)||!data.length)throw Error("SEC directory schema mismatch");
 const listings:SecListing[]=[];
 for(const row of data){
  if(!Array.isArray(row)||row.length!==4)throw Error("Invalid SEC directory row");
  const [cik,name,ticker,exchange]=row;
  if(!Number.isSafeInteger(cik)||cik<=0||typeof name!=="string"||!name.trim()||typeof ticker!=="string"||!ticker.trim()||(exchange!==null&&typeof exchange!=="string"))throw Error("Invalid SEC directory fields");
  if(exchange==="Nasdaq"||exchange==="NYSE")listings.push({cik,name,ticker:ticker.trim().toUpperCase(),exchange});
 }
 return listings;
}
export function findSecListingCandidate(row:{code:string;name:string},listings:readonly SecListing[]){
 const match=/^([A-Z0-9][A-Z0-9.-]{0,30})\s+US$/.exec(row.code.trim().toUpperCase());
 if(!match)return {status:"not_applicable" as const};
 const records=listings.filter(s=>s.ticker===match[1]);
 if(records.length!==1)return {status:records.length?"ambiguous" as const:"missing" as const};
 const listing=records[0]!;
 if(normalizeName(row.name)!==normalizeName(listing.name))return {status:"name_mismatch" as const};
 return {status:"listing_candidate" as const,listing,source:SEC_LISTING_SOURCE};
}

export type SecCandidateCache={version:1;sourceUrl:typeof SEC_LISTING_SOURCE;fetchedAt:string;fields:string[];data:unknown[][]};
type Disclosure={kind:string;holdings:readonly {code:string;name:string}[]};
export function makeSecCandidateCache(directory:unknown,history:readonly Disclosure[],fetchedAt:string):SecCandidateCache{
 const listings=parseSecListingDirectory(directory);
 if(listings.length<1000||!Number.isFinite(Date.parse(fetchedAt)))throw Error("SEC directory incomplete or timestamp invalid");
 const tickers=new Set(history.filter(s=>s.kind==="assets").flatMap(s=>s.holdings.flatMap(row=>{const m=/^([A-Z0-9][A-Z0-9.-]{0,30})\s+US$/.exec(row.code.trim().toUpperCase());return m?[m[1]!]:[];})));
 const raw=directory as {fields:string[];data:unknown[][]};
 return {version:1,sourceUrl:SEC_LISTING_SOURCE,fetchedAt,fields:raw.fields,data:raw.data.filter(row=>typeof row[2]==="string"&&tickers.has(row[2].trim().toUpperCase()))};
}
