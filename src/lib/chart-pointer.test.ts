import {describe,it,expect} from "vitest";
import {observedBarIndex} from "./chart-pointer";
describe("chart pointer maps to actual observations",()=>{it("clamps edges and maps intervals without inventing intermediate dates",()=>{expect(observedBarIndex(0,15,505,10)).toBe(0);expect(observedBarIndex(260,15,505,10)).toBe(5);expect(observedBarIndex(505,15,505,10)).toBe(9);});it("rejects invalid geometry or empty charts",()=>{expect(observedBarIndex(10,15,505,0)).toBe(-1);expect(observedBarIndex(NaN,15,505,10)).toBe(-1);expect(observedBarIndex(10,5,5,10)).toBe(-1);});});
