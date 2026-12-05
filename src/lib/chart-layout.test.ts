import {describe,it,expect} from "vitest";
import {chartLayout,chartDateIndices} from "./chart-layout";
describe("responsive chart geometry",()=>{
 it("reserves readable axis width and a stable 12px font",()=>{for(const w of [200,280,330,390,760,1180])for(const pro of [false,true]){const x=chartLayout(w,pro);expect(x.width).toBe(w);expect(x.right).toBeGreaterThan(x.left);expect(x.width-x.right).toBeGreaterThanOrEqual(72);expect(x.font).toBe(12);}});
 it("reduces date density without dropping first or last real observation",()=>{expect(chartDateIndices(0,2)).toEqual([]);expect(chartDateIndices(1,4)).toEqual([0]);expect(chartDateIndices(60,2)).toEqual([0,59]);expect(chartDateIndices(60,4)).toEqual([0,20,39,59]);});
 it("has safe geometry for invalid and tiny widths",()=>{expect(chartLayout(NaN).width).toBe(320);expect(chartLayout(0).right).toBeGreaterThan(0);});
});
