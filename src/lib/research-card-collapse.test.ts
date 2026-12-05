import {describe,expect,it} from "vitest";
import {normalizeResearchCollapse,parseResearchCollapse,collapseResearchCard,toggleResearchCollapse} from "./research-card-collapse";
describe("secondary research card collapse",()=>{
 it("accepts only optional cards, never protected risk or source sections",()=>{
  expect(normalizeResearchCollapse(["sector","revenue","sector","scanner","analysis","institutional","constituents","source"])).toEqual(["revenue","sector"]);
  expect(parseResearchCollapse("{bad")).toEqual([]);
  expect(parseResearchCollapse(null)).toEqual([]);
 });
 it("applies only to professional overview and leaves dedicated sections expanded",()=>{
  for(const key of ["revenue","revenueHistory","margin","sector"]){
   expect(collapseResearchCard("professional",true,[key],key)).toBe(true);
   expect(collapseResearchCard("professional",false,[key],key)).toBe(false);
   expect(collapseResearchCard("standard",true,[key],key)).toBe(false);
   expect(collapseResearchCard("comfortable",true,[key],key)).toBe(false);
  }
  expect(collapseResearchCard("professional",true,["scanner"],"scanner")).toBe(false);
 });
 it("toggles optional cards without duplicates",()=>{
  expect(toggleResearchCollapse(["sector","sector"],"revenue")).toEqual(["revenue","sector"]);
  expect(toggleResearchCollapse(["revenue","sector"],"revenue")).toEqual(["sector"]);
 });
});
