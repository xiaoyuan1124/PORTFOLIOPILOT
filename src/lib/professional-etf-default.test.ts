import {describe,expect,it} from "vitest";
import {ETF_RESEARCH_SECTIONS,parseEtfResearchDefault,preferredEtfResearchSection,availableEtfResearchSection} from "./etf-research-presentation";
describe("professional ETF workspace preference",()=>{
 it("accepts only supported section keys",()=>{
  for(const section of ETF_RESEARCH_SECTIONS)expect(parseEtfResearchDefault(section.key)).toBe(section.key);
  for(const value of [null,undefined,"","unknown",42,{},["all"]])expect(parseEtfResearchDefault(value)).toBeNull();
 });
 it("only applies saved defaults in professional mode",()=>{
  expect(preferredEtfResearchSection("professional","etf-sector-panel")).toBe("etf-sector-panel");
  expect(preferredEtfResearchSection("professional","bad")).toBe("all");
  expect(preferredEtfResearchSection("standard","etf-sector-panel")).toBe("all");
  expect(preferredEtfResearchSection("comfortable","etf-sector-panel")).toBe("etf-constituent-list");
 });
 it("preserves usable disclosures and recovers unavailable sections to overview",()=>{
  expect(availableEtfResearchSection("etf-constituent-list",false,false)).toBe("etf-constituent-list");
  expect(availableEtfResearchSection("etf-sector-panel",false,true)).toBe("all");
  expect(availableEtfResearchSection("etf-history-price",true,false)).toBe("all");
  expect(availableEtfResearchSection("etf-analysis-panel",true,false)).toBe("all");
  expect(availableEtfResearchSection("etf-history-price",true,true)).toBe("etf-history-price");
  expect(availableEtfResearchSection("etf-sector-panel",true,false)).toBe("etf-sector-panel");
  expect(availableEtfResearchSection("bad",true,true)).toBe("all");
 });
});
