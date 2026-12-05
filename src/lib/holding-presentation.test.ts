import {describe,expect,it} from "vitest";
import {holdingPresentation} from "./holding-presentation";
import {DEFAULT_HOLDING_COLUMNS} from "./holding-columns";
describe("holding presentation",()=>{
 it("preserves the previous standard layout defaults",()=>{
  expect(holdingPresentation("standard",false)).toEqual({display:"detail",columns:DEFAULT_HOLDING_COLUMNS,initialRows:50,pageSize:50});
  expect(holdingPresentation("standard",true).display).toBe("compact");
 });
 it("reduces beginner list density and keeps professional comparison fields",()=>{
  expect(holdingPresentation("comfortable",false)).toEqual({display:"compact",columns:["gain","return"],initialRows:20,pageSize:20});
  expect(holdingPresentation("professional",false)).toEqual({display:"compact",columns:DEFAULT_HOLDING_COLUMNS,initialRows:50,pageSize:50});
 });
 it("does not override any explicitly selected display or columns, including empty columns",()=>{
  const columns=["prices"] as const;
  expect(holdingPresentation("comfortable",true,"allocation",columns)).toMatchObject({display:"allocation",columns:["prices"]});
  expect(holdingPresentation("professional",false,"detail",[])).toMatchObject({display:"detail",columns:[]});
  expect(holdingPresentation("standard",false,undefined,columns).columns).not.toBe(columns);
 });
});
