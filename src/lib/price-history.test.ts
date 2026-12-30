import { describe, expect, it } from "vitest";
import { annualizedVolatilityPct, maxDrawdownPct, priceHistoryChartWindow, priceHistoryMetrics, relativePerformancePct, trailingPriceReturn, exactRelativePricePerformancePct } from "./price-history";
import type { TwPriceHistoryPoint } from "./price-history-data";

const points: TwPriceHistoryPoint[] = [
  ["2025-10-01", 100],
  ["2025-11-03", 110],
  ["2026-04-01", 120],
  ["2026-07-01", 90],
  ["2026-09-01", 115],
  ["2026-10-01", 125]
];

describe("Taiwan price-history analytics", () => {
  it("calculates trailing price returns from the nearest trading point on/after target date", () => {
    expect(trailingPriceReturn(points, 1)).toMatchObject({
      startDate: "2026-09-01",
      endDate: "2026-10-01",
      returnPct: (125 / 115 - 1) * 100
    });
    expect(trailingPriceReturn(points, 12)?.startDate).toBe("2025-10-01");
  });

  it("restricts a touch-selected chart to the actual inclusive price-return dates", () => {
    const window = trailingPriceReturn(points, 3)!;
    expect(window).toMatchObject({ startDate: "2026-07-01", endDate: "2026-10-01" });
    expect(priceHistoryChartWindow([...points].reverse(), window)).toEqual([
      ["2026-07-01", 90],
      ["2026-09-01", 115],
      ["2026-10-01", 125]
    ]);
    expect(priceHistoryChartWindow(points, null)).toEqual([]);
    expect(priceHistoryChartWindow(points, {
      startDate: "2026-10-01", endDate: "2026-09-01"
    })).toEqual([]);
    expect(priceHistoryChartWindow(points, {
      startDate: "2026-10-02", endDate: "2026-10-15"
    })).toEqual([]);
  });

  it("calculates max drawdown on raw official closing prices", () => {
    expect(maxDrawdownPct(points)).toBeCloseTo(-25);
  });

  it("requires enough daily observations for annualized volatility", () => {
    expect(annualizedVolatilityPct(points)).toBeNull();

    const dense: TwPriceHistoryPoint[] = Array.from({ length: 30 }, (_, index) => [
      `2026-09-${String(index + 1).padStart(2, "0")}`,
      100 + index + (index % 2 ? 1 : -1)
    ]);
    expect(annualizedVolatilityPct(dense)).not.toBeNull();
  });

  it("calculates relative performance on the same return basis", () => {
    expect(relativePerformancePct(10, 5)).toBeCloseTo((1.1 / 1.05 - 1) * 100);
    expect(relativePerformancePct(-5, -10)).toBeCloseTo((0.95 / 0.9 - 1) * 100);
    expect(relativePerformancePct(null, 5)).toBeNull();
    expect(relativePerformancePct(10, -100)).toBeNull();
  });

  it("returns a combined metrics object without inventing unavailable periods", () => {
    const metrics = priceHistoryMetrics(points);
    expect(metrics.firstDate).toBe("2025-10-01");
    expect(metrics.latestDate).toBe("2026-10-01");
    expect(metrics.oneMonth).not.toBeNull();
    expect(metrics.oneYear).not.toBeNull();
    expect(metrics.annualizedVolatilityPct).toBeNull();
  });
});

describe("trailing period coverage",()=>{
  it("does not label a newly listed 69-day security as 3, 6 or 12 month return",()=>{
    const short:TwPriceHistoryPoint[]=[["2026-10-13",10],["2026-11-21",8],["2026-12-21",7.4]];
    const metrics=priceHistoryMetrics(short);
    expect(metrics.oneMonth?.returnPct).toBeCloseTo(-7.5);
    expect([metrics.threeMonth,metrics.sixMonth,metrics.oneYear]).toEqual([null,null,null]);
  });
  it("allows ordinary non-trading target days when earlier observations confirm coverage",()=>{
    const data:TwPriceHistoryPoint[]=[["2026-08-28",100],["2026-09-01",101],["2026-11-30",110]];
    expect(trailingPriceReturn(data,3)?.startDate).toBe("2026-09-01");
  });
  it("rejects an unreasonably distant first available close after a target",()=>{
    const data:TwPriceHistoryPoint[]=[["2026-08-01",100],["2026-09-18",101],["2026-11-30",110]];
    expect(trailingPriceReturn(data,3)).toBeNull();
  });
});

describe("research price integrity",()=>{
  it("keeps raw 0050 split observations but suppresses return and risk across the unexplained discontinuity",()=>{
    const observations:TwPriceHistoryPoint[]=[
      ["2025-05-16",185],["2025-06-10",188.65],["2025-06-18",47.57],["2025-07-18",51]
    ];
    const m=priceHistoryMetrics(observations);
    expect(m.points).toEqual(observations);
    expect(m.extremeGapDates).toEqual(["2025-06-18"]);
    expect(m.oneMonth?.returnPct).toBeCloseTo((51/47.57-1)*100);
    expect(m.maxDrawdownPct).toBeNull();
    expect(m.annualizedVolatilityPct).toBeNull();
    const crossing=priceHistoryMetrics(observations.slice(0,3));
    expect(crossing.oneMonth).toBeNull();
  });
  it("does not choose the arbitrarily last close when same-date observations conflict",()=>{
    const m=priceHistoryMetrics([["2026-10-01",100],["2026-10-01",150],["2026-11-01",120]]);
    expect(m.conflictingDates).toEqual(["2026-10-01"]);
    expect(m.points).toEqual([["2026-11-01",120]]);
    expect(m.oneMonth).toBeNull();
    expect(m.maxDrawdownPct).toBeNull();
  });
  it("refuses shifted or conflicting benchmark endpoints instead of reporting mismatched periods",()=>{
    const period={startDate:"2026-10-01",endDate:"2026-11-02",returnPct:10};
    const bm={id:"TWSE:TAIEX-PRICE",returnType:"price_return",asOf:"2026-11-02",points:[{date:"2026-10-01",value:100},{date:"2026-11-02",value:105}]} as import("./benchmark").BenchmarkSeries;
    expect(exactRelativePricePerformancePct(period,bm)).toBeCloseTo((1.1/1.05-1)*100);
    expect(exactRelativePricePerformancePct(period,{...bm,points:[{date:"2026-10-02",value:100},{date:"2026-11-02",value:105}]})).toBeNull();
    expect(exactRelativePricePerformancePct(period,{...bm,points:[...bm.points,{date:"2026-10-01",value:90}]})).toBeNull();
  });
});
