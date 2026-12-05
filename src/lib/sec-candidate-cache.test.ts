import {describe,expect,it} from "vitest";
import {makeSecCandidateCache,SEC_LISTING_SOURCE} from "./sec-listing-candidates";
import {readSecCandidateCache,summarizeSecCandidates,SEC_CACHE_MAX_AGE_MS} from "./sec-candidate-cache";
const fields=["cik","name","ticker","exchange"];
const directory={fields,data:[[1045810,"NVIDIA CORP","NVDA","Nasdaq"],[24741,"CORNING INC /NY","GLW","NYSE"],[999,"Other company","OTHER","NYSE"],...Array.from({length:1000},(_,i)=>[2000000+i,"Fixture "+i,"F"+i,"Nasdaq"])]};
const stamp="2026-12-05T00:00:00.000Z",now=Date.parse(stamp);
const holdings=[{code:"NVDA US",name:"NVIDIA Corp",weightPct:1.55},{code:"GLW US",name:"Corning Inc",weightPct:0.97},{code:"NVDA JP",name:"Other",weightPct:4}];
describe("SEC targeted public candidate cache",()=>{
 it("retains only disclosed US assets, not PCF, and does not alter weights",()=>{
  const cache=makeSecCandidateCache(directory,[{kind:"assets",holdings},{kind:"pcf",holdings:[{code:"OTHER US",name:"Other company"}]}],stamp);
  expect(cache.sourceUrl).toBe(SEC_LISTING_SOURCE);expect(cache.data).toHaveLength(2);
  const parsed=readSecCandidateCache(cache,now);
  const summary=summarizeSecCandidates(holdings,parsed.listings);
  expect(summary.matchedCount).toBe(2);expect(summary.matchedWeightPct).toBeCloseTo(2.52);
  expect(summary.rows).toHaveLength(2);
 });
 it("rejects incomplete upstream data before replacement",()=>{expect(()=>makeSecCandidateCache({fields,data:directory.data.slice(0,2)},[],stamp)).toThrow(/incomplete/);});
 it("marks expired data without advancing successful-fetch date",()=>{
  const cache=makeSecCandidateCache(directory,[{kind:"assets",holdings}],stamp);
  expect(readSecCandidateCache(cache,now+SEC_CACHE_MAX_AGE_MS).stale).toBe(false);
  expect(readSecCandidateCache(cache,now+SEC_CACHE_MAX_AGE_MS+1).stale).toBe(true);
  expect(()=>readSecCandidateCache(cache,now-1)).toThrow(/timestamp/);
 });
 it("rejects invalid provenance and malformed rows",()=>{
  const cache=makeSecCandidateCache(directory,[{kind:"assets",holdings}],stamp);
  expect(()=>readSecCandidateCache({...cache,sourceUrl:"https://example.com"},now)).toThrow();
  expect(()=>readSecCandidateCache({...cache,data:[[0,"Wrong","NVDA","Nasdaq"]]},now)).toThrow();
 });
});
