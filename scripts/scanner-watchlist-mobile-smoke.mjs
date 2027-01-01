import assert from "node:assert/strict";
export async function checkScannerWatchlist(browser,url){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",ignoreHTTPSErrors:true});
 try{
  await ctx.addInitScript(()=>{
   if(!localStorage.getItem("portfoliopilot:v1"))localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[],watchlist:[],journal:[],activities:[],snapshots:[],etfCompositions:[]}));
   localStorage.setItem("portfoliopilot:layout","workbench");
  });
  const p=await ctx.newPage();
  await p.goto(url,{waitUntil:"domcontentloaded"});
  await p.getByTestId("workbench-home").waitFor();
  await p.locator('[data-storage-ready="true"]').waitFor();
  await p.locator(".app-mobile-nav").getByRole("button",{name:"探索",exact:true}).click();
  await p.getByRole("button",{name:"選股 Scanner",exact:true}).click();
  const input=p.getByPlaceholder("搜尋代號、名稱或產業",{exact:true});
  await input.fill("2330");
  await p.locator("select").filter({has:p.locator('option[value="near"]')}).selectOption("all");
  await p.getByRole("button",{name:"查看買進評估 →",exact:true}).first().waitFor({timeout:60000});
  const add=p.getByRole("button",{name:"加入自選 2330 上市",exact:true});
  assert.equal(await add.count(),1,"scanner candidate should be directly saveable without opening another research page");
  await add.click();
  await p.getByRole("button",{name:"已在自選 2330 上市",exact:true}).waitFor();
  assert.equal(await input.inputValue(),"2330","saving candidate must stay on the filtered results");
  const after=await p.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.deepEqual(after.watchlist.map(x=>[x.venue,x.symbol,x.type]),[["TWSE","2330","stock"]]);
  assert.equal(after.holdings.length,0);assert.equal(after.activities.length,0);
  await p.getByRole("button",{name:"自選清單",exact:true}).click();
  await p.getByTestId("decision-scanner").waitFor();
  await p.getByTestId("decision-scanner").getByRole("button",{name:"開始六面向掃描",exact:true}).click();
  await p.getByTestId("decision-scan-result").getByRole("button",{name:/2330.*台積電/}).first().waitFor({timeout:60000});
  await p.getByTestId("decision-scanner").getByRole("button",{name:"已在自選 2330 上市",exact:true}).waitFor();
  const final=await p.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(final.watchlist.length,1,"scanner and watchlist share canonical identity");
  console.log("Scanner candidate direct save and shared watchlist scan PASS");
 }finally{await ctx.close();}
}
