import {describe,it,expect} from "vitest";
import {parseSidebarMode,nextSidebarMode} from "./sidebar-preference";
describe("sidebar preferences",()=>{it("defaults to responsive auto",()=>{expect(parseSidebarMode(null)).toBe("auto");expect(parseSidebarMode("invalid")).toBe("auto");});it("preserves deliberate choice and toggles effective width",()=>{expect(parseSidebarMode("expanded")).toBe("expanded");expect(parseSidebarMode("collapsed")).toBe("collapsed");expect(nextSidebarMode(true)).toBe("collapsed");expect(nextSidebarMode(false)).toBe("expanded");});});
