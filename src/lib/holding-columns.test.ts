import {describe,it,expect} from "vitest";
import {parseHoldingColumns,DEFAULT_HOLDING_COLUMNS} from "./holding-columns";
describe("holding column preferences",()=>{it("keeps valid distinct keys in stable order",()=>expect(parseHoldingColumns(["gain","gain","bad","prices"])).toEqual(["prices","gain"]));it("supports hiding every optional column and falls back for invalid storage",()=>{expect(parseHoldingColumns([])).toEqual([]);expect(parseHoldingColumns(null)).toEqual(DEFAULT_HOLDING_COLUMNS);});});
