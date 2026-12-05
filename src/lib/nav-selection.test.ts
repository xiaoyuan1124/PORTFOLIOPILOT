import {describe,expect,it} from "vitest";
import {navDateFromChartLabel,navSelectionIndex,navSnapshotLabel} from "./nav-selection";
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
