import {SEC_LISTING_SOURCE,parseSecListingDirectory,findSecListingCandidate,type SecListing,type SecCandidateCache} from "./sec-listing-candidates";
export const SEC_CACHE_MAX_AGE_MS=7*24*60*60*1000;
export function readSecCandidateCache(value:unknown,now=Date.now()):{fetchedAt:string;listings:SecListing[];stale:boolean}{
 if(!value||typeof value!=="object")throw Error("SEC cache unavailable");
 const v=value as Partial<SecCandidateCache>;
 if(v.version!==1||v.sourceUrl!==SEC_LISTING_SOURCE||typeof v.fetchedAt!=="string"||!Array.isArray(v.fields)||v.fields.join(",")!=="cik,name,ticker,exchange"||!Array.isArray(v.data))throw Error("SEC cache schema mismatch");
 const stamp=Date.parse(v.fetchedAt);
 if(!Number.isFinite(stamp)||stamp>now)throw Error("Invalid SEC cache timestamp");
 return {fetchedAt:v.fetchedAt,listings:v.data.length?parseSecListingDirectory({fields:v.fields,data:v.data}):[],stale:now-stamp>SEC_CACHE_MAX_AGE_MS};
}
export function summarizeSecCandidates(holdings:readonly {code:string;name:string;weightPct:number}[],listings:readonly SecListing[]){
 const rows=holdings.filter(r=>/\s+US$/i.test(r.code.trim())).map(r=>({...r,match:findSecListingCandidate(r,listings)}));
 return {rows,matchedCount:rows.filter(r=>r.match.status==="listing_candidate").length,matchedWeightPct:rows.reduce((sum,r)=>sum+(r.match.status==="listing_candidate"?r.weightPct:0),0)};
}
