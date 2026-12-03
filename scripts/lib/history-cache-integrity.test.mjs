import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHistoryJson, assertHistoryBucket, historyCalendar } from "./history-cache-integrity.mjs";

test("optional missing cache is distinct from broken or unreadable cache", async () => {
  const dir = await mkdtemp(join(tmpdir(), "history-cache-"));
  try {
    const path = join(dir, "bucket.json");
    assert.equal(await readHistoryJson(path, { optional: true }), null);
    await assert.rejects(readHistoryJson(path), /Cannot read history cache/);
    await writeFile(path, '{"securities":');
    await assert.rejects(readHistoryJson(path, { optional: true }), /Cannot read history cache/);
    await writeFile(path, '{"securities":{}}');
    assert.deepEqual(await readHistoryJson(path), { securities: {} });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("valid bucket identity and point data are retained unchanged", () => {
  const bucket = { version: 1, market: "TWSE", prefix: "23",
    securities: { "2330": { points: [["2026-12-02", 100]], candles: [] } } };
  assert.equal(assertHistoryBucket(bucket, "TWSE", "23", "test"), bucket);
  assert.throws(() => assertHistoryBucket(bucket, "TPEx", "23", "test"), /identity/);
  assert.throws(() => assertHistoryBucket(bucket, "TWSE", "24", "test"), /identity/);
  assert.throws(() => assertHistoryBucket({ ...bucket, securities: [] }, "TWSE", "23", "test"), /structure/);
  assert.throws(() => assertHistoryBucket(null, "TWSE", "23", "test"), /structure/);
});

test("malformed point data fails closed instead of dropping historical rows", () => {
  for (const points of [null, [["2026-12-02", 0]], [["2026-12-02", "100"]], [["bad", 100]], [["2026-12-02", NaN]]]) {
    const bucket = { version: 1, market: "TWSE", prefix: "23", securities: { "2330": { points } } };
    assert.throws(() => assertHistoryBucket(bucket, "TWSE", "23", "test"), /Invalid history series/);
  }
});

test("published and newly accepted market sessions survive incomplete benchmark cache", () => {
  assert.deepEqual(historyCalendar(
    ["2026-11-30", "2026-11-27", "2026-12-04"],
    new Set(["2026-12-02", "2026-11-30", "invalid"]),
    ["2026-12-01", "2026-12-02"],
    "2026-11-30", "2026-12-02"
  ), ["2026-11-30", "2026-12-01", "2026-12-02"]);
});

test("conflicting same-session prices and misplaced symbols cannot be silently rewritten", () => {
  const bucket = {version: 1, market: "TWSE", prefix: "23", securities: {
    "2330": {points: [["2026-12-02", 100], ["2026-12-02", 101]]}
  }};
  assert.throws(() => assertHistoryBucket(bucket, "TWSE", "23", "test"), /Conflicting historical close/);
  assert.throws(() => assertHistoryBucket({...bucket, securities: {"2454": {points: [["2026-12-02", 100]]}}}, "TWSE", "23", "test"), /Invalid history series/);
  assert.throws(() => assertHistoryBucket({...bucket, securities: {"2330": {points: [["2026-02-30", 100]]}}}, "TWSE", "23", "test"), /Invalid history series/);
});
