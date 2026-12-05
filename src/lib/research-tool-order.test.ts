import {describe,expect,it} from "vitest";
import {RESEARCH_TOOL_KEYS,normalizeResearchToolOrder,parseResearchToolOrder,prioritizeResearchTool,researchToolOrder} from "./research-tool-order";
describe("professional exploration tool order",()=>{
 it("normalizes duplicates and invalid keys without losing any destination",()=>{
  expect(normalizeResearchToolOrder(["revenue","revenue","invalid","valuation"])).toEqual(["revenue","valuation",...RESEARCH_TOOL_KEYS.filter(k=>k!=="revenue"&&k!=="valuation")]);
  expect(parseResearchToolOrder("{bad")).toEqual(RESEARCH_TOOL_KEYS);
  expect(parseResearchToolOrder(null)).toEqual(RESEARCH_TOOL_KEYS);
 });
 it("moves tools into the first four without duplication and keeps overflow accessible",()=>{
  const order=prioritizeResearchTool(prioritizeResearchTool(RESEARCH_TOOL_KEYS,"revenue"),"valuation");
  expect(order.slice(0,4)).toEqual(["valuation","revenue","snapshot","etf"]);
  expect(order.slice(4)).toEqual(["sectorPulse","scanner","materialEvents"]);
  expect(new Set(order).size).toBe(7);
  expect(prioritizeResearchTool(order,"invalid")).toEqual(order);
  expect(researchToolOrder("professional",order)).toEqual(order);
  expect(researchToolOrder("standard",order)).toEqual(RESEARCH_TOOL_KEYS);
  expect(researchToolOrder("comfortable",order)).toEqual(RESEARCH_TOOL_KEYS);
 });
});
