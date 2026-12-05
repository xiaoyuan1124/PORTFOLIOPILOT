import {describe,expect,it} from "vitest";
import {ETF_RESEARCH_CARDS,normalizeEtfCardOrder,parseEtfCardOrder,etfCardOrder,moveEtfCard} from "./etf-card-order";
const defaults=ETF_RESEARCH_CARDS.map(c=>c.key);
describe("professional ETF advanced card order",()=>{
 it("restores all four unique sections from invalid or partial preferences",()=>{
  expect(normalizeEtfCardOrder(["sector","sector","invalid"])).toEqual(["sector","change","contribution","analysis"]);
  expect(parseEtfCardOrder("{bad")).toEqual(defaults);
  expect(parseEtfCardOrder(null)).toEqual(defaults);
 });
 it("moves adjacent sections and clamps boundaries",()=>{
  const moved=moveEtfCard(defaults,"sector",-1);
  expect(moved).toEqual(["change","sector","contribution","analysis"]);
  expect(moveEtfCard(defaults,"change",-1)).toEqual(defaults);
  expect(moveEtfCard(defaults,"analysis",1)).toEqual(defaults);
  expect(moveEtfCard(moved,"sector",1)).toEqual(defaults);
 });
 it("preserves default order in nonprofessional modes",()=>{
  const moved=moveEtfCard(defaults,"sector",-1);
  expect(etfCardOrder("professional",moved)).toEqual(moved);
  expect(etfCardOrder("standard",moved)).toEqual(defaults);
  expect(etfCardOrder("comfortable",moved)).toEqual(defaults);
 });
});
