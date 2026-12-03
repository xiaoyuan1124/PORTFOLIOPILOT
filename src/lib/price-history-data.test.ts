import { afterEach, describe, expect, it, vi } from "vitest";

function indexPayload(generatedAt: string) {
  return {
    version: 1,
    universeVersion: 2,
    generatedAt,
    calendarDays: 400,
    startDate: "2025-08-27",
    endDate: "2026-10-01",
    targetEndDate: "2026-10-01",
    markets: {
      TWSE: { symbols: 1, points: 1, buckets: 1 },
      TPEx: { symbols: 0, points: 0, buckets: 0 }
    },
    failed: []
  };
}

function bucketPayload(generatedAt: string, close: number) {
  return {
    version: 1,
    generatedAt,
    market: "TWSE",
    prefix: "23",
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    securities: {
      "2330": {
        name: "台積電",
        points: [["2026-10-01", close]]
      }
    }
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("Taiwan price-history client cache", () => {
  it("invalidates an in-memory bucket when the published history generation changes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T00:00:00Z"));

    let generation = "generation-1";
    let close = 100;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes("/index.json")
        ? indexPayload(generation)
        : bucketPayload(generation, close);
      return { ok: true, headers: new Headers(), json: async () => payload } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const { loadTwPriceHistory } = await import("./price-history-data");

    const first = await loadTwPriceHistory("TWSE", "2330");
    expect(first.points.at(-1)?.[1]).toBe(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    close = 999;
    const cached = await loadTwPriceHistory("TWSE", "2330");
    expect(cached.points.at(-1)?.[1]).toBe(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    generation = "generation-2";
    close = 101;
    vi.setSystemTime(new Date("2026-10-01T00:01:01Z"));

    const refreshed = await loadTwPriceHistory("TWSE", "2330");
    expect(refreshed.points.at(-1)?.[1]).toBe(101);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("rejects a bucket returned for the wrong market and retries rather than caching it",async()=>{
    let wrong=true;
    vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>({ok:true,headers:new Headers(),json:async()=>String(input).includes("/index.json")?indexPayload("g"):{...bucketPayload("g",100),market:wrong?"TPEx":"TWSE"}} as Response)));
    const {loadTwPriceHistory}=await import("./price-history-data");
    await expect(loadTwPriceHistory("TWSE","2330")).rejects.toThrow("市場或分組");
    wrong=false;
    expect((await loadTwPriceHistory("TWSE","2330")).points[0]?.[1]).toBe(100);
  });
  it("rejects mixed-generation scan buckets",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,headers:new Headers(),json:async()=>bucketPayload("g2",100)} as Response)));
    const {loadDecisionHistoryGroup}=await import("./price-history-data");
    await expect(loadDecisionHistoryGroup([{market:"TWSE",code:"2330"}],indexPayload("g1") as Parameters<typeof loadDecisionHistoryGroup>[1])).rejects.toThrow("版本或市場");
  });
  it("throttles failed generation probes while still using the cached bucket offline", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T00:00:00Z"));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/index.json")) throw new Error("offline");
      return { ok: true, headers: new Headers(), json: async () => bucketPayload("cached-generation", 100) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const { loadTwPriceHistory } = await import("./price-history-data");

    const first = await loadTwPriceHistory("TWSE", "2330");
    const cached = await loadTwPriceHistory("TWSE", "2330");
    vi.setSystemTime(new Date("2026-10-01T00:00:59Z"));
    const stillThrottled = await loadTwPriceHistory("TWSE", "2330");

    expect(first.points.at(-1)?.[1]).toBe(100);
    expect(cached.points.at(-1)?.[1]).toBe(100);
    expect(stillThrottled.points.at(-1)?.[1]).toBe(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.setSystemTime(new Date("2026-10-01T00:01:01Z"));
    const retried = await loadTwPriceHistory("TWSE", "2330");

    expect(retried.points.at(-1)?.[1]).toBe(100);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

it("returns security-specific date range and rejects mixed-generation single-symbol buckets",async()=>{let old=true;vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>({ok:true,headers:new Headers(),json:async()=>String(input).includes("/index.json")?{...indexPayload("new"),tradingDates:["2026-09-30","2026-10-01"]}:{...bucketPayload(old?"old":"new",100),startDate:"2025-01-01",endDate:"2026-12-01"}} as Response)));const {loadTwPriceHistory}=await import("./price-history-data");await expect(loadTwPriceHistory("TWSE","2330")).rejects.toThrow("版本不一致");old=false;const result=await loadTwPriceHistory("TWSE","2330");expect(result.startDate).toBe("2026-10-01");expect(result.endDate).toBe("2026-10-01");expect(result.tradingDates).toEqual(["2026-09-30","2026-10-01"]);});

describe("shared history bucket generation",()=>{
 it("deduplicates group-first and legacy readers in one generation",async()=>{
  const fetchMock=vi.fn(async(input:RequestInfo|URL)=>({ok:true,headers:new Headers(),json:async()=>String(input).includes("/index.json")?indexPayload("g"):bucketPayload("g",100)} as Response));
  vi.stubGlobal("fetch",fetchMock);
  const {loadTwPriceHistoryIndex,loadDecisionHistoryGroup,loadTwPriceHistory}=await import("./price-history-data");
  const index=await loadTwPriceHistoryIndex();
  const [group,legacy]=await Promise.all([loadDecisionHistoryGroup([{market:"TWSE",code:"2330"}],index,undefined,true),loadTwPriceHistory("TWSE","2330")]);
  expect(group.get("TWSE:2330")?.points).toEqual(legacy.points);
  expect(fetchMock.mock.calls.filter(([url])=>!String(url).includes("/index.json"))).toHaveLength(1);
 });
 it("reuses a legacy-first bucket in the matching research generation",async()=>{
  const fetchMock=vi.fn(async(input:RequestInfo|URL)=>({ok:true,headers:new Headers(),json:async()=>String(input).includes("/index.json")?indexPayload("g"):bucketPayload("g",100)} as Response));
  vi.stubGlobal("fetch",fetchMock);
  const {loadTwPriceHistoryIndex,loadDecisionHistoryGroup,loadTwPriceHistory}=await import("./price-history-data");
  await loadTwPriceHistory("TWSE","2330");
  const index=await loadTwPriceHistoryIndex();
  expect((await loadDecisionHistoryGroup([{market:"TWSE",code:"2330"}],index,undefined,true)).get("TWSE:2330")?.points[0]?.[1]).toBe(100);
  expect(fetchMock.mock.calls.filter(([url])=>!String(url).includes("/index.json"))).toHaveLength(1);
 });
 it("never reuses unverified offline history after the first confirmed generation",async()=>{
  let offline=true;
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   if(String(input).includes("/index.json")){if(offline)throw Error("offline");return {ok:true,headers:new Headers(),json:async()=>indexPayload("new")} as Response;}
   return {ok:true,headers:new Headers(),json:async()=>bucketPayload(offline?"old":"new",offline?100:101)} as Response;
  }));
  const {loadTwPriceHistoryIndex,loadDecisionHistoryGroup,loadTwPriceHistory}=await import("./price-history-data");
  expect((await loadTwPriceHistory("TWSE","2330")).points[0]?.[1]).toBe(100);
  offline=false;
  const index=await loadTwPriceHistoryIndex();
  expect((await loadDecisionHistoryGroup([{market:"TWSE",code:"2330"}],index,undefined,true)).get("TWSE:2330")?.points[0]?.[1]).toBe(101);
  expect((await loadTwPriceHistory("TWSE","2330")).points[0]?.[1]).toBe(101);
 });
});
