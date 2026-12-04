import {describe,it,expect} from "vitest";
import {parseAppMotion,APP_MOTION_MODES} from "./app-motion";
describe("local visual motion preference",()=>{
 it("defaults safely to standard",()=>{for(const value of [null,undefined,"bad",{},1])expect(parseAppMotion(value)).toBe("standard");});
 it("preserves valid choices",()=>{for(const value of APP_MOTION_MODES)expect(parseAppMotion(value)).toBe(value);});
});
