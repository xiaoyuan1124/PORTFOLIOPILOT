import {test} from "vitest";
import assert from "node:assert/strict";
import {inspectPrefix,csvFields,inspectCsvSample} from "./probe-intraday-source.mjs";
const fields=["交易日期","商品代號","到期月份(週別)","成交時間","成交價格"];
test("CSV reports only known schema, not observations",()=>{const r=inspectPrefix(Buffer.from(fields.join(",")+"\n20261204,TX,202612,084500,42000\n"),true);assert.equal(r.status,"documented-header-present");assert.equal(r.format,"csv");assert.ok(!JSON.stringify(r).includes("42000"));});
test("complete JSON is schema checked, incomplete JSON is not",()=>{const b=Buffer.from(JSON.stringify([Object.fromEntries(fields.map(k=>[k,"sample"]))]));assert.equal(inspectPrefix(b,true).status,"documented-header-present");assert.equal(inspectPrefix(b,false).status,"prefix-only");});
test("HTML, archives and unknown schemas never confirm data",()=>{assert.equal(inspectPrefix(Buffer.from("<html>blocked</html>"),true).status,"not-a-data-payload");assert.equal(inspectPrefix(Buffer.from([0x50,0x4b]),false).status,"archive-needs-decoder");assert.equal(inspectPrefix(Buffer.from("date,price\n1,2"),true).status,"schema-unverified");});

test("quoted CSV fields, escaped quotes and malformed fields",()=>{assert.deepEqual(csvFields('"a,b","c""d",e'),["a,b",'c"d',"e"]);assert.equal(csvFields('"unfinished'),null);assert.equal(csvFields('"a"x,b'),null);});
test("sample reports schema and coverage without publishing prices",()=>{const s=inspectCsvSample(fields.join(",")+"\n20261204,TX,202612,084500,42000\n20261204,TX,202612,150000,42001\n20261204,MTX,202612,084500,42002\n20261204,TX",false);assert.equal(s.rows,3);assert.equal(s.txRows,2);assert.equal(s.regularTx,1);assert.equal(s.validTx,2);assert.equal(s.monthlyContractCount,1);assert.deepEqual(s.dateFormats,["YYYYMMDD"]);assert.ok(!JSON.stringify(s).includes("42000"));});
test("duplicate or absent columns never certify a sample",()=>{assert.equal(inspectCsvSample(fields.concat(fields[0]).join(",")+"\n",true),null);assert.equal(inspectCsvSample("date,price\n1,2",true),null);});
