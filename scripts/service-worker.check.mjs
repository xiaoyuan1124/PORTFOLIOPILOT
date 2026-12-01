import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {test} from "node:test";
import assert from "node:assert/strict";
const script = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://example.test";
const url = origin + "/PORTFOLIOPILOT/data/tw-quotes.json?ts=123";
async function request(network, cached, {cacheFailure=false}={}) {
  const handlers = {};
  const writes = [];
  const waits = [];
  let response;
  let options;
  const self = {location:{origin},addEventListener:(name,fn)=>{handlers[name]=fn;}};
  const caches = {match:async req=>{assert.equal(req.url,url.split("?")[0]);return cached?.clone();},open:async()=>({put:async(req,res)=>{if(cacheFailure)throw Error("quota");writes.push([req.url,await res.text()]);}})};
  runInNewContext(script,{self,caches,URL,Request,Response,Headers,fetch:async(req,opts)=>{options=opts;return network(req);}});
  handlers.fetch({request:new Request(url),respondWith:p=>{response=p;},waitUntil:p=>waits.push(p)});
  const result=await response;
  await Promise.all(waits);
  return {result,writes,options};
}
test("fresh quote ignores HTTP cache and updates canonical offline cache",async()=>{
  const {result,writes,options}=await request(async()=>new Response("new"),new Response("old"));
  assert.equal(await result.text(),"new");assert.equal(result.headers.get("x-portfoliopilot-data-cache"),null);
  assert.equal(options.cache,"no-store");assert.deepEqual(writes,[[url.split("?")[0],"new"]]);
});
test("network failure and transient HTTP failure serve labeled cached quotes",async()=>{
  for(const network of [async()=>{throw Error("offline");},async()=>new Response("busy",{status:503}),async()=>new Response("limit",{status:429})]){
    const {result,writes}=await request(network,new Response("old"));assert.equal(await result.text(),"old");assert.equal(result.headers.get("x-portfoliopilot-data-cache"),"offline");assert.equal(writes.length,0);
  }
});
test("offline without a cached quote is a clear 503, not undefined",async()=>{
  const {result}=await request(async()=>{throw Error("offline");});assert.equal(result.status,503);
});
test("HTTP 404 is not disguised as a cached successful quote",async()=>{
  const {result}=await request(async()=>new Response("missing",{status:404}),new Response("old"));assert.equal(result.status,404);
});
test("cache quota failure does not invalidate a fresh response",async()=>{
  const {result}=await request(async()=>new Response("new"),undefined,{cacheFailure:true});assert.equal(await result.text(),"new");
});
