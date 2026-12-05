import {describe,expect,it} from "vitest";
import {navDateFromChartLabel,navSelectionIndex,navSnapshotLabel,navObservedChange,navDateAtPosition} from "./nav-selection";
const points=[{date:"2026-11-27",value:100},{date:"2026-11-29",value:140}];
describe("NAV selection",()=>{
 it("selects only actual observed dates, not null gap markers or interpolated values",()=>{
  expect(navDateFromChartLabel(Date.parse("2026-11-27T00:00:00Z"),points)).toBe("2026-11-27");
  expect(navDateFromChartLabel(String(Date.parse("2026-11-29T00:00:00Z")),points)).toBe("2026-11-29");
  expect(navDateFromChartLabel(Date.parse("2026-11-28T00:00:00Z"),points)).toBeNull();
  expect(navDateFromChartLabel(undefined,points)).toBeNull();
  expect(navDateFromChartLabel("",points)).toBeNull();
 });
 it("uses the latest observation for missing selections and handles empty charts",()=>{
  expect(navSelectionIndex(points,null)).toBe(1);
  expect(navSelectionIndex(points,"2026-11-27")).toBe(0);
  expect(navSelectionIndex(points,"2026-11-28")).toBe(1);
  expect(navSelectionIndex([],null)).toBe(-1);
 });
 it("labels provisional and reconstructed snapshots without revaluing them",()=>{
  const base={date:"2026-11-27",total:100,cost:90,gain:10,usdTwd:32};
  expect(navSnapshotLabel(base)).toBe("");
  expect(navSnapshotLabel({...base,provisional:true})).toBe("暫估（待收盤）");
  expect(navSnapshotLabel({...base,origin:"reconstructed",inventoryBasis:"confirmed_inventory"})).toBe("歷史收盤回推（庫存已確認）");
 });
});

describe("Observed NAV differences",()=>{
 it("compares actual neighbors across a missing date, not a fabricated daily return",()=>{
  expect(navObservedChange(points,1)).toEqual({from:"2026-11-27",to:"2026-11-29",days:2,amount:40,pct:40});
  expect(navObservedChange(points,0)).toBeNull();
  expect(navObservedChange(points,2)).toBeNull();
 });
 it("keeps an exact difference but omits an undefined growth percentage",()=>{
  expect(navObservedChange([{date:"2026-11-27",value:0},{date:"2026-11-28",value:20}],1)).toMatchObject({amount:20,pct:null});
  expect(navObservedChange([{date:"2026-11-27",value:-20},{date:"2026-11-28",value:0}],1)).toMatchObject({amount:20,pct:null});
  expect(navObservedChange([...points].reverse(),1)).toBeNull();
 });
});

describe("NAV chart screen coordinates",()=>{
 const first={x:80,time:Date.parse("2026-11-27T00:00:00Z")},last={x:280,time:Date.parse("2026-11-29T00:00:00Z")};
 it("selects real calendar dates instead of neighboring records across gaps",()=>{
  expect(navDateAtPosition(80,first,last,points)).toBe("2026-11-27");
  expect(navDateAtPosition(180,first,last,points)).toBeNull();
  expect(navDateAtPosition(280,first,last,points)).toBe("2026-11-29");
  expect(navDateAtPosition(279.6,first,last,points)).toBe("2026-11-29");
 });
 it("rejects out of bounds, invalid or collapsed axes",()=>{
  expect(navDateAtPosition(70,first,last,points)).toBeNull();
  expect(navDateAtPosition(290,first,last,points)).toBeNull();
  expect(navDateAtPosition(NaN,first,last,points)).toBeNull();
  expect(navDateAtPosition(80,first,{...last,x:80},points)).toBeNull();
 });
});
