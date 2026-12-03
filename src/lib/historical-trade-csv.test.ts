import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import type { AppState } from "./types";
import {
  historicalTradeCsvBatches,
  historicalTradeCsvBatchToCsv,
  historicalTradeCsvTemplate,
  importHistoricalTradeCsv,
  latestHistoricalTradeCsvBatch,
  parseHistoricalTradeCsv,
  previewHistoricalTradeCsv,
  undoHistoricalTradeCsvBatch
} from "./historical-trade-csv";

function state(): AppState {
  return {
    holdings: [{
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
      account: "券商A"
    }],
    etfCompositions: [],
    journal: [],
    activities: [],
    snapshots: [],
    allocationTargets: [],
    usdTwd: 31.8,
    dataMode: "personal"
  };
}

describe("historical trade CSV adapter", () => {
  it("maps common Chinese headers and ROC dates without changing current holdings", () => {
    const csv = [
      "成交日期,買賣別,證券代號,成交股數,成交價,手續費,交易稅",
      "109/01/02,現股買進,2330,2,500,10,0",
      "109/02/03,現股賣出,2330,1,600,5,2"
    ].join("\n");

    const result = importHistoricalTradeCsv(state(), csv, "券商A", "TW");

    expect(result.importedCount).toBe(2);
    expect(result.state.holdings).toEqual(state().holdings);
    expect(result.state.activities[0]).toMatchObject({
      date: "2020-01-02",
      type: "buy",
      symbol: "2330",
      amount: 1010,
      currency: "TWD",
      fxRate: 1,
      historicalTrade: {
        mode: "ledger_only",
        market: "TW",
        fee: 10,
        tax: 0,
        importSource: "csv"
      }
    });
    expect(result.state.activities[1]).toMatchObject({
      date: "2020-02-03",
      type: "sell",
      amount: 593
    });
    expect(result.state.activities.every((item) => item.inventoryImpact === undefined)).toBe(true);
    expect(result.state.activities.every((item) => item.cashImpact === undefined)).toBe(true);
  });

  it("supports compact ROC dates, datetimes and hyphenated US tickers", () => {
    const tw = parseHistoricalTradeCsv([
      "日期,買賣,代號,股數,成交價,手續費,交易稅",
      "1090102,買進,2330,1,100,1,0"
    ].join("\n"), "台股券商", "TW");
    expect(tw[0]?.date).toBe("2020-01-02");

    const us = parseHistoricalTradeCsv([
      "date,type,market,symbol,quantity,price,fee,tax,fxRate,account",
      "2020-01-03 09:30:00,buy,US,BRK-B,1,200,1,0,30,US Broker"
    ].join("\n"), "", null);
    expect(us[0]).toMatchObject({ date: "2020-01-03", symbol: "BRK-B" });
  });

  it("supports English US rows, row accounts and explicit historical FX", () => {
    const rows = parseHistoricalTradeCsv([
      "date,side,ticker,qty,price,commission,tax,currency,fxRate,account,tradeId",
      "2020-03-04,SELL,QQQM,2,100,1,2,USD,29.5,US Broker,T-100"
    ].join("\n"), "", null);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      date: "2020-03-04",
      type: "sell",
      market: "US",
      symbol: "QQQM",
      account: "US Broker",
      quantity: 2,
      price: 100,
      fee: 1,
      tax: 2,
      fxRate: 29.5
    });
    expect(rows[0]?.importFingerprint).toMatch(/^csv-id-/);
  });

  it("uses explicit row market over the fallback and rejects market/currency conflicts", () => {
    const rows = parseHistoricalTradeCsv([
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,匯率,帳戶",
      "2020/01/02,買進,美股,QQQM,1,100,1,0,30,美股券商"
    ].join("\n"), "", "TW");
    expect(rows[0]?.market).toBe("US");

    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,市場,幣別,代號,股數,成交價,手續費,交易稅,匯率,帳戶",
      "2020/01/02,買進,台股,USD,2330,1,100,1,0,30,券商"
    ].join("\n"), "", null)).toThrow(/市場與幣別互相矛盾/);
  });

  it("requires explicit fee and tax columns instead of guessing missing costs", () => {
    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,代號,股數,成交價",
      "2020/01/02,買進,2330,1,100"
    ].join("\n"), "券商", "TW")).toThrow(/手續費/);

    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,代號,股數,成交價,手續費",
      "2020/01/02,買進,2330,1,100,1"
    ].join("\n"), "券商", "TW")).toThrow(/交易稅/);
  });

  it("requires explicit historical FX for US rows", () => {
    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,帳戶",
      "2020/01/02,買進,US,QQQM,1,100,1,0,美股券商"
    ].join("\n"), "", null)).toThrow(/USD\/TWD 匯率/);
  });

  it("requires a row account or explicit fallback account", () => {
    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅",
      "2020/01/02,買進,TW,2330,1,100,1,0"
    ].join("\n"), "", null)).toThrow(/沒有帳戶/);
  });

  it("allows identical rows without trade IDs but gives each occurrence a stable unique fingerprint", () => {
    const csv = [
      "日期,買賣,代號,股數,成交價,手續費,交易稅",
      "2020/01/02,買進,2330,1,100,1,0",
      "2020/01/02,買進,2330,1,100,1,0"
    ].join("\n");
    const rows = parseHistoricalTradeCsv(csv, "券商", "TW");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.importFingerprint).not.toBe(rows[1]?.importFingerprint);

    const rowsAgain = parseHistoricalTradeCsv(csv, "券商", "TW");
    expect(rowsAgain.map((row) => row.importFingerprint)).toEqual(rows.map((row) => row.importFingerprint));
  });

  it("rejects repeated broker transaction IDs inside one file", () => {
    expect(() => parseHistoricalTradeCsv([
      "日期,買賣,代號,股數,成交價,手續費,交易稅,成交序號",
      "2020/01/02,買進,2330,1,100,1,0,A001",
      "2020/01/03,賣出,2330,1,110,1,1,A001"
    ].join("\n"), "券商", "TW")).toThrow(/成交序號重複/);
  });

  it("rejects re-importing the same file instead of duplicating history", () => {
    const csv = [
      "日期,買賣,代號,股數,成交價,手續費,交易稅,成交序號",
      "2020/01/02,買進,2330,1,100,1,0,A001"
    ].join("\n");
    const first = importHistoricalTradeCsv(state(), csv, "券商", "TW");
    expect(() => importHistoricalTradeCsv(first.state, csv, "券商", "TW")).toThrow(/已經匯入過/);
  });

  it("fails the whole batch when a later row is invalid", () => {
    const base = state();
    const csv = [
      "日期,買賣,代號,股數,成交價,手續費,交易稅",
      "2020/01/02,買進,2330,1,100,1,0",
      "2020/01/03,買進,2330,0,100,1,0"
    ].join("\n");

    expect(() => importHistoricalTradeCsv(base, csv, "券商", "TW")).toThrow(/成交股數/);
    expect(base.activities).toEqual([]);
    expect(base.holdings[0]?.quantity).toBe(10);
  });

  it("keeps current or future trades out of ledger-only CSV backfill", () => {
    expect(() => importHistoricalTradeCsv(state(), [
      "日期,買賣,代號,股數,成交價,手續費,交易稅",
      "2099/01/01,買進,2330,1,100,1,0"
    ].join("\n"), "券商", "TW")).toThrow(/今天以前/);
  });

  it("previews a fully validated batch without mutating state", () => {
    const base = state();
    const csv = [
      "date,type,market,symbol,quantity,price,fee,tax,fxRate,account,tradeId",
      "2020-01-02,buy,TW,2330,2,500,10,3,1,台股券商,TW-1",
      "2020-02-03,sell,US,QQQM,1,100,2,1,30,美股券商,US-1"
    ].join("\n");

    const preview = previewHistoricalTradeCsv(base, csv, "", null);

    expect(base.activities).toEqual([]);
    expect(base.holdings[0]?.quantity).toBe(10);
    expect(preview.importBatchId).toMatch(/^csv-batch-/);
    expect(preview).toMatchObject({
      importedCount: 2,
      buyCount: 1,
      sellCount: 1,
      twCount: 1,
      usCount: 1,
      firstDate: "2020-01-02",
      lastDate: "2020-02-03",
      accounts: ["台股券商", "美股券商"],
      feesTwd: 70,
      taxesTwd: 33
    });
    expect(preview.sampleRows).toHaveLength(2);
    expect(preview.sampleRows[1]).toMatchObject({
      market: "US",
      symbol: "QQQM",
      fxRate: 30
    });
  });

  it("preserves only the source filename while keeping fingerprint and batch identity content-based", () => {
    const csv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,帳戶,成交序號",
      "2020/01/02,買進,TW,2330,1,100,1,0,券商,A001"
    ].join("\n");

    const first = parseHistoricalTradeCsv(csv, "", null, "C:\\Users\\user\\Downloads\\broker-history.csv");
    const renamed = parseHistoricalTradeCsv(csv, "", null, "renamed.csv");

    expect(first[0]?.importFileName).toBe("broker-history.csv");
    expect(renamed[0]?.importFileName).toBe("renamed.csv");
    expect(first[0]?.importFingerprint).toBe(renamed[0]?.importFingerprint);
    expect(first[0]?.importBatchId).toBe(renamed[0]?.importBatchId);

    const preview = previewHistoricalTradeCsv(state(), csv, "", null, "/tmp/broker-history.csv");
    expect(preview.sourceFileName).toBe("broker-history.csv");

    const imported = importHistoricalTradeCsv(state(), csv, "", null, "broker-history.csv");
    expect(imported.sourceFileName).toBe("broker-history.csv");
    expect(imported.state.activities[0]?.historicalTrade?.importFileName).toBe("broker-history.csv");
    expect(historicalTradeCsvBatches(imported.state)[0]?.sourceFileNames).toEqual(["broker-history.csv"]);
  });

  it("uses the same duplicate guard during preview as the real import", () => {
    const csv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,帳戶,成交序號",
      "2020/01/02,買進,TW,2330,1,100,1,0,券商,A001"
    ].join("\n");
    const imported = importHistoricalTradeCsv(state(), csv, "", null);

    expect(() => previewHistoricalTradeCsv(imported.state, csv, "", null)).toThrow(/已經匯入過/);
  });

  it("assigns one stable batch ID to every row and can undo only that batch", () => {
    const firstCsv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,帳戶,成交序號",
      "2020/01/02,買進,TW,2330,1,100,1,0,台股券商,A001",
      "2020/01/03,賣出,TW,2330,1,110,1,1,台股券商,A002"
    ].join("\n");
    const secondCsv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,匯率,帳戶,成交序號",
      "2020/02/02,買進,US,QQQM,1,200,2,0,30,美股券商,B001"
    ].join("\n");

    const firstRows = parseHistoricalTradeCsv(firstCsv, "", null);
    expect(firstRows[0]?.importBatchId).toMatch(/^csv-batch-/);
    expect(new Set(firstRows.map((row) => row.importBatchId)).size).toBe(1);
    expect(parseHistoricalTradeCsv(firstCsv, "", null).map((row) => row.importBatchId))
      .toEqual(firstRows.map((row) => row.importBatchId));

    const base = state();
    const first = importHistoricalTradeCsv(base, firstCsv, "", null);
    const second = importHistoricalTradeCsv(first.state, secondCsv, "", null);
    const latest = latestHistoricalTradeCsvBatch(second.state);

    expect(second.state.holdings).toEqual(base.holdings);
    expect(latest).toMatchObject({
      importBatchId: second.importBatchId,
      remainingCount: 1,
      firstDate: "2020-02-02",
      lastDate: "2020-02-02",
      accounts: ["美股券商"]
    });

    const undoneSecond = undoHistoricalTradeCsvBatch(second.state, second.importBatchId);
    expect(undoneSecond.activities).toHaveLength(2);
    expect(undoneSecond.activities.every((activity) =>
      activity.historicalTrade?.importBatchId === first.importBatchId
    )).toBe(true);
    expect(undoneSecond.holdings).toEqual(base.holdings);

    const undoneFirst = undoHistoricalTradeCsvBatch(undoneSecond, first.importBatchId);
    expect(undoneFirst.activities).toEqual([]);
    expect(undoneFirst.holdings).toEqual(base.holdings);
    expect(() => undoHistoricalTradeCsvBatch(undoneFirst, first.importBatchId)).toThrow(/已不存在/);
  });

  it("lists every reversible batch newest-first with remaining rows and cost summaries", () => {
    const firstCsv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,帳戶,成交序號",
      "2020/01/02,買進,TW,2330,1,100,10,3,台股券商,A001",
      "2020/01/03,賣出,TW,2330,1,110,5,2,台股券商,A002"
    ].join("\n");
    const secondCsv = [
      "日期,買賣,市場,代號,股數,成交價,手續費,交易稅,匯率,帳戶,成交序號",
      "2019/12/01,買進,US,QQQM,1,200,2,1,30,美股券商,B001"
    ].join("\n");

    const first = importHistoricalTradeCsv(state(), firstCsv, "", null);
    const second = importHistoricalTradeCsv(first.state, secondCsv, "", null);
    const batches = historicalTradeCsvBatches(second.state);

    expect(batches).toHaveLength(2);
    expect(batches[0]).toMatchObject({
      importBatchId: second.importBatchId,
      remainingCount: 1,
      buyCount: 1,
      sellCount: 0,
      twCount: 0,
      usCount: 1,
      firstDate: "2019-12-01",
      lastDate: "2019-12-01",
      accounts: ["美股券商"],
      feesTwd: 60,
      taxesTwd: 30
    });
    expect(batches[1]).toMatchObject({
      importBatchId: first.importBatchId,
      remainingCount: 2,
      buyCount: 1,
      sellCount: 1,
      twCount: 2,
      usCount: 0,
      firstDate: "2020-01-02",
      lastDate: "2020-01-03",
      accounts: ["台股券商"],
      feesTwd: 15,
      taxesTwd: 5
    });

    // Historical date does not decide "newest"; actual append/import order does.
    expect(batches[0]?.firstDate).toBe("2019-12-01");

    const partiallyDeleted = {
      ...second.state,
      activities: second.state.activities.filter(
        (activity) => activity.id !== first.state.activities[0]?.id
      )
    };
    const afterPartialDelete = historicalTradeCsvBatches(partiallyDeleted);
    expect(afterPartialDelete[1]).toMatchObject({
      importBatchId: first.importBatchId,
      remainingCount: 1,
      buyCount: 0,
      sellCount: 1,
      feesTwd: 5,
      taxesTwd: 2
    });
  });

  it("exports one exact batch as a normalized audit CSV that cannot be re-imported", () => {
    const csv = [
      "date,type,market,symbol,quantity,price,fee,tax,fxRate,account,tradeId",
      "2020-01-02,buy,TW,2330,2,500,10,3,1,台股券商,TW-1",
      "2020-02-03,sell,US,QQQM,1,100,2,1,30,美股券商,US-1"
    ].join("\n");

    const imported = importHistoricalTradeCsv(
      state(),
      csv,
      "",
      null,
      "broker-history.csv"
    );
    const baseHoldings = imported.state.holdings;
    const fullAudit = Papa.parse<Record<string, string>>(
      historicalTradeCsvBatchToCsv(imported.state, imported.importBatchId),
      { header: true, skipEmptyLines: true }
    );
    expect(fullAudit.data.map((row) => row.date)).toEqual(["2020-01-02", "2020-02-03"]);

    // Simulate a row having been individually deleted: audit export must reflect
    // the batch that still exists, in original activity order.
    const remainingState = {
      ...imported.state,
      activities: imported.state.activities.slice(1)
    };
    const auditCsv = historicalTradeCsvBatchToCsv(remainingState, imported.importBatchId);
    const parsed = Papa.parse<Record<string, string>>(auditCsv, {
      header: true,
      skipEmptyLines: true
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toHaveLength(1);
    expect(parsed.data[0]).toMatchObject({
      portfolioPilotAudit: "V0.71",
      sourceFileName: "broker-history.csv",
      importBatchId: imported.importBatchId,
      date: "2020-02-03",
      type: "sell",
      market: "US",
      currency: "USD",
      symbol: "QQQM",
      quantity: "1",
      price: "100",
      fee: "2",
      tax: "1",
      fxRate: "30",
      amount: "97",
      account: "美股券商"
    });
    expect(parsed.data[0]?.importFingerprint).toMatch(/^csv-id-/);
    expect(remainingState.holdings).toEqual(baseHoldings);

    expect(() => parseHistoricalTradeCsv(
      auditCsv,
      "",
      null,
      "portfoliopilot-audit.csv"
    )).toThrow(/稽核匯出 CSV.*不可重新匯入/);

    expect(() => historicalTradeCsvBatchToCsv(
      remainingState,
      "csv-batch-does-not-exist"
    )).toThrow(/已不存在/);
  });

  it("provides a template that parses as both TW and US history", () => {
    const rows = parseHistoricalTradeCsv(historicalTradeCsvTemplate(), "預設帳戶", null);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.market)).toEqual(["TW", "US"]);
  });
});

describe("CSV cross-source overlap safety",()=>{
 const header="date,type,market,symbol,quantity,price,fee,tax,account,tradeId";
 const csv=(id:string,fee=1)=>header+"\n2020-01-02,buy,TW,2330,1,100,"+fee+",0,券商A,"+id;
 it("blocks matching manual and legacy trades even if fee or source differs",()=>{
   const original=importHistoricalTradeCsv(state(),csv("A1"),"",null).state;
   const existing=original.activities[0]!;
   for(const historicalTrade of [undefined,{mode:"ledger_only" as const,market:"TW" as const,fee:1,tax:0}]){
     const base={...original,activities:[{...existing,id:"manual",historicalTrade}]};
     const before=JSON.stringify(base);
     expect(()=>previewHistoricalTradeCsv(base,csv("A2",2),"",null)).toThrow(/疑似重複成交/);
     expect(()=>importHistoricalTradeCsv(base,csv("A2",2),"",null)).toThrow(/疑似重複成交/);
     expect(JSON.stringify(base)).toBe(before);
   }
 });
 it("permits genuinely distinct explicit IDs but blocks unidentified overlap",()=>{
   const first=importHistoricalTradeCsv(state(),csv("A1"),"",null).state;
   expect(importHistoricalTradeCsv(first,csv("A2"),"",null).state.activities).toHaveLength(2);
   expect(()=>previewHistoricalTradeCsv(first,csv(""),"",null)).toThrow(/疑似重複成交/);
 });
 it("keeps distinct accounts separate",()=>{
   const first=importHistoricalTradeCsv(state(),csv("A1"),"",null).state;
   expect(importHistoricalTradeCsv(first,csv("A1").replace("券商A","券商B"),"",null).state.activities).toHaveLength(2);
 });
 it("rejects ambiguous columns, malformed comma grouping and fractional Taiwan shares",()=>{
   expect(()=>parseHistoricalTradeCsv("date,type,market,symbol,quantity,price,fee,tax,account,成交價\n2020-01-02,buy,TW,2330,1,100,1,0,券商A,999","",null)).toThrow(/重複/);
   expect(()=>parseHistoricalTradeCsv(csv("A1").replace(",1,100,",',1,"1,00",'),"",null)).toThrow(/數字格式/);
   expect(()=>parseHistoricalTradeCsv(csv("A1").replace(",1,100,",",1.5,100,"),"",null)).toThrow(/正整數/);
 });
});

it("compares file net shares and current inventory without changing current positions",()=>{
 const csv=["date,type,market,symbol,quantity,price,fee,tax,account","2020-01-02,buy,TW,2330,12,100,1,0,券商A","2020-01-03,sell,TW,2330,3,120,1,1,券商A"].join("\n");
 const base=state(),before=JSON.stringify(base);
 expect(previewHistoricalTradeCsv(base,csv,"",null).positionRows).toEqual([{market:"TW",symbol:"2330",account:"券商A",netQuantity:9,currentQuantity:10,buyQuantity:12,sellQuantity:3}]);
 expect(JSON.stringify(base)).toBe(before);
});
