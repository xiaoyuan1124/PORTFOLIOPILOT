import test from "node:test";
import assert from "node:assert/strict";
import {inspectPrefix} from "./probe-intraday-source.mjs";
const fields=["交易日期","商品代號","到期月份(週別)","成交時間","成交價格"];
test("CSV reports only known schema, not observations",()=>{const r=inspectPrefix(Buffer.from(fields.join(",")+"\n20261204,TX,202612,084500,42000\n"),true);assert.equal(r.status,"documented-header-present");assert.equal(r.format,"csv");assert.ok(!JSON.stringify(r).includes("42000"));});
test("complete JSON is schema checked, incomplete JSON is not",()=>{const b=Buffer.from(JSON.stringify([Object.fromEntries(fields.map(k=>[k,"sample"]))]));assert.equal(inspectPrefix(b,true).status,"documented-header-present");assert.equal(inspectPrefix(b,false).status,"prefix-only");});
test("HTML, archives and unknown schemas never confirm data",()=>{assert.equal(inspectPrefix(Buffer.from("<html>blocked</html>"),true).status,"not-a-data-payload");assert.equal(inspectPrefix(Buffer.from([0x50,0x4b]),false).status,"archive-needs-decoder");assert.equal(inspectPrefix(Buffer.from("date,price\n1,2"),true).status,"schema-unverified");});
