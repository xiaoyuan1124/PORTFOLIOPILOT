import {describe,expect,it} from "vitest";
import {parseSecListingDirectory,findSecListingCandidate} from "./sec-listing-candidates";
const fields=["cik","name","ticker","exchange"];
const listings=parseSecListingDirectory({fields,data:[[1045810,"NVIDIA CORP","NVDA","Nasdaq"],[24741,"CORNING INC /NY","GLW","NYSE"],[123,"Example ADR","ADR","OTC"],[456,"Other Common Stock","OTHER",null]]});
describe("SEC listing candidate evidence (not verified security identity)",()=>{
 it("matches exact US ticker and equivalent legal name formatting",()=>{
  expect(findSecListingCandidate({code:"NVDA US",name:"NVIDIA Corporation"},listings)).toMatchObject({status:"listing_candidate",listing:{cik:1045810,exchange:"Nasdaq"}});
  expect(findSecListingCandidate({code:"GLW US",name:"Corning Inc"},listings)).toMatchObject({status:"listing_candidate",listing:{cik:24741,exchange:"NYSE"}});
 });
 it("does not conflate non-US tags, unlisted codes or mismatched names",()=>{
  expect(findSecListingCandidate({code:"NVDA JP",name:"NVIDIA Corp"},listings).status).toBe("not_applicable");
  expect(findSecListingCandidate({code:"ADR US",name:"Example ADR"},listings).status).toBe("missing");
  expect(findSecListingCandidate({code:"NVDA US",name:"Another Company"},listings).status).toBe("name_mismatch");
 });
 it("rejects ambiguous ticker associations even if one name matches",()=>{
  expect(findSecListingCandidate({code:"NVDA US",name:"NVIDIA Corp"},[...listings,{cik:123,name:"Other",ticker:"NVDA",exchange:"NYSE"}]).status).toBe("ambiguous");
 });
 it("rejects bad source structure and broken rows",()=>{
  expect(()=>parseSecListingDirectory({fields:["ticker","name","cik","exchange"],data:[]})).toThrow();
  expect(()=>parseSecListingDirectory({fields,data:[[0,"NVIDIA","NVDA","Nasdaq"]]})).toThrow();
  expect(()=>parseSecListingDirectory({fields,data:[[123,"NVIDIA","NVDA"]]})).toThrow();
 });
});
