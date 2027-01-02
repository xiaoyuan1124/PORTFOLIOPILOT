import { describe, expect, it } from "vitest";
import { localDateKey } from "./calc";
import { exactTimeWeightedReturn, ledgerEconomicsSummary, netExternalContributions } from "./performance";
import {applyCashLinkedActivity} from "./cash-account";
import type { AppState, Holding } from "./types";
import { applyShareAdjustment, revertCorporateAction } from "./corporate-actions";
import { applySecurityAccountTransfer } from "./security-transfer";

function holding(patch: Partial<Holding> = {}): Holding {
  return {
    id: "h1",
    symbol: "2330",
    name: "台積電",
    market: "TW",
    type: "stock",
    quantity: 10,
    price: 1000,
    averageCost: 900,
    currency: "TWD",
    sector: "半導體",
    account: "券商A",
    priceSource: "TWSE",
    priceAsOf: "2026-09-30",
    ...patch
  };
}

function state(baseHolding = holding()): AppState {
  return {
    holdings: [baseHolding],
    etfCompositions: [],
    journal: [],
    activities: [],
    snapshots: [],
    allocationTargets: [],
    usdTwd: 31.8,
    dataMode: "personal"
  };
}

describe("corporate share adjustments", () => {
  it("rejects historical share adjustments before mutating current holdings", () => {
    const base = state();
    expect(() => applyShareAdjustment(base, {
      id: "historical-split",
      date: "2000-01-01",
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    })).toThrow(/歷史 corporate action 不可重播/);

    expect(base.holdings).toEqual([holding()]);
    expect(base.activities).toEqual([]);
  });

  it("applies a 2-for-1 split while preserving total cost basis", () => {
    const next = applyShareAdjustment(state(), {
      id: "split",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: "1拆2"
    });

    const after = next.holdings[0]!;
    expect(after.quantity).toBe(20);
    expect(after.averageCost).toBe(450);
    expect(after.quantity * after.averageCost).toBeCloseTo(9000, 8);
    expect(after.price).toBe(1000);
    expect(after.priceSource).toBe("manual");
    expect(next.activities[0]).toMatchObject({
      type: "corporate_action",
      amount: 0,
      symbol: "2330",
      inventoryImpact: {
        kind: "corporate_action",
        action: "share_adjustment",
        ratio: 2
      }
    });
  });

  it("applies a reverse split and preserves total cost basis", () => {
    const next = applyShareAdjustment(state(), {
      id: "reverse",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 0.2,
      postActionPrice: 1000,
      note: "5併1"
    });

    expect(next.holdings[0]?.quantity).toBe(2);
    expect(next.holdings[0]?.averageCost).toBe(4500);
    expect(next.holdings[0]!.quantity * next.holdings[0]!.averageCost).toBeCloseTo(9000, 8);
  });

  it("supports proportional stock-dividend style share increases", () => {
    const next = applyShareAdjustment(state(), {
      id: "stock-dividend",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 1.1,
      postActionPrice: 1000,
      note: "股數增加10%"
    });

    expect(next.holdings[0]?.quantity).toBeCloseTo(11, 8);
    expect(next.holdings[0]?.averageCost).toBeCloseTo(900 / 1.1, 8);
  });

  it("rejects zero, negative and no-op ratios", () => {
    expect(() => applyShareAdjustment(state(), {
      id: "bad",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 0,
      postActionPrice: 1000,
      note: ""
    })).toThrow(/必須大於 0/);

    expect(() => applyShareAdjustment(state(), {
      id: "noop",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 1,
      postActionPrice: 1000,
      note: ""
    })).toThrow(/不可為 1/);
  });

  it("reverts the latest share adjustment exactly", () => {
    const adjusted = applyShareAdjustment(state(), {
      id: "split",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });
    const reverted = revertCorporateAction(adjusted, "split");

    expect(reverted.holdings).toEqual([holding()]);
    expect(reverted.activities).toHaveLength(0);
  });

  it("rejects rollback after later inventory-linked activity", () => {
    const adjusted = applyShareAdjustment(state(), {
      id: "a",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });

    const withLater = {
      ...adjusted,
      activities: [
        ...adjusted.activities,
        {
          id: "z",
          date: localDateKey(),
          type: "buy" as const,
          symbol: "2330",
          amount: 1000,
          currency: "TWD" as const,
          fxRate: 1,
          quantity: 1,
          price: 1000,
          note: "",
          account: "券商A",
          inventoryImpact: {
            kind: "trade" as const,
            holdingId: "h1",
            before: adjusted.holdings[0]!,
            after: { ...adjusted.holdings[0]!, quantity: adjusted.holdings[0]!.quantity + 1 },
            fee: 0,
            tax: 0,
            realizedPnl: 0,
            method: "average_cost" as const
          }
        }
      ]
    };

    expect(() => revertCorporateAction(withLater, "a")).toThrow(/最新一筆/);
  });

  it("uses recorded order instead of lexicographic IDs for same-day rollback safety", () => {
    const first = applyShareAdjustment(state(), {
      id: "activity-2026-09-30-9",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });
    const second = applyShareAdjustment(first, {
      id: "activity-2026-09-30-10",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });
    const third = applyShareAdjustment(second, {
      id: "activity-2026-09-30-11",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 0.5,
      postActionPrice: 1000,
      note: ""
    });

    // The two later adjustments net back to the first adjustment's snapshot.
    // A lexicographic ID comparison would mis-order "-10"/"-11" before "-9"
    // and could otherwise allow an unsafe rollback.
    expect(third.holdings[0]).toEqual(first.holdings[0]);
    expect(() => revertCorporateAction(third, "activity-2026-09-30-9")).toThrow(/最新一筆/);
  });

  it("rejects rollback after manual holding drift", () => {
    const adjusted = applyShareAdjustment(state(), {
      id: "split",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });
    const drifted = {
      ...adjusted,
      holdings: [{ ...adjusted.holdings[0]!, price: 999 }]
    };

    expect(() => revertCorporateAction(drifted, "split")).toThrow(/無法安全回滾/);
  });
  it("rejects corporate-action rollback after a later security transfer touched the holding", () => {
    const adjusted = applyShareAdjustment(state(), {
      id: "activity-1",
      date: localDateKey(),
      holdingId: "h1",
      ratio: 2,
      postActionPrice: 1000,
      note: ""
    });
    const transferred = applySecurityAccountTransfer(adjusted, {
      id: "activity-2",
      date: localDateKey(),
      sourceHoldingId: "h1",
      destinationAccount: "券商B",
      quantity: 1,
      note: ""
    });

    expect(() => revertCorporateAction(transferred, "activity-1")).toThrow(/持股連動事件/);
  });

});

describe("share adjustment valuation credibility", () => {
  it("does not double assets when a 2-for-1 split replaces a pre-split quote", () => {
    const base = state(holding({price:1000, priceAsOf:"2026-09-30"}));
    const after = applyShareAdjustment(base, {id:"split",date:localDateKey(),holdingId:"h1",ratio:2,postActionPrice:500,note:"券商確認拆分後報價"});
    expect(after.holdings[0]!.quantity * after.holdings[0]!.price).toBe(10000);
    expect(after.holdings[0]!.quantity * after.holdings[0]!.averageCost).toBe(9000);
    expect(after.holdings[0]!.priceSource).toBe("manual");
    expect(after.holdings[0]!.priceAsOf).toBeUndefined();
    expect(netExternalContributions(after.activities)).toBe(0);
    expect(exactTimeWeightedReturn({...after,snapshots:[{date:"2026-09-30",total:10000,cost:9000,gain:1000,usdTwd:1}]}, localDateKey()).value).toBeCloseTo(0,10);
    expect(revertCorporateAction(after,"split").holdings).toEqual(base.holdings);
  });
  it("does not shrink assets on a reverse split with a confirmed adjusted mark", () => {
    const after = applyShareAdjustment(state(), {id:"reverse",date:localDateKey(),holdingId:"h1",ratio:0.2,postActionPrice:5000,note:"券商確認併股後報價"});
    expect(after.holdings[0]!.quantity * after.holdings[0]!.price).toBe(10000);
    expect(after.holdings[0]!.quantity * after.holdings[0]!.averageCost).toBe(9000);
  });
  it("requires a valid explicitly confirmed post-action price", () => {
    for (const postActionPrice of [0,-1,Infinity,NaN]) {
      expect(() => applyShareAdjustment(state(),{id:"bad",date:localDateKey(),holdingId:"h1",ratio:2,postActionPrice,note:""})).toThrow(/調整後市價/);
    }
  });
  it("keeps the current official source only when the explicitly confirmed price equals today's quote", () => {
    const base = state(holding({price:500,priceAsOf:localDateKey()}));
    const after = applyShareAdjustment(base,{id:"verified",date:localDateKey(),holdingId:"h1",ratio:2,postActionPrice:500,note:"已核對今日拆股後官方收盤"});
    expect(after.holdings[0]).toMatchObject({price:500,priceSource:"TWSE",priceAsOf:localDateKey()});
    const changed = applyShareAdjustment(base,{id:"different",date:localDateKey(),holdingId:"h1",ratio:2,postActionPrice:510,note:"已核對券商價格"});
    expect(changed.holdings[0]).toMatchObject({price:510,priceSource:"manual"});
    expect(changed.holdings[0]!.priceAsOf).toBeUndefined();
  });
});

it("counts received cash dividend once, fees once, and neither as external contributions", () => {
  const opening=state(holding({price:95,quantity:10,averageCost:90}));
  opening.holdings.push({id:"cash",name:"現金",symbol:"CASH-TWD",market:"TW",type:"cash",currency:"TWD",quantity:1,price:100,averageCost:100,sector:"現金"});
  opening.snapshots=[{date:"2026-09-30",total:1100,cost:1000,gain:100,usdTwd:1}];
  const today=localDateKey();
  const dividend=applyCashLinkedActivity(opening,{id:"dividend",date:today,type:"dividend",cashHoldingId:"cash",amount:50,fxRate:1,symbol:"2330",note:"實際收到股息"});
  const paid=applyCashLinkedActivity(dividend,{id:"fee",date:today,type:"fee",cashHoldingId:"cash",amount:10,fxRate:1,symbol:"",note:"實際支付費用"});
  expect(paid.holdings.find(h=>h.id==="cash")!.price).toBe(140);
  expect(netExternalContributions(paid.activities)).toBe(0);
  expect(ledgerEconomicsSummary(paid.activities)).toMatchObject({dividendsTwd:50,standaloneFeesTwd:10,incomeAfterStandaloneFeesTwd:40});
  expect(exactTimeWeightedReturn(paid,today).value).toBeCloseTo(-10/1100,10);
});
