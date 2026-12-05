import {describe,expect,it} from "vitest";
import {STOCK_RESEARCH_CARDS,normalizeStockCardOrder,parseStockCardOrder,stockCardOrder,moveStockCard} from "./stock-card-order";
const defaults=STOCK_RESEARCH_CARDS.map(c=>c.key);
describe("professional stock card order",()=>{
 it("restores all six unique cards from invalid, partial or duplicated preferences",()=>{
  expect(normalizeStockCardOrder(["institutional","institutional","invalid"])).toEqual(["institutional",...defaults.filter(k=>k!=="institutional")]);
  expect(parseStockCardOrder("{bad")).toEqual(defaults);
  expect(parseStockCardOrder(null)).toEqual(defaults);
 });
 it("moves adjacent cards without losing destinations and clamps boundaries",()=>{
  const moved=moveStockCard(defaults,"institutional",-1);
  expect(moved).toEqual(["valuation","revenue","revenueHistory","institutional","margin","scanner"]);
  expect(moveStockCard(defaults,"valuation",-1)).toEqual(defaults);
  expect(moveStockCard(defaults,"scanner",1)).toEqual(defaults);
  expect(moveStockCard(moved,"institutional",1)).toEqual(defaults);
  expect(new Set(moved).size).toBe(6);
 });
 it("keeps nonprofessional modes on their original ordering",()=>{
  const moved=moveStockCard(defaults,"valuation",1);
  expect(stockCardOrder("professional",moved)).toEqual(moved);
  expect(stockCardOrder("comfortable",moved)).toEqual(defaults);
  expect(stockCardOrder("standard",moved)).toEqual(defaults);
 });
});
