import {describe,it,expect} from "vitest";import {sectorHighlights} from "./compact-sector-list";
describe("sector summary",()=>{it("preserves both ends without duplicating rows",()=>{expect(sectorHighlights([1,2,3,4,5,6,7,8])).toEqual([1,2,3,6,7,8]);expect(sectorHighlights([1,2,3])).toEqual([1,2,3]);expect(sectorHighlights([])).toEqual([]);});});
