import assert from "node:assert/strict";

// No routes are mocked and the actual Service Worker controls the page. A
// single online visit followed by a complete offline reload must open the
// private local workspace, not merely keep an already-open screen visible.
export async function checkPwaFirstVisitOffline(browser,url){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"allow",timezoneId:"Asia/Taipei"});
 try{
  const page=await ctx.newPage();
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({
    dataMode:"personal",usdTwd:32,
    holdings:[{id:"fixture-stock",symbol:"XYZ",name:"Synthetic stock",market:"US",type:"stock",currency:"USD",quantity:2,price:130,averageCost:100,sector:"Synthetic",priceSource:"manual"}],
    watchlist:[{id:"watch-TWSE-2330",market:"TW",venue:"TWSE",symbol:"2330",name:"台積電",type:"stock",industry:"半導體",addedAt:"2026-12-31"}],
    journal:[{id:"fixture-note",date:"2026-12-31",symbol:"XYZ",title:"Synthetic private note",thesis:"fixture only",invalidation:""}],
    activities:[{id:"manual-history",date:"2020-01-02",type:"buy",symbol:"2330",amount:1002,currency:"TWD",fxRate:1,quantity:10,price:100,note:"fixture only",account:"A",historicalTrade:{mode:"ledger_only",market:"TW",fee:2,tax:0}}],
    snapshots:[{date:"2026-12-30",total:6400,cost:6400,gain:0,usdTwd:32},{date:"2026-12-31",total:8320,cost:6400,gain:1920,usdTwd:32}]
   }));
  });
  const persisted=()=>page.evaluate(()=>{const x=JSON.parse(localStorage.getItem("portfoliopilot:v1"));return {holdings:x.holdings,watchlist:x.watchlist,journal:x.journal,activities:x.activities,snapshots:x.snapshots};});
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:60000});
  await page.getByTestId("classic-home").waitFor({timeout:60000});
  await page.locator("[data-storage-ready=true]").waitFor({timeout:60000});
  const before=await persisted();
  assert.equal(before.holdings.length,1);assert.equal(before.watchlist.length,1);assert.equal(before.journal.length,1);assert.equal(before.activities.length,1);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:60000});
  await ctx.setOffline(true);
  await page.reload({waitUntil:"domcontentloaded",timeout:30000});
  await page.locator("[data-storage-ready=true]").waitFor({timeout:30000});
  await page.getByTestId("classic-home").waitFor();
  await page.getByTestId("offline-notice").waitFor();
  assert.deepEqual(await persisted(),before,"first offline launch must preserve all private fixture records");
  await ctx.setOffline(false);
  await page.getByTestId("offline-notice").waitFor({state:"detached"});
  await page.reload({waitUntil:"domcontentloaded",timeout:30000});
  await page.locator("[data-storage-ready=true]").waitFor({timeout:30000});
  assert.deepEqual(await persisted(),before,"online recovery must preserve all private fixture records");
  console.log("PWA first online visit then full offline launch and reconnect PASS");
 }finally{await ctx.close();}
}
