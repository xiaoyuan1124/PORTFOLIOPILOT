import assert from "node:assert/strict";

export async function checkCorporateActionPrice(browser,url) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:"Asia/Taipei",serviceWorkers:"block"});
  try {
    const page=await ctx.newPage();
    await page.addInitScript(()=>{
      if(localStorage.getItem("portfoliopilot:v1"))return;
      localStorage.setItem("portfoliopilot:layout","workbench");
      localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[{id:"split-fixture",symbol:"2330",name:"拆股測試",type:"stock",market:"TW",currency:"TWD",quantity:10,price:1000,averageCost:900,sector:"半導體",priceSource:"manual"}],journal:[],snapshots:[],activities:[]}));
    });
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.locator(".app-mobile-nav").getByRole("button",{name:"紀錄",exact:true}).click();
    await page.getByTestId("ledger-record-actions").getByRole("button",{name:"新增紀錄",exact:true}).click();
    const form=page.getByRole("dialog",{name:"新增交易／現金流"});
    await form.getByLabel("交易類型").selectOption("corporate_action");
    await form.getByPlaceholder("股數倍率，例如 2、0.2、1.1").fill("2");
    const save=form.getByRole("button",{name:"新增紀錄",exact:true});
    assert.equal(await save.isEnabled(),false,"no save until user confirms the actual post-action mark");
    await form.getByLabel(/已確認的調整後市價/).fill("500");
    assert.equal(await save.isEnabled(),true);
    await save.click();
    await form.waitFor({state:"hidden"});
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
    const h=saved.holdings[0];
    assert.equal(h.quantity,20); assert.equal(h.price,500); assert.equal(h.averageCost,450);
    assert.equal(h.quantity*h.price,10000); assert.equal(h.quantity*h.averageCost,9000);
    assert.equal(h.priceSource,"manual"); assert.equal(h.priceAsOf,undefined);
    assert.equal(saved.activities.length,1); assert.equal(saved.activities[0].type,"corporate_action");
    assert.equal(saved.activities[0].amount,0);
    console.log("Confirmed post-adjustment price prevents false split NAV PASS");
  } finally {await ctx.close();}
}
