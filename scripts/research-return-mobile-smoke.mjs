import assert from "node:assert/strict";
export async function checkResearchReturn(browser,url){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",ignoreHTTPSErrors:true});
 try{
  await ctx.addInitScript(()=>localStorage.setItem("portfoliopilot:layout","workbench"));
  const p=await ctx.newPage();
  await p.goto(url,{waitUntil:"domcontentloaded"});
  await p.getByTestId("workbench-home").waitFor();
  await p.locator(".app-mobile-nav").getByRole("button",{name:"探索",exact:true}).click();
  await p.getByRole("button",{name:"選股 Scanner",exact:true}).click();
  const input=p.getByPlaceholder("搜尋代號、名稱或產業",{exact:true});
  await input.fill("2330");
  await p.locator("select").filter({has:p.locator('option[value="near"]')}).selectOption("all");
  await p.getByRole("button",{name:"查看買進評估 →",exact:true}).first().click({timeout:60000});
  await p.getByRole("button",{name:"← 返回上一區",exact:true}).click();
  assert.equal(await input.inputValue(),"2330","scanner query must survive opening stock research");
  assert.equal(await p.locator("select").filter({has:p.locator('option[value="near"]')}).inputValue(),"all","scanner filter must survive opening stock research");
  console.log("Research scanner return preserves query/filter PASS");
 }finally{await ctx.close();}
}
