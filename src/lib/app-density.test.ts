import {describe,it,expect} from "vitest";
import {parseDensity,DENSITIES} from "./app-density";
describe("density preference",()=>{it("preserves allowed settings",()=>{for(const d of DENSITIES)expect(parseDensity(d)).toBe(d);});it("falls back safely",()=>{for(const d of [null,undefined,{},1,"other"])expect(parseDensity(d)).toBe("standard");});});
