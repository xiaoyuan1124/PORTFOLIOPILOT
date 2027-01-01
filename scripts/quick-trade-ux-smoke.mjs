import assert from "node:assert/strict";

export async function checkQuickTradeRecordSafety(browser,url){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"Asia/Taipei"});
 try{
  const page=await context.newPage();
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"q-h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"券商A",quantity:10,price:110,averageCost:100,priceSource:"TWSE",priceAsOf:"2026-12-31"};
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h,{...h,id:"q-b",symbol:"2317",name:"鴻海",quantity:8}],journal:[],activities:[],snapshots:[]}));
  });
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),r=>r.fulfill({json:{generatedAt:"2026-12-31T07:00:00Z",sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:"2026-12-31",close:110},{market:"TWSE",code:"2317",name:"鴻海",date:"2026-12-31",close:110}]}}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator(".app-mobile-nav").getByRole("button",{name:"資產",exact:true}).click();
  const actions=page.getByTestId("asset-trade-actions");await actions.waitFor();
  await actions.getByRole("button",{name:"賣出",exact:true}).click();
  const form=page.getByTestId("quick-trade-form");
  await form.getByLabel("搜尋賣出標的").fill("台積電",{timeout:5000});
  const select=form.getByLabel("買賣標的");
  assert.equal(await select.locator("option").count(),2,"only matching holding and placeholder");
  await select.selectOption("q-h");
  assert.equal(await form.getByLabel("成交價格").inputValue(),"","reference is never automatically treated as execution");
  await form.getByRole("button",{name:"成交單價格相同，填入參考價"}).click();
  assert.equal(await form.getByLabel("成交價格").inputValue(),"110");
  await form.getByLabel("成交股數").fill("4");
  await form.locator("summary").filter({hasText:"費稅、成交時間及備註"}).click();
  await form.getByLabel("手續費").fill("2");await form.getByLabel("交易稅").fill("1");await form.getByLabel("備註",{exact:true}).fill("first security");
  await form.getByLabel("搜尋賣出標的").fill("鴻海");
  await select.selectOption("q-b");
  for(const label of ["手續費","交易稅","成交股數","成交價格","備註"])assert.equal(await form.getByLabel(label,{exact:true}).inputValue(),"",label+" must not carry across security");
  await form.getByLabel("成交股數").fill("2");await form.getByLabel("成交價格").fill("120");
  assert.match(await form.getByTestId("quick-trade-realized").innerText(),/\+TWD 40/);
  assert.equal(await form.getByLabel("今日實際入金").count(),0);
  await form.getByRole("button",{name:"確認記錄賣出"}).click();
  await page.getByText("剩餘 6 股 · 均價 TWD 100.00 · 本筆已實現損益 +TWD 40.00",{exact:false}).waitFor();
  let saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings.find(h=>h.id==="q-b").quantity,6);assert.equal(saved.holdings.find(h=>h.id==="q-h").quantity,10);assert.equal(saved.activities.length,1);assert.equal(saved.activities[0].settlement.status,"untracked");
  await actions.getByRole("button",{name:"買進",exact:true}).click();
  const buy=page.getByTestId("quick-trade-form");
  await buy.getByLabel("搜尋買進標的").fill("鴻海");
  await buy.getByRole("button",{name:/2317 · 鴻海.*加碼/}).click();
  await buy.getByLabel("成交股數").fill("2");await buy.getByLabel("成交價格").fill("120");
  assert.match(await buy.getByTestId("quick-trade-after-cost").innerText(),/TWD 105.00/);
  await buy.getByRole("button",{name:"確認記錄買進"}).click();
  await page.getByText("持有 8 股 · 均價 TWD 105.00",{exact:false}).waitFor();
  saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings.find(h=>h.id==="q-b").averageCost,105);assert.equal(saved.activities.length,2);assert.equal(saved.holdings.filter(h=>h.type==="cash").length,0);
  console.log("Search, explicit quote opt-in, stale trade field reset, updated cost/P&L feedback and T+2 PASS");
 }finally{await context.close();}
}
