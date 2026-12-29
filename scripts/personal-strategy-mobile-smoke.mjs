import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
const url=process.env.PORTFOLIOPILOT_MOBILE_URL||"http://127.0.0.1:4173/";
await mkdir("mobile-artifacts",{recursive:true});
const views=[{width:375,height:812},{width:844,height:390}];
try{
 for(const viewport of views){
  const ctx=await browser.newContext({viewport,timezoneId:"Asia/Taipei",isMobile:true,hasTouch:true});
  await ctx.addInitScript(()=>{
   if(sessionStorage.getItem("coach-fixture"))return;
   sessionStorage.setItem("coach-fixture","1");
   localStorage.setItem("portfoliopilot:layout","classic");
   const h=(id,symbol,name,price,type)=>({id,symbol,name,market:"TW",type,quantity:1,price,averageCost:price,currency:"TWD",sector:type==="cash"?"現金":"半導體",...(type==="cash"?{}:{priceSource:"manual"})});
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings:[h("core","0050","測試核心",80000,"etf"),h("sat","2330","測試衛星",15000,"stock"),h("cash","CASH-TWD","測試現金",5000,"cash")],journal:[],activities:[],snapshots:[],etfCompositions:[]}));
  });
  const page=await ctx.newPage();
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(url);
  const check=async()=>{const x=await page.evaluate(()=>({width:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));assert.ok(x.content<=x.width+2,JSON.stringify(x));};
  const nav=page.locator(".app-mobile-nav");
  await nav.getByRole("button",{name:"策略",exact:true}).click();
  await page.getByRole("button",{name:"開啟策略"}).click();
  const coach=page.getByTestId("personal-strategy-coach");
  await coach.waitFor();await check();
  await page.screenshot({path:`mobile-artifacts/personal-strategy-${viewport.width}-editor.png`});
  await coach.getByLabel("策略名稱").fill("手機策略測試");
  await coach.getByLabel("核心標的（市場:代號，以逗號分隔）").fill("TW:0050");
  await coach.getByLabel("策略方向").selectOption("value");
  await coach.getByLabel("本益比上限").fill("25");
  await coach.getByLabel("產業關鍵字").fill("半導體");
  await coach.getByLabel("每月投資預算").fill("15000");
  await coach.getByRole("button",{name:"儲存並套用"}).click();
  const assessment=page.getByTestId("personal-strategy-assessment");await assessment.waitFor();
  await assessment.getByText("優先檢視超限部位", {exact:false}).waitFor();
  await check();
  await page.getByTestId("personal-strategy-scanner").getByRole("button",{name:"依策略掃描台股"}).click();
  await page.getByText("共同資料截點",{exact:false}).waitFor({timeout:60000});
  await page.getByText("現有持股 × 選股條件",{exact:true}).waitFor();
  await check();
  assert.equal(await page.getByTestId("personal-strategy-scanner").getByRole("alert").count(),0);
  await page.screenshot({path:`mobile-artifacts/personal-strategy-${viewport.width}-scan.png`});
  await page.reload();
  await nav.getByRole("button",{name:"策略",exact:true}).click();
  await coach.getByText("手機策略測試",{exact:true}).waitFor();
  await assessment.waitFor();await check();
  await coach.getByRole("button",{name:"編輯策略"}).click();
  await coach.getByLabel("衛星實際持股上限").fill("45");
  await coach.getByRole("button",{name:"儲存並套用"}).click();
  await coach.getByRole("alert").getByText("核心目標與衛星上限合計不可超過100%。").waitFor();
  assert.equal(errors.length,0,errors.join("\n"));
  console.log(`PASS ${viewport.width}×${viewport.height}: enter, edit, save, allocation, real data scan, reload, invalid settings, no page overflow`);
  await ctx.close();
 }
}finally{await browser.close();}
