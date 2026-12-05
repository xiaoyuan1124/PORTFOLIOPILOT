import {describe,expect,it} from "vitest";
import {parseStockResearchDefault,preferredStockResearchTab,STOCK_RESEARCH_TABS} from "./stock-research-presentation";
describe("professional stock research preference",()=>{
 it("accepts only known tabs and safely rejects invalid or obsolete data",()=>{
  for(const tab of STOCK_RESEARCH_TABS)expect(parseStockResearchDefault(tab.key)).toBe(tab.key);
  for(const invalid of [null,undefined,"","unknown",42,{},["flow"]])expect(parseStockResearchDefault(invalid)).toBeNull();
 });
 it("honors explicit saved preferences only in professional mode",()=>{
  for(const workbench of [false,true]){
   expect(preferredStockResearchTab("professional",workbench,"financial")).toBe("financial");
   expect(preferredStockResearchTab("professional",workbench,"invalid")).toBe("all");
   expect(preferredStockResearchTab("professional",workbench,null)).toBe("all");
   expect(preferredStockResearchTab("comfortable",workbench,"flow")).toBe("overview");
   expect(preferredStockResearchTab("standard",workbench,"flow")).toBe(workbench?"overview":"all");
  }
 });
});
