import {describe,expect,it} from "vitest";
import {issuerObservations,issuerObservationFor,validateIssuerObservation} from "./issuer-etf-observations";
describe("dated partial issuer observations",()=>{
 it("preserves actual QQQM published partial weights without normalizing",()=>{
  const result=issuerObservationFor("US:QQQM","2026-12-05")!;
  expect(result.kind).toBe("partial_assets");
  expect(result.asOf).toBe("2026-11-24");
  expect(result.reportedTotal).toBe(105);
  expect(result.rows).toHaveLength(10);
  expect(result.observedWeightPct).toBeCloseTo(46.32);
  expect(result.unshownWeightPct).toBeCloseTo(53.68);
 });
 it("keeps rebalance reference apart from real holdings and leaves ticker unknown",()=>{
  const result=issuerObservationFor("TW:009827","2026-12-05")!;
  expect(result.kind).toBe("rebalance_reference");
  expect(result.observedWeightPct).toBeCloseTo(64.89);
  expect(result.rows.every(row=>row.symbol===undefined)).toBe(true);
  expect(issuerObservationFor("US:VOO","2026-12-05")).toBeNull();
 });
 it("rejects future review, invalid dates, repeated rows and invalid weights",()=>{
  const source=issuerObservations[0]!;
  expect(issuerObservationFor("US:QQQM","2026-12-04")).toBeNull();
  expect(validateIssuerObservation({...source,asOf:"2026-11-31"},"2026-12-05")).toBeNull();
  expect(validateIssuerObservation({...source,rows:[source.rows[0]!,source.rows[0]!]},"2026-12-05")).toBeNull();
  expect(validateIssuerObservation({...source,rows:[{name:"A",weightPct:70},{name:"B",weightPct:40}]},"2026-12-05")).toBeNull();
 });
});
