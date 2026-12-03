import {test} from "node:test";
import assert from "node:assert/strict";
import {buildMaterialEventSummary} from "./lib/material-event-summary.mjs";
const row={market:"TWSE",code:"2330",name:"公司",publishedDate:"2026-11-30",publishedTime:"09:00:00",factDate:null,rule:"",subject:"公告",detail:"全文".repeat(1000)};
const cache={generatedAt:"2026-11-30T01:00:00Z",retentionDays:45,sources:[{name:"TWSE",market:"TWSE",url:"https://example.com",fetchedAt:"2026-11-30T01:00:00Z",rowCount:3}],rows:[row,row,{...row,detail:row.detail+"另一內容"}]};
test("summary preserves distinct notices, timestamps and source, drops full text",()=>{
 const result=buildMaterialEventSummary(cache);
 assert.equal(result.rows.length,2);
 assert.deepEqual(result.rows.map(r=>r.eventId),[0,1]);
 assert.equal(result.rows[0].subject,row.subject);
 assert.equal(result.generatedAt,cache.generatedAt);
 assert.deepEqual(result.sources,cache.sources);
 assert.ok(result.rows.every(r=>!("detail" in r)));
 assert.ok(JSON.stringify(result).length<JSON.stringify(cache).length);
});
test("malformed full data fails closed",()=>{assert.throws(()=>buildMaterialEventSummary({...cache,rows:[{...row,detail:null}]}));});
