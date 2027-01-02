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

const scope=origin+"/PORTFOLIOPILOT/";
const assetA=scope+"_next/static/chunks/a.js";
const assetB=scope+"_next/static/chunks/b.css";
const assetC=scope+"_next/static/chunks/c.js";
const html=(assets)=>new Response(assets.map(a=>a.endsWith(".css")?`<link rel="stylesheet" href="${a}">`:`<script src="${a}"></script>`).join("\n"),{headers:{"content-type":"text/html"}});
function shellHarness(network,seed=[]){
  const handlers={}, entries=new Map(seed.map(([key,value])=>[key,value.clone()])), requests=[],writes=[],deleted=[];
  let skipped=false,claimed=false;
  const cache={
    match:async req=>entries.get(req.url)?.clone(),
    put:async(req,res)=>{entries.set(req.url,res.clone());writes.push(req.url);}
  };
  const self={location:{origin},registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn,
    skipWaiting:async()=>{skipped=true;},clients:{claim:async()=>{claimed=true;}}};
  const caches={open:async()=>cache,match:cache.match,keys:async()=>["portfoliopilot-v3","portfoliopilot-v4","other"],delete:async name=>deleted.push(name)};
  runInNewContext(script,{self,caches,URL,Request,Response,Headers,fetch:async(req,opts)=>{requests.push([req.url,opts]);return network(req);}});
  return {
    requests,writes,entries,deleted,skipped:()=>skipped,claimed:()=>claimed,
    install:()=>{let work;handlers.install({waitUntil:p=>{work=p;}});return work;},
    activate:()=>{let work;handlers.activate({waitUntil:p=>{work=p;}});return work;},
    navigation:async(url=scope)=>{let reply;const waits=[];handlers.fetch({
      request:{url,method:"GET",mode:"navigate"},respondWith:p=>{reply=p;},waitUntil:p=>waits.push(p)
    });const result=await reply;await Promise.all(waits);return result;}
  };
}
test("first install caches the public same-origin versioned JS/CSS before the HTML and claims only on success",async()=>{
  const shell=html([assetA,assetB,assetA,origin+"/outside.js","https://external.test/PORTFOLIOPILOT/_next/static/no.js",scope+"data/private.js"]);
  const h=shellHarness(async req=>req.url===scope?shell.clone():new Response("asset",{headers:{"content-type":"text/javascript"}}));
  await h.install();
  assert.deepEqual(h.requests.map(x=>x[0]),[scope,assetA,assetB]);
  assert.ok(h.requests.every(([,opts])=>opts.credentials==="omit"&&opts.cache==="reload"));
  assert.equal(h.writes.at(-1),scope);
  assert.equal(h.skipped(),true);assert.equal(h.claimed(),false);
  await h.activate();assert.equal(h.claimed(),true);
  assert.deepEqual(h.deleted,["portfoliopilot-v3"]);
});
test("a failing asset leaves install incomplete and does not replace the prior offline shell",async()=>{
  const old=html([assetA]);
  const h=shellHarness(async req=>req.url===scope?html([assetA,assetC]):new Response("missing",{status:404}),[[scope,old],[assetA,new Response("existing js")]]);
  await assert.rejects(h.install(),/App shell asset unavailable/);
  assert.equal(h.skipped(),false);assert.equal(h.claimed(),false);
  assert.deepEqual(h.deleted,[]);assert.equal(await h.entries.get(scope).clone().text(),await old.clone().text());
});
test("partial new release navigation returns online response, then falls back to prior complete shell offline",async()=>{
  const old=html([assetA]);let offline=false;
  const h=shellHarness(async req=>{
    if(offline)throw Error("offline");
    return req.url===scope?html([assetA,assetC]):new Response("not found",{status:503});
  },[[scope,old],[assetA,new Response("existing js")]]);
  const online=await h.navigation();assert.equal(online.status,200);assert.match(await online.text(),/c\.js/);
  assert.equal(await h.entries.get(scope).clone().text(),await old.clone().text());
  offline=true;const fallback=await h.navigation(scope+"?launch=1");
  assert.equal(fallback.status,200);assert.equal(await fallback.text(),await old.clone().text());
});
test("successful updated shell uses cached immutable assets and commits fresh HTML last",async()=>{
  const old=html([assetA]);
  const h=shellHarness(async req=>req.url===scope?html([assetA,assetC]):new Response("new js"),[[scope,old],[assetA,new Response("cached js")]]);
  await h.navigation();
  assert.deepEqual(h.requests.map(x=>x[0]),[scope,assetC]);assert.equal(h.writes.at(-1),scope);
  assert.match(await h.entries.get(scope).clone().text(),/c\.js/);
});
test("missing offline shell is explicit 503 and HTML with no versioned scripts cannot claim readiness",async()=>{
  const h=shellHarness(async()=>{throw Error("offline")});
  assert.equal((await h.navigation()).status,503);
  const bad=shellHarness(async()=>html([scope+"data/no.js"]));
  await assert.rejects(bad.install(),/Unexpected app shell asset manifest/);
  assert.equal(bad.skipped(),false);
});
