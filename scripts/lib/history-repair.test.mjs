import {test} from "vitest";import assert from "node:assert/strict";import {historyRepairDates,historyExtensionDates,planHistoryBackfill} from "./history-repair.mjs";
test("detects internal gaps and missing candles, not prelisting or later dates",()=>{const days=["2026-11-23","2026-11-24","2026-11-25","2026-11-26","2026-11-27"];const b={securities:{x:{points:[[days[1],10],[days[3],11]],candles:[[days[1],10,10,10,10,10]]}}};assert.deepEqual(historyRepairDates([b],days,days[0],days[4]),[days[2],days[3]]);assert.deepEqual(historyRepairDates([b],days,days[0],days[4],{[days[2]]:"later"},1),[days[3]]);});

test("extends only verified sessions with no observed market data",()=>{const days=["2025-01-02","2025-01-03","2025-01-06","2025-01-07"];const b={securities:{x:{points:[[days[2],10],[days[3],11]]}}};assert.deepEqual(historyExtensionDates([b],days,days[0],days[3],{},2),[days[1],days[0]]);assert.deepEqual(historyExtensionDates([b],days,days[0],days[3],{[days[1]]:"later"},1),[days[0]]);});

test("repairs market-specific absent days and prioritizes actual missing OHLCV over suspected suspensions",()=>{
 const dates=["2026-11-23","2026-11-24","2026-11-25","2026-11-26"];
 const candle=d=>[d,10,10,10,10,100];
 const b=[{market:"TWSE",securities:{a:{points:dates.map(d=>[d,10]),candles:[candle(dates[0]),candle(dates[3])]},b:{points:[[dates[0],10],[dates[3],10]],candles:[candle(dates[0]),candle(dates[3])]}}},{market:"TPEx",securities:{c:{points:[dates[0],dates[2],dates[3]].map(d=>[d,10]),candles:[dates[0],dates[2],dates[3]].map(candle)}}}];
 const result=planHistoryBackfill(b,dates,dates[0],dates[3],{},2);
 assert.deepEqual(result.extensionDates,[dates[1]]);assert.deepEqual(result.repairDates,[dates[2]]);assert.equal(result.summary.missingCandles,2);
});
test("rotates attempted dates instead of starving untouched sessions",()=>{const days=["2026-11-23","2026-11-24","2026-11-25"];const b=["TWSE","TPEx"].map(market=>({market,securities:{a:{points:days.map(d=>[d,10]),candles:[]}}}));assert.deepEqual(planHistoryBackfill(b,days,days[0],days[2],{[days[2]]:"2026-12-01"},1).repairDates,[days[1]]);});
