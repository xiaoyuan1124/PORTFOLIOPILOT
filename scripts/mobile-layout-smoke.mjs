import assert from "node:assert/strict";
import { mkdir,writeFile,readFile } from "node:fs/promises";
import { chromium } from "playwright";

const url = process.env.PORTFOLIOPILOT_MOBILE_URL ?? "http://127.0.0.1:4173/PORTFOLIOPILOT/";
const viewports = [
  { name: "iphone-375", width: 375, height: 812 },
  { name: "iphone-390", width: 390, height: 844 },
  { name: "iphone-430", width: 430, height: 932 },
  { name: "landscape-844", width: 844, height: 390 }
];

await mkdir("mobile-artifacts", { recursive: true });
// Exercise the new personalized workflow before the broader UI suite.
process.env.PORTFOLIOPILOT_MOBILE_URL ??= url;
await import("./personal-strategy-mobile-smoke.mjs");
const browser = await chromium.launch({ headless: true });
const {checkResearchReturn}=await import("./research-return-mobile-smoke.mjs");
await checkResearchReturn(browser,url);
await (await import("./home-first-screen-mobile-smoke.mjs")).checkHomeFirstScreen(browser,url);
const {checkScannerWatchlist}=await import("./scanner-watchlist-mobile-smoke.mjs");
await checkScannerWatchlist(browser,url);

async function checkLayout(page, screen, section) {
  // Locally scrollable tab bars are allowed, but the entire document must not
  // become horizontally scrollable on an iPhone.
  const geometry = await page.evaluate(() => {
    const root = document.documentElement;
    const nav = document.querySelector(".app-mobile-nav");
    const header = document.querySelector(".app-topbar");
    const navRect = nav?.getBoundingClientRect();
    const headerRect = header?.getBoundingClientRect();
    return {
      width: window.innerWidth,
      documentWidth: root.scrollWidth,
      layoutWidth: root.clientWidth,
      visualScale: window.visualViewport?.scale ?? 1,
      visualWidth: window.visualViewport?.width ?? window.innerWidth,
      deep: document.querySelector("[data-testid=etf-deep-analysis]")?.getBoundingClientRect().toJSON() ?? null,
      overflow: root.scrollWidth>root.clientWidth+2?[...document.querySelectorAll(".app-page-content *")].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>root.clientWidth+2&&!e.closest(".overflow-x-auto");}).slice(0,12).map(e=>({tag:e.tagName,cls:e.getAttribute("class")?.slice(0,160),right:e.getBoundingClientRect().right,text:e.textContent?.slice(0,60)})):[],
      nav: navRect ? { left: navRect.left, right: navRect.right, bottom: navRect.bottom } : null,
      header: headerRect ? { left: headerRect.left, right: headerRect.right } : null
    };
  });
  assert.ok(geometry.documentWidth <= geometry.layoutWidth + 2, `${screen}/${section}: root overflow ${JSON.stringify(geometry)}`);
  if(section.startsWith("etf-")){
    assert.ok(geometry.visualScale >= .98 && geometry.visualScale <= 1.02, `${screen}/${section}: unexpected viewport zoom ${JSON.stringify(geometry)}`);
    if(geometry.deep)assert.ok(geometry.deep.left>=-2&&geometry.deep.right<=geometry.layoutWidth+2,`${screen}/${section}: ETF analysis exceeds viewport ${JSON.stringify(geometry)}`);
  }
  assert.ok(geometry.nav, `${screen}/${section}: missing mobile navigation`);
  assert.ok(geometry.header, `${screen}/${section}: missing header`);
  assert.ok(
    geometry.documentWidth <= geometry.width + 2,
    `${screen}/${section}: document overflows horizontally (${geometry.documentWidth} > ${geometry.width})`
  );
  assert.ok(geometry.nav.left >= -2 && geometry.nav.right <= geometry.width + 2,
    `${screen}/${section}: mobile nav spills outside viewport`);
  assert.ok(geometry.header.left >= -2 && geometry.header.right <= geometry.width + 2,
    `${screen}/${section}: top bar spills outside viewport`);
  await page.screenshot({ path: `mobile-artifacts/${screen}-${section}.png`, animations: "disabled" });
}

async function clickWithinContent(page, locator) {
  await locator.waitFor({state:"visible"});
  await locator.evaluate(el=>{
    const header=document.querySelector(".app-topbar");
    const nav=document.querySelector(".app-mobile-nav");
    const top=Math.max(0,header?.getBoundingClientRect().bottom??0);
    const navRect=nav?.getBoundingClientRect();
    const bottom=navRect&&navRect.height>0?Math.min(innerHeight,navRect.top):innerHeight;
    const rect=el.getBoundingClientRect();
    window.scrollBy({top:rect.top+rect.height/2-(top+bottom)/2,behavior:"instant"});
  });
  await locator.click();
}

async function openResearchSettings(page,kind){
  const settings=page.getByTestId(kind+"-research-settings");
  await settings.waitFor();
  if(await settings.getAttribute("open")===null)await clickWithinContent(page,settings.locator(":scope > summary"));
  assert.notEqual(await settings.getAttribute("open"),null,"one settings entry exposes both controls");
}

async function checkColdSearchBudget(){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await context.newPage(),requests=[];
  page.on("request",r=>requests.push(new URL(r.url()).pathname));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"投資總覽",exact:true}).waitFor();
  const count=()=>requests.filter(p=>p.endsWith("/tw-revenue.json")).length;
  await page.waitForFunction(()=>performance.getEntriesByType("resource").some(x=>new URL(x.name).pathname.endsWith("/tw-material-event-summary.json")));
  assert.equal(requests.filter(p=>p.endsWith("/tw-material-events.json")).length,0,"home must not download full material event text");
  const eventResources=await page.evaluate(()=>performance.getEntriesByType("resource").filter(x=>new URL(x.name).pathname.endsWith("/tw-material-event-summary.json")).map(x=>({path:new URL(x.name).pathname,transferBytes:x.transferSize,durationMs:Math.round(x.duration)})));
  console.log("Home compact material events PASS",JSON.stringify(eventResources));
  const before=count();
  assert.equal(before,0,"cold home must not load revenue catalogue for collapsed daily detail");
  const daily=page.locator('[data-ux-role="daily-drivers-details"]');
  await daily.waitFor();
  assert.equal(await daily.getByText("持股相關族群",{exact:true}).count(),0);
  await page.locator(".app-topbar").getByRole("button",{name:"快速搜尋"}).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(350);
  assert.equal(count(),before,"empty quick search must not initiate official revenue catalogue");
  await page.getByRole("textbox",{name:"搜尋股票與功能"}).fill("2330");
  await page.getByRole("button",{name:/2330 · 台積電/}).first().waitFor({timeout:30000});
  console.log("Cold search network budget PASS");
 }finally{await context.close();}
}
await checkColdSearchBudget();

// Real candidate remains outside the static preview. Inject it only into isolated test contexts.
let publishedTxCandidate=null;
try{publishedTxCandidate=JSON.parse(await readFile("public/data/tw-tx-intraday.json","utf8"));}catch(e){if(e.code!=="ENOENT")throw e;}
const publishedDailyTx=JSON.parse(await readFile("public/data/tw-tx-futures.json","utf8")).points.at(-1);
const publishedTxMatches=publishedTxCandidate?.series?.date===publishedDailyTx?.date&&publishedTxCandidate?.series?.contract===publishedDailyTx?.contract&&publishedTxCandidate?.officialClose===publishedDailyTx?.close;
if(process.env.PP_TX_REAL_CANDIDATE==="1"||publishedTxMatches){
 const injected=process.env.PP_TX_REAL_CANDIDATE==="1";
 const candidate=injected?JSON.parse(await readFile("intraday-validation/tx-candidate.json","utf8")):publishedTxCandidate;
 for(const [name,width,height] of [["iphone-390",390,844],["ipad-landscape",1180,820]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   const page=await ctx.newPage();
   if(injected)await page.route("**/data/tw-tx-intraday.json",r=>r.fulfill({json:candidate}));
   await page.goto(url,{waitUntil:"domcontentloaded"});
   await page.getByTestId("home-market-toggle").click();
   const tx=page.getByTestId("tx-futures-chart"),plot=tx.getByTestId("intraday-plot"),selected=tx.getByTestId("intraday-selected");
   await plot.waitFor({timeout:30000});
   await tx.getByTestId("tx-official-close").waitFor();
   assert.match(await tx.getByTestId("tx-official-close").innerText(),new RegExp(String(candidate.officialClose.toLocaleString("zh-TW")).replaceAll(".","\\.")));
   await tx.getByTestId("tx-observation-source").getByRole("link",{name:"開放資料集",exact:true}).waitFor();
   assert.equal(await tx.getByTestId("tx-observation-source").getByRole("link",{name:"政府資料開放授權第1版",exact:true}).getAttribute("href"),"https://data.gov.tw/license");
   assert.equal(await tx.getByRole("heading",{name:/台指期分時/}).count(),0,"embedded chart must not repeat its parent title");
   assert.ok(await plot.evaluate(e=>e.getBoundingClientRect().height>=250));
   const slider=tx.getByRole("slider",{name:"查看分時指數時間"});
   await slider.focus();await slider.press("Home");
   assert.match(await selected.innerText(),new RegExp(candidate.series.points[0].time));
   await slider.press("End");assert.match(await selected.innerText(),new RegExp(candidate.series.points.at(-1).time));
   assert.ok((await slider.getAttribute("aria-valuetext")).includes(candidate.series.points.at(-1).time),"screen readers receive actual observation time");
   await plot.scrollIntoViewIfNeeded();
   const target=await plot.evaluate((el,time)=>{
    const ticks=el.querySelectorAll("[data-intraday-time]"),a=ticks[0],b=ticks[ticks.length-1],line=el.querySelector(".recharts-reference-line line");
    if(!a||!b||!line)return null;
    const x=a.getBoundingClientRect(),z=b.getBoundingClientRect(),y=line.getBoundingClientRect();
    const [h,m,s]=time.split(":").map(Number),t=h*3600+m*60+s;
    return {x:x.x+x.width/2+(t-Number(a.dataset.intradayTime))/(Number(b.dataset.intradayTime)-Number(a.dataset.intradayTime))*(z.x+z.width/2-x.x-x.width/2),y:y.top+y.height/2};
   },candidate.series.points[Math.floor(candidate.series.points.length/2)].time);
   assert.ok(target,"plot coordinate available");await page.touchscreen.tap(target.x,target.y);
   assert.match(await selected.innerText(),new RegExp(candidate.series.points[Math.floor(candidate.series.points.length/2)].time));
   // When the source has an unobserved session tail, a tap there must explain
   // the missing data rather than silently presenting the previous price as new.
   const tail=await plot.evaluate((el,lastTime)=>{
    const ticks=el.querySelectorAll("[data-intraday-time]"),a=ticks[0],b=ticks[ticks.length-1],line=el.querySelector(".recharts-reference-line line");
    if(!a||!b||!line)return null;
    const x=a.getBoundingClientRect(),z=b.getBoundingClientRect(),y=line.getBoundingClientRect();
    const [h,m,s]=lastTime.split(":").map(Number),end=Number(b.dataset.intradayTime);
    const last=h*3600+m*60+s,span=end-Number(a.dataset.intradayTime),width=z.x+z.width/2-x.x-x.width/2;
    if(end-last<Math.max(120,span/width*2))return null;
    return {x:z.x+z.width/2-1,y:y.top+y.height/2};
   },candidate.series.points.at(-1).time);
   if(tail){await page.touchscreen.tap(tail.x,tail.y);await tx.getByTestId("intraday-selection-status").filter({hasText:/此位置沒有可驗證/}).waitFor();assert.match(await selected.innerText(),/上次觀測/);await slider.focus();await slider.press("End");await tx.getByTestId("intraday-selection-status").filter({hasText:/點選曲線/}).waitFor();}

   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
   await page.screenshot({path:"mobile-artifacts/"+name+"-tx-intraday.png",animations:"disabled"});
   await clickWithinContent(page,tx.getByRole("button",{name:"日線",exact:true}));await tx.getByTestId("tx-futures-plot").waitFor();
   await clickWithinContent(page,tx.getByRole("button",{name:"分時",exact:true}));await plot.waitFor();
   console.log("Actual TX candidate interaction PASS",name,candidate.series.date,candidate.series.points.length);
  }finally{await ctx.close();}
 }
}


// A missing or unmatched intraday file must not disable official daily history.
for(const failure of ["missing","wrong-contract"]){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.route("**/data/tw-tx-intraday.json",route=>failure==="missing"?route.fulfill({status:404,body:"Not found"}):route.fulfill({json:{version:1,source:"TAIFEX:TimeAndSalesData",sampling:"last-unambiguous-observation-per-minute",officialClose:publishedDailyTx.close,series:{instrument:"TX",date:publishedDailyTx.date,contract:"190001",session:"regular",points:publishedTxCandidate?.series?.points??[]}}}));
  const response=page.waitForResponse(r=>r.url().endsWith("/data/tw-tx-intraday.json"));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.getByTestId("home-market-toggle").click();await response;
  const tx=page.getByTestId("tx-futures-chart");
  await tx.getByTestId("tx-futures-plot").waitFor({timeout:20000});
  assert.equal(await tx.getByTestId("intraday-plot").count(),0,"invalid cache must not show intraday observations");
  assert.equal(await tx.getByRole("button",{name:"分時",exact:true}).count(),0,"invalid cache must not offer intraday mode");
  console.log("TX daily fallback PASS",failure);
 }finally{await ctx.close();}
}

// Tracked research is an optional history, not a barrier in front of search.
async function checkTrackedResearchPresentation(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await ctx.addInitScript(()=>{
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings:[],watchlist:Array.from({length:18},(_,i)=>({id:"tracked-"+i,market:"TW",venue:"TWSE",symbol:String(8000+i),name:"測試標的 "+i,type:"stock",industry:"未分類",addedAt:"2026-11-27"})),journal:[],activities:[],snapshots:[],etfCompositions:[]}));
  });
  const page=await ctx.newPage();
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByTestId("classic-home").waitFor();
  await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
  const workspace=page.getByTestId("research-workspace");
  const primary=workspace.getByTestId("company-snapshot-research");
  const tracked=workspace.getByTestId("tracked-research");
  await tracked.waitFor();
  await primary.getByPlaceholder("搜尋股票／ETF 代號、名稱或產業").waitFor();
  assert.ok(await primary.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('[data-testid="tracked-research"]'))&Node.DOCUMENT_POSITION_FOLLOWING)),"primary search precedes optional tracked history");
  const rows=tracked.getByTestId("tracked-research-row");
  const summary=tracked.locator(":scope > summary");
  assert.equal(await rows.count(),0,"collapsed tracked history must not mount rows");
  await clickWithinContent(page,summary);
  await rows.first().waitFor();
  assert.equal(await rows.count(),8);
  await clickWithinContent(page,tracked.getByRole("button",{name:"顯示更多快照",exact:true}));
  assert.equal(await rows.count(),16);
  await clickWithinContent(page,tracked.getByRole("button",{name:"顯示更多快照",exact:true}));
  assert.equal(await rows.count(),18);
  await clickWithinContent(page,tracked.getByRole("button",{name:"收合至前八檔",exact:true}));
  assert.equal(await rows.count(),8);
  const filter=tracked.getByRole("searchbox",{name:"搜尋研究快照"});
  await filter.fill("8017");
  assert.equal(await rows.count(),1,"search includes items outside the initial page");
  assert.match(await rows.first().innerText(),/8017/);
  await filter.fill("測試標的 17");
  assert.equal(await rows.count(),1,"watchlist name searchable even without cached quote");
  await filter.fill("不存在的標的");
  assert.equal(await rows.count(),0);
  await tracked.getByText("沒有符合的研究快照。",{exact:true}).waitFor();
  await clickWithinContent(page,tracked.getByRole("button",{name:"清除",exact:true}));
  assert.equal(await rows.count(),8,"clear restores initial page");
  await filter.fill("8017");
  await clickWithinContent(page,summary);
  await rows.first().waitFor({state:"detached"});
  await clickWithinContent(page,summary);
  assert.equal(await filter.inputValue(),"");
  assert.equal(await rows.count(),8,"closing resets temporary query");
  await clickWithinContent(page,summary);
  await rows.first().waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).watchlist.length),18);
  await checkLayout(page,"iphone-390","tracked-research-presentation");
  console.log("Primary research precedes lazy paginated tracked snapshots PASS");
 }finally{await ctx.close();}
}
await checkTrackedResearchPresentation();

async function checkProfessionalToolOrder(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await ctx.addInitScript(()=>{localStorage.setItem("portfoliopilot:layout","workbench");localStorage.setItem("portfoliopilot:density:v1","professional");});
  const page=await ctx.newPage();
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByTestId("workbench-home").waitFor();
  const nav=page.locator(".app-mobile-nav");
  await nav.getByRole("button",{name:"探索",exact:true}).click();
  const tools=page.getByRole("group",{name:"探索工具"});
  await tools.waitFor();
  const order=()=>tools.locator("[data-research-tool]").evaluateAll(els=>els.map(el=>el.getAttribute("data-research-tool")));
  const initial=["snapshot","etf","sectorPulse","scanner"];
  assert.deepEqual(await order(),initial);
  const key="portfoliopilot:research-tool-order:v1";
  const editor=page.getByTestId("research-tool-order");
  const before=await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings));
  await tools.getByRole("button",{name:/更多市場與策略工具/}).click();
  await clickWithinContent(page,editor.locator("summary"));
  await editor.getByLabel("選擇置頂工具").selectOption("revenue");
  await clickWithinContent(page,editor.getByRole("button",{name:"移至第一個",exact:true}));
  await editor.getByLabel("選擇置頂工具").selectOption("valuation");
  await clickWithinContent(page,editor.getByRole("button",{name:"移至第一個",exact:true}));
  assert.deepEqual(await order(),["valuation","revenue","snapshot","etf","sectorPulse","scanner","materialEvents"]);
  assert.equal(await tools.locator('[data-research-tool="sectorPulse"][aria-pressed="true"]').count(),1,"reordering must not change active research");
  await clickWithinContent(page,tools.getByRole("button",{name:"收合進階工具",exact:true}));
  assert.deepEqual(await order(),["valuation","revenue","snapshot","etf"]);
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByTestId("workbench-home").waitFor();
  await nav.getByRole("button",{name:"探索",exact:true}).click();
  await tools.waitFor();
  assert.deepEqual(await order(),["valuation","revenue","snapshot","etf"]);
  await tools.getByRole("button",{name:/更多市場與策略工具/}).click();
  await clickWithinContent(page,editor.locator("summary"));
  await clickWithinContent(page,editor.getByRole("button",{name:"恢復工具排序",exact:true}));
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
  assert.deepEqual((await order()).slice(0,4),initial);
  assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings)),before);
  await clickWithinContent(page,tools.getByRole("button",{name:"收合進階工具",exact:true}));
  await checkLayout(page,"iphone-390","professional-tool-order");
  console.log("Professional research tool pin, overflow, persistence and reset PASS");
 }finally{await ctx.close();}
}
await checkProfessionalToolOrder();

async function checkResearchPreferenceCenter(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 const keys=["portfoliopilot:stock-research-default:v1","portfoliopilot:etf-research-default:v1","portfoliopilot:research-tool-order:v1","portfoliopilot:stock-card-order:v1","portfoliopilot:etf-card-order:v1","portfoliopilot:research-collapsed-cards:v1"];
 try{
  await ctx.addInitScript(keys=>{
   if(localStorage.getItem("pp-center-test-initialized"))return;
   localStorage.setItem("pp-center-test-initialized","1");
   localStorage.setItem("portfoliopilot:layout","classic");localStorage.setItem("portfoliopilot:density:v1","professional");
   ["financial","etf-sector-panel",'["revenue"]','["institutional"]','["sector"]','["margin","sector"]'].forEach((value,index)=>localStorage.setItem(keys[index],value));
  },keys);
  const page=await ctx.newPage();await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByTestId("classic-home").waitFor();
  const nav=page.locator(".app-mobile-nav");await nav.getByRole("button",{name:"我的",exact:true}).click();
  const center=page.getByTestId("research-workspace-settings");await center.waitFor();
  await clickWithinContent(page,center.locator(":scope > summary"));
  const stock=center.getByLabel("個股預設分頁",{exact:true}),etf=center.getByLabel("ETF 預設區段",{exact:true});
  await stock.waitFor({state:"visible"});await etf.waitFor({state:"visible"});
  assert.equal(await center.getByRole("combobox",{name:"個股預設分頁",exact:true}).count(),1);
  assert.equal(await center.getByRole("combobox",{name:"ETF 預設區段",exact:true}).count(),1);
  assert.equal(await stock.inputValue(),"financial");assert.equal(await etf.inputValue(),"etf-sector-panel");
  await clickWithinContent(page,center.getByText("探索工具排序",{exact:true}));
  await center.getByRole("combobox",{name:"選擇置頂工具",exact:true}).waitFor({state:"visible"});
  await clickWithinContent(page,center.getByText("探索工具排序",{exact:true}));
  await stock.selectOption("flow");await etf.selectOption("etf-constituent-list");
  await clickWithinContent(page,center.getByText("次要卡片預設收合",{exact:true}));
  const optional=center.getByRole("group",{name:"次要卡片預設收合",exact:true});
  const revenue=optional.getByRole("checkbox",{name:"最新月營收",exact:true});
  await revenue.check();
  assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),keys[5]),["revenue","margin","sector"]);
  await clickWithinContent(page,center.getByText("次要卡片預設收合",{exact:true}));
  const read=()=>page.evaluate(keys=>keys.map(key=>localStorage.getItem(key)),keys);
  const before=await read();assert.equal(before[0],"flow");assert.equal(before[1],"etf-constituent-list");
  const financial=()=>page.evaluate(()=>{const state=JSON.parse(localStorage.getItem("portfoliopilot:v1"));return JSON.stringify({holdings:state.holdings,activities:state.activities,journal:state.journal});});
  const financialBefore=await financial();
  await clickWithinContent(page,center.getByRole("button",{name:"恢復所有研究偏好",exact:true}));
  await clickWithinContent(page,center.getByRole("button",{name:"取消恢復",exact:true}));
  assert.deepEqual(await read(),before);
  await clickWithinContent(page,center.getByRole("button",{name:"恢復所有研究偏好",exact:true}));
  await clickWithinContent(page,center.getByRole("button",{name:"確認恢復研究偏好",exact:true}));
  assert.deepEqual(await read(),keys.map(()=>null));
  assert.equal(await stock.inputValue(),"");assert.equal(await etf.inputValue(),"");
  assert.equal(await financial(),financialBefore);
  assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:density:v1")),"professional");
  assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:layout")),"classic");
  await checkLayout(page,"iphone-390","professional-preference-center");
  await page.getByRole("group",{name:"資訊密度"}).getByRole("button",{name:"標準",exact:true}).click();
  assert.equal(await center.count(),0);
  console.log("Professional preference center, canceled/confirmed reset and financial isolation PASS");
 }finally{await ctx.close();}
}
await checkResearchPreferenceCenter();



 
// Independent synthetic portfolio: no private data or dependency on today's issuer archive.
async function checkGlobalEtfExposureSupplement(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  const page=await ctx.newPage();
  const asOf=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const fund={symbol:"09999A",name:"測試跨市場基金",issuer:"Fixture",url:"https://example.com/fixture",kind:"assets",asOf,stockWeightPct:15.27,holdings:[{code:"2330",name:"台積電",shares:100,weightPct:9.33},{code:"6857 JP",name:"Fixture Japan",shares:100,weightPct:4.39},{code:"NVDA US",name:"NVIDIA Corp",shares:100,weightPct:1.55}]};
  const second={...fund,symbol:"09998A",name:"測試共同持股",stockWeightPct:12,holdings:[{code:"2330",name:"台積電",shares:100,weightPct:12}]};
  const third={...fund,symbol:"09997A",name:"測試不同持股",stockWeightPct:20,holdings:[{code:"2317",name:"鴻海",shares:100,weightPct:20}]};
  const pcf={...second,symbol:"09996A",kind:"pcf"};
  const history=[fund,second,third,pcf];
  await page.route("**/data/us-etf-listing-candidates.json*",route=>route.fulfill({json:{version:1,sourceUrl:"https://www.sec.gov/files/company_tickers_exchange.json",fetchedAt:new Date(Date.now()-1000).toISOString(),fields:["cik","name","ticker","exchange"],data:[[1045810,"NVIDIA CORP","NVDA","Nasdaq"]]}}));

  await page.route("**/data/tw-etf-disclosures.json*",route=>route.fulfill({json:{version:1,sources:history.map(s=>({symbol:s.symbol,status:"ok",asOf:s.asOf})),history}}));
  await page.route("**/data/tw-quotes.json*",route=>route.fulfill({json:{generatedAt:new Date().toISOString(),sources:[],quotes:[{code:"2330",name:"台積電",market:"TWSE",close:100,date:asOf},{code:"2317",name:"鴻海",market:"TWSE",close:100,date:asOf}]}}));
  await page.addInitScript(()=>{
   localStorage.setItem("portfoliopilot:layout","classic");
   const h=(id,symbol,name,type,price,account)=>({id,symbol,name,type,price,averageCost:price,quantity:1,account,market:"TW",currency:"TWD",sector:"未分類",priceSource:"manual"});
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings:[h("fixture-a","09999A","測試跨市場基金","etf",6000,"A"),h("fixture-b","09999A","測試跨市場基金","etf",4000,"B"),h("fixture-c","2330","台積電","stock",2000,"A")],etfCompositions:[],journal:[],activities:[],snapshots:[]}));
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByTestId("classic-home").waitFor({timeout:30000});
  await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();
  await page.getByRole("button",{name:"ETF 穿透",exact:true}).click();
  const panel=page.getByTestId("global-etf-exposure-preview");await panel.waitFor();
  assert.equal(await panel.getAttribute("open"),null,"optional panel initially closed");
  const read=()=>page.evaluate(()=>{const s=JSON.parse(localStorage.getItem("portfoliopilot:v1"));return {holdings:s.holdings,activities:s.activities,etfCompositions:s.etfCompositions};});
  const before=await read();
  await clickWithinContent(page,panel.locator("summary").first());
  await panel.getByText("補算影響的公司曝險",{exact:true}).waitFor({timeout:30000});
  const content=await panel.innerText();
  assert.match(content,/933/,"10,000 fund value times 9.33%");
  assert.match(content,/2,933/,"direct plus supplementary ETF exposure");
  assert.match(content,/9\.3%/,"coverage remains partial");
  assert.deepEqual(await read(),before,"preview never changes holdings, ledger or saved compositions");
  const markets=panel.getByTestId("issuer-market-amounts");
  await clickWithinContent(page,markets.locator("summary").first());
  await markets.getByText("日本標記",{exact:true}).waitFor();
  assert.match(await markets.innerText(),/4\.39%.*439/,"Japan tagged amount stays a separate estimate");
  assert.match(await markets.innerText(),/與上方公司曝險重疊，不可加總/);
  await checkLayout(page,"iphone-390","issuer-market-amounts");
  await clickWithinContent(page,markets.locator("summary").first());
  await checkLayout(page,"iphone-390","global-etf-exposure-supplement");
  await clickWithinContent(page,panel.locator("summary").first());
  assert.equal(await panel.getAttribute("open"),null);
  console.log("Read-only global ETF exposure supplement PASS");
  await page.getByTestId("shared-exposure-note").waitFor();
  assert.equal(await page.getByRole("button",{name:"移除成分資料",exact:true}).count(),0,"session supplement must not be deletable as saved data");
  await page.getByRole("button",{name:"風險曝險",exact:true}).click();
  await page.getByTestId("shared-exposure-note").waitFor();
  await page.getByText("證券曝險覆蓋 24.44%",{exact:true}).waitFor();
  assert.deepEqual(await read(),before,"shared risk data does not enter storage");
  await page.locator(".app-mobile-nav").getByRole("button",{name:"首頁",exact:true}).click();
  await page.getByTestId("classic-home").waitFor();
  await page.getByTestId("shared-exposure-note").waitFor();
  assert.equal(await page.getByTestId("home-holdings-summary").count(),0,"full portfolio exposure stays in assets");
  assert.deepEqual(await read(),before,"shared home data does not enter storage");
  console.log("Shared home, look-through and risk exposure consistency PASS");

  await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
  await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
  const picker=page.getByRole("combobox",{name:"選擇 ETF",exact:true});
  await picker.locator('option[value="TW:09999A"]').waitFor({state:"attached",timeout:30000});
  await picker.selectOption("TW:09999A");
  const summary=page.getByTestId("global-etf-research-summary");await summary.waitFor();
  assert.equal(await summary.getAttribute("open"),null);
  await clickWithinContent(page,summary.locator("summary").first());
  await clickWithinContent(page,summary.getByText("美股上市關聯核對",{exact:true}));
  const sec=summary.getByTestId("sec-listing-evidence");
  await sec.getByText("上市關聯候選 1/1 檔 · 1.55% 基金權重（非已解析曝險）",{exact:true}).waitFor();
  await checkLayout(page,"iphone-390","sec-listing-candidate");
  await clickWithinContent(page,summary.getByText("美股上市關聯核對",{exact:true}));
  const matrix=summary.getByTestId("global-etf-overlap-matrix");
  assert.equal(await matrix.getByRole("checkbox").count(),2,"PCF excluded from comparison candidates");
  await matrix.getByRole("button",{name:"選取前 2 檔",exact:true}).click();
  await matrix.getByRole("table").waitFor();
  assert.equal(await matrix.getByRole("row").count(),4,"three funds plus header");
  await matrix.getByRole("button",{name:"09999A 與 09998A 已知重疊 9.33%",exact:true}).waitFor();
  const zero=matrix.getByRole("button",{name:"09999A 與 09997A 已知重疊 0.00%",exact:true});
  await clickWithinContent(page,zero);
  assert.match(await matrix.getByTestId("global-etf-matrix-pair").innerText(),/共同台股 0 檔/);
  await checkLayout(page,"iphone-390","etf-global-overlap-matrix");
  assert.deepEqual(await read(),before,"matrix does not modify personal portfolio");
  await matrix.getByRole("button",{name:"清除其他基金",exact:true}).click();
  assert.equal(await matrix.getByRole("table").count(),0);
  console.log("Three-fund same-date matrix and PCF exclusion PASS");
  await page.route("**/data/us-nport-voo.json",route=>route.fulfill({json:{version:1,fundKey:"US:VOO",sourceUrl:"https://www.sec.gov/Archives/edgar/data/36405/000003640526000657/primary_doc.xml",fetchedAt:new Date(Date.now()-1000).toISOString(),sha256:"a".repeat(64),research:{asOf:"2026-09-30",series:"S000002839",netAssets:1000,rows:[{name:"Archived Fixture",title:"Common",isin:"",cusip:"",ticker:"ARCH",country:"US",weightPct:20,valueUsd:200,shares:10}],excluded:4,totalPositions:5,stockWeightPct:20}}}));
  await picker.selectOption("US:VOO");
  const overseas=page.getByTestId("overseas-etf-research");
  await overseas.getByText("海外基金持股來源 · VOO",{exact:true}).waitFor();
  await overseas.getByTestId("nport-archive-ready").waitFor();
  assert.match(await overseas.getByTestId("nport-research-result").innerText(),/20\.00%/,"automatic archive display without local file");
  await checkLayout(page,"iphone-390","nport-archive");
  await clickWithinContent(page,overseas.getByText("讀取官方原始 XML，瀏覽完整申報股票",{exact:true}));
  const nport=(series="S000002839")=>`<edgarSubmission xmlns="http://www.sec.gov/edgar/nport"><headerData><submissionType>NPORT-P</submissionType></headerData><formData><genInfo><regCik>0000036405</regCik><seriesId>${series}</seriesId><repPdDate>${asOf}</repPdDate></genInfo><fundInfo><netAssets>1000</netAssets></fundInfo><invstOrSecs>${Array.from({length:5},(_,i)=>`<invstOrSec><name>Fixture ${i}</name><title>Fixture Common Stock ${i}</title><cusip>TEST${i}</cusip><identifiers><ticker value="TEST${i}"/></identifiers><balance>10</balance><units>NS</units><valUSD>100</valUSD><pctVal>10</pctVal><payoffProfile>Long</payoffProfile><assetCat>EC</assetCat><issuerCat>${i===4?"RF":"CORP"}</issuerCat><invCountry>US</invCountry></invstOrSec>`).join("")}</invstOrSecs></formData></edgarSubmission>`;
  const file=overseas.getByLabel("選擇 NPORT-P XML",{exact:true});
  await file.setInputFiles({name:"fixture.xml",mimeType:"application/xml",buffer:Buffer.from(nport())});
  const parsed=overseas.getByTestId("nport-research-result");
  await parsed.waitFor({timeout:15000});
  assert.match(await parsed.innerText(),/40\.00%/,"file parser does not normalize equity weights");
  assert.match(await parsed.innerText(),/4 筆/,"fund position excluded");
  assert.match(await parsed.innerText(),/1 \/ 5 筆/);
  await parsed.getByLabel("搜尋申報股票").fill("TEST2");
  await parsed.getByText("顯示 1 / 1 筆 · 權重由高至低",{exact:true}).waitFor();
  await checkLayout(page,"iphone-390","nport-local-file");
  await file.setInputFiles({name:"wrong-series.xml",mimeType:"application/xml",buffer:Buffer.from(nport("S000000001"))});
  await overseas.getByRole("alert").getByText("基金 series 或申報人不符",{exact:true}).waitFor();
  assert.equal(await parsed.count(),0,"wrong series clears prior result");
  assert.deepEqual(await read(),before,"historical file import never changes holdings or compositions");
  console.log("Local N-PORT reader, wrong-series rejection and original weights PASS");
  await picker.selectOption("US:QQQM");
  const partial=page.getByTestId("issuer-observation");
  await partial.getByText("官方部分持股 · 2026-11-24",{exact:true}).waitFor();
  assert.match(await partial.innerText(),/46\.32%/);
  assert.match(await partial.innerText(),/10\/105 筆/);
  await clickWithinContent(page,partial.locator("summary").first());
  await partial.getByText("AAPL · Apple",{exact:true}).waitFor();
  await checkLayout(page,"iphone-390","issuer-qqqm-partial");
  await picker.selectOption("TW:009827");
  await partial.getByText("投信定審參考權重 · 2026-11-13",{exact:true}).waitFor();
  assert.match(await partial.innerText(),/64\.89%/);
  assert.match(await partial.innerText(),/非已驗證基金實際持股/);
  assert.deepEqual(await read(),before,"issuer observations never enter local holdings or compositions");
  console.log("Dated issuer partial holdings and rebalance reference remain distinct PASS");
  const directorySearch=page.getByRole("searchbox",{name:"搜尋 ETF 目錄",exact:true});
  await directorySearch.fill("QQQM");
  assert.equal(await picker.inputValue(),"TW:009827","search must not change current selection");
  assert.equal(await picker.locator("option").count(),3,"placeholder, current selection and matching fund only");
  assert.match(await picker.locator('option[value="US:QQQM"]').innerText(),/部分持股/);
  await picker.selectOption("US:QQQM");
  assert.equal(await directorySearch.inputValue(),"");
  await directorySearch.fill("no-such-fund-zz");
  assert.equal(await picker.inputValue(),"US:QQQM");
  assert.equal(await picker.locator("option").count(),2);
  await directorySearch.fill("");
  for(const [density,expected] of [["comfortable",5],["professional",20]]){
   await page.evaluate(mode=>localStorage.setItem("portfoliopilot:density:v1",mode),density);
   await page.reload({waitUntil:"domcontentloaded"});
   await page.locator("html[data-pp-density='"+density+"']").waitFor();
   const homeMode=page.locator('[data-home-presentation="'+density+'"]');
   await homeMode.waitFor();
   await homeMode.getByTestId("home-market-summary").waitFor();
   await homeMode.getByTestId("home-daily-moves").waitFor();
   assert.equal(await homeMode.getByTestId("home-daily-moves").getAttribute("data-initial-limit"),density==="comfortable"?"4":"12");
   assert.equal(await homeMode.getByTestId("home-secondary-lane").count(),density==="professional"?1:0);
   const priority=homeMode.getByTestId("daily-priority");await priority.waitFor();
   assert.equal(await priority.getAttribute("data-priority-mode"),density);
   assert.equal(await priority.getByRole("heading",{name:density==="comfortable"?"下一步：先核對":"風險與資料核對",exact:true}).count(),1);
   assert.equal(await priority.getByTestId("home-risk-metrics").count(),density==="professional"?1:0);
   assert.equal(await page.getByTestId("home-nav-details").count(),density==="professional"?1:0);
   if(density==="comfortable"){
    assert.ok(await priority.evaluate(el=>el.getBoundingClientRect().top<document.querySelector('[data-testid="home-daily-moves"]').getBoundingClientRect().top),"guided next step precedes the full mover list");
    const reveal=page.getByRole("button",{name:"查看資產走勢",exact:true});
    await reveal.click();await page.getByTestId("home-nav-details").waitFor();
    await page.getByRole("button",{name:"收起資產走勢",exact:true}).click();await page.getByTestId("home-nav-details").waitFor({state:"detached"});
   }

   if(density==="professional")assert.equal(await homeMode.getByTestId("home-secondary-lane").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length),1,"phone keeps secondary cards stacked");
   assert.equal(await homeMode.locator('[data-ux-role="home-allocation-details"]').count(),0);
   await checkLayout(page,"iphone-390","home-density-"+density);
   await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
   await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
   const modePicker=page.getByRole("combobox",{name:"選擇 ETF",exact:true});
   await modePicker.locator('option[value="TW:00935"]').waitFor({state:"attached",timeout:30000});
   await modePicker.selectOption("TW:00935");
   const rows=page.getByTestId("etf-constituent-row");
   await rows.first().waitFor();
   assert.equal(await rows.count(),expected,"initial rows follow selected density");
   const tabs=page.getByRole("group",{name:"ETF 研究區段"});
   if(density==="comfortable"){
    assert.equal(await page.getByTestId("etf-composition-compare").count(),0,"comfortable mode does not mount historical cards by default");
    await clickWithinContent(page,tabs.getByRole("button",{name:"總覽",exact:true}));
    await page.getByTestId("etf-composition-compare").waitFor();
   }else await page.getByTestId("etf-composition-compare").waitFor();
   await checkLayout(page,"iphone-390","etf-density-"+density);
   if(density==="professional"){
    const pref=page.getByTestId("etf-research-default");
    assert.equal(await page.getByTestId("etf-research-settings").count(),1);
    assert.equal(await pref.isVisible(),false,"preference controls are initially hidden");
    assert.equal(await page.getByTestId("etf-card-order").isVisible(),false,"card ordering shares the closed settings entry");
    const key="portfoliopilot:etf-research-default:v1";
    await clickWithinContent(page,tabs.getByRole("button",{name:"產業",exact:true}));
    await page.locator("#etf-sector-panel").waitFor();
    await openResearchSettings(page,"etf");
    const before=await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings));
    await clickWithinContent(page,pref.getByRole("button",{name:"將目前區段設為預設",exact:true}));
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"etf-sector-panel");
    const etfSettings=page.getByTestId("etf-research-settings");
    assert.equal(await page.getByTestId("etf-card-order").isVisible(),true,"single disclosure exposes ordering");
    await clickWithinContent(page,etfSettings.locator(":scope > summary"));
    assert.equal(await pref.isVisible(),false,"closing hides preference controls");
    assert.equal(await page.getByTestId("etf-card-order").isVisible(),false,"closing hides ordering controls");
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"etf-sector-panel","closing preserves saved preference");
    await openResearchSettings(page,"etf");
    assert.equal(await pref.isVisible(),true,"reopening restores preference controls");
    await clickWithinContent(page,tabs.getByRole("button",{name:"總覽",exact:true}));
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"etf-sector-panel");
    await modePicker.selectOption("US:QQQM");
    await page.getByTestId("overseas-etf-research").waitFor();
    assert.match(await pref.innerText(),/暫缺所選區段資料/);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"etf-sector-panel","missing composition preserves saved preference");
    await modePicker.selectOption("TW:00935");
    await page.locator("#etf-sector-panel").waitFor();
    assert.equal(await tabs.getByRole("button",{name:"產業",exact:true}).getAttribute("aria-pressed"),"true");
    await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("html[data-pp-density='professional']").waitFor();
    await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await modePicker.locator('option[value="TW:00935"]').waitFor({state:"attached",timeout:30000});
    await modePicker.selectOption("TW:00935");
    await page.locator("#etf-sector-panel").waitFor();
    assert.equal(await tabs.getByRole("button",{name:"產業",exact:true}).getAttribute("aria-pressed"),"true");
    await openResearchSettings(page,"etf");
    await clickWithinContent(page,pref.getByRole("button",{name:"恢復預設區段",exact:true}));
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
    assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings)),before);
    await modePicker.selectOption("US:QQQM");
    await modePicker.selectOption("TW:00935");
    await page.getByTestId("etf-composition-compare").waitFor();
    assert.equal(await tabs.getByRole("button",{name:"總覽",exact:true}).getAttribute("aria-pressed"),"true");
    console.log("Explicit professional ETF default, missing-data fallback, reload and reset PASS");
    const editor=page.getByTestId("etf-card-order");
    const cardKey="portfoliopilot:etf-card-order:v1";
    const cardKeys=()=>page.locator("[data-etf-research-card]").evaluateAll(els=>els.map(el=>el.getAttribute("data-etf-research-card")));
    const defaultCards=["change","contribution","sector","analysis"];
    assert.deepEqual(await cardKeys(),defaultCards);
    await openResearchSettings(page,"etf");
    await clickWithinContent(page,editor.getByRole("button",{name:"上移 產業權重",exact:true}));
    const moved=["change","sector","contribution","analysis"];
    assert.deepEqual(await cardKeys(),moved);
    assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),cardKey),moved);
    assert.ok(await page.getByTestId("etf-constituents-primary").evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector("[data-etf-research-card]"))&Node.DOCUMENT_POSITION_FOLLOWING)));
    await clickWithinContent(page,tabs.getByRole("button",{name:"產業",exact:true}));
    assert.deepEqual(await cardKeys(),["sector"]);
    await clickWithinContent(page,tabs.getByRole("button",{name:"總覽",exact:true}));
    assert.deepEqual(await cardKeys(),moved);
    await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("html[data-pp-density='professional']").waitFor();
    await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await modePicker.locator('option[value="TW:00935"]').waitFor({state:"attached",timeout:30000});
    await modePicker.selectOption("TW:00935");
    await page.getByTestId("etf-composition-compare").waitFor();
    assert.deepEqual(await cardKeys(),moved);
    await openResearchSettings(page,"etf");
    await clickWithinContent(page,editor.getByRole("button",{name:"恢復 ETF 卡片排序",exact:true}));
    assert.deepEqual(await cardKeys(),defaultCards);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),cardKey),null);
    assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings)),before);
    console.log("Professional ETF card order, fixed constituent list, tab filter, reload and reset PASS");
    const collapseKey="portfoliopilot:research-collapsed-cards:v1";
    await page.evaluate(key=>localStorage.setItem(key,'["sector","margin"]'),collapseKey);
    await page.getByRole("button",{name:"標的總覽",exact:true}).click();
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await modePicker.locator('option[value="TW:00935"]').waitFor({state:"attached",timeout:30000});
    await modePicker.selectOption("TW:00935");
    await page.getByTestId("etf-constituents-primary").waitFor();
    const optionalSector=page.getByTestId("optional-research-card").filter({hasText:"產業權重"});
    await optionalSector.waitFor();
    assert.equal(await page.locator("#etf-sector-panel").count(),0);
    await page.locator("#etf-analysis-panel").waitFor();
    await clickWithinContent(page,optionalSector.locator("summary"));
    await page.locator("#etf-sector-panel").waitFor();
    await clickWithinContent(page,optionalSector.locator("summary"));
    await page.locator("#etf-sector-panel").waitFor({state:"detached"});
    await clickWithinContent(page,tabs.getByRole("button",{name:"產業",exact:true}));
    await page.locator("#etf-sector-panel").waitFor();
    assert.equal(await optionalSector.count(),0);
    await page.evaluate(key=>localStorage.removeItem(key),collapseKey);
    console.log("ETF optional sector disclosure and dedicated section PASS");
   }else{
    assert.equal(await page.getByTestId("etf-research-default").count(),0);
    assert.equal(await page.getByTestId("etf-card-order").count(),0);
    assert.equal(await page.getByTestId("etf-research-settings").count(),0,"professional entry absent in other modes");
   }
   await page.getByRole("button",{name:"標的總覽",exact:true}).click();
   const stock=page.getByTestId("company-snapshot-research");
   await stock.getByTestId("stock-research-price-summary").waitFor();
   const stockTabs=stock.getByRole("group",{name:"個股研究分類"});
   assert.equal(await stockTabs.getByRole("button",{name:density==="comfortable"?"總覽":"全部",exact:true}).getAttribute("aria-pressed"),"true");
   const decision=stock.getByTestId("stock-decision-panel");
   await decision.waitFor();
   const chart=stock.getByTestId("stock-research-price-history");
   await chart.waitFor();
   const decisionFirst=await decision.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('[data-testid="stock-research-price-history"]'))&Node.DOCUMENT_POSITION_FOLLOWING));
   assert.equal(decisionFirst,density==="comfortable");
   if(density==="comfortable"){
    assert.equal(await stock.getByRole("heading",{name:"市場與估值",exact:true}).count(),0);
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"財務",exact:true}));
   }
   await stock.getByRole("heading",{name:"市場與估值",exact:true}).waitFor();
   await checkLayout(page,"iphone-390","stock-density-"+density);
   if(density==="professional"){
    const preference=stock.getByTestId("stock-research-default");
    assert.equal(await stock.getByTestId("stock-research-settings").count(),1);
    assert.equal(await preference.isVisible(),false,"preference controls are initially hidden");
    assert.equal(await stock.getByTestId("stock-card-order").isVisible(),false,"card ordering shares the closed settings entry");
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"財務",exact:true}));
    await openResearchSettings(page,"stock");
    const holdingsBefore=await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings));
    await clickWithinContent(page,preference.getByRole("button",{name:"將目前分頁設為預設",exact:true}));
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:stock-research-default:v1")),"financial");
    const stockSettings=stock.getByTestId("stock-research-settings");
    assert.equal(await stock.getByTestId("stock-card-order").isVisible(),true,"single disclosure exposes ordering");
    await clickWithinContent(page,stockSettings.locator(":scope > summary"));
    assert.equal(await preference.isVisible(),false,"closing hides preference controls");
    assert.equal(await stock.getByTestId("stock-card-order").isVisible(),false,"closing hides ordering controls");
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),"portfoliopilot:stock-research-default:v1"),"financial","closing preserves saved preference");
    await openResearchSettings(page,"stock");
    assert.equal(await preference.isVisible(),true,"reopening restores preference controls");
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"總覽",exact:true}));
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:stock-research-default:v1")),"financial","temporary tab navigation must not overwrite the explicit preference");
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await page.getByRole("button",{name:"標的總覽",exact:true}).click();
    await stock.getByRole("heading",{name:"市場與估值",exact:true}).waitFor();
    assert.equal(await stockTabs.getByRole("button",{name:"財務",exact:true}).getAttribute("aria-pressed"),"true");
    await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("html[data-pp-density='professional']").waitFor();
    await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
    await stock.getByRole("heading",{name:"市場與估值",exact:true}).waitFor();
    assert.equal(await stockTabs.getByRole("button",{name:"財務",exact:true}).getAttribute("aria-pressed"),"true","saved preference persists across reload");
    await openResearchSettings(page,"stock");
    await clickWithinContent(page,preference.getByRole("button",{name:"恢復預設分頁",exact:true}));
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:stock-research-default:v1")),null);
    assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings)),holdingsBefore,"preferences must not change holdings");
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await page.getByRole("button",{name:"標的總覽",exact:true}).click();
    await stock.getByTestId("stock-research-price-summary").waitFor();
    assert.equal(await stockTabs.getByRole("button",{name:"全部",exact:true}).getAttribute("aria-pressed"),"true");
    console.log("Explicit professional stock default, reload and reset PASS");
    const editor=stock.getByTestId("stock-card-order");
    const cardKeys=()=>stock.locator("[data-stock-research-card]").evaluateAll(els=>els.map(el=>el.getAttribute("data-stock-research-card")));
    const defaults=["valuation","revenue","revenueHistory","margin","institutional","scanner"];
    assert.deepEqual(await cardKeys(),defaults);
    await openResearchSettings(page,"stock");
    await clickWithinContent(page,editor.getByRole("button",{name:"上移 法人最近 10 個交易日",exact:true}));
    const moved=["valuation","revenue","revenueHistory","institutional","margin","scanner"];
    assert.deepEqual(await cardKeys(),moved);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:stock-card-order:v1"))),moved);
    await stock.getByTestId("stock-decision-panel").waitFor();
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"籌碼",exact:true}));
    assert.deepEqual(await cardKeys(),["institutional","scanner"]);
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"全部",exact:true}));
    assert.deepEqual(await cardKeys(),moved);
    await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("html[data-pp-density='professional']").waitFor();
    await page.locator(".app-mobile-nav").getByRole("button",{name:"研究",exact:true}).click();
    await stock.getByTestId("stock-research-price-summary").waitFor();
    assert.deepEqual(await cardKeys(),moved);
    await openResearchSettings(page,"stock");
    await clickWithinContent(page,editor.getByRole("button",{name:"恢復研究卡片排序",exact:true}));
    assert.deepEqual(await cardKeys(),defaults);
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:stock-card-order:v1")),null);
    assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings)),holdingsBefore);
    console.log("Professional stock card DOM ordering, tab filter, reload and reset PASS");
    await page.evaluate(()=>localStorage.setItem("portfoliopilot:research-collapsed-cards:v1",'["margin"]'));
    await page.getByRole("button",{name:"ETF 深度",exact:true}).click();
    await page.getByRole("button",{name:"標的總覽",exact:true}).click();
    await stock.getByTestId("stock-research-price-summary").waitFor();
    const optionalMargin=stock.getByTestId("optional-research-card").filter({hasText:"最近 3 季單季毛利率"});
    await optionalMargin.waitFor();
    assert.equal(await stock.locator('[data-stock-research-card="margin"]').count(),0);
    await stock.getByTestId("stock-decision-panel").waitFor();
    await stock.locator('[data-stock-research-card="scanner"]').waitFor();
    await clickWithinContent(page,optionalMargin.locator("summary"));
    await stock.locator('[data-stock-research-card="margin"]').waitFor();
    await clickWithinContent(page,optionalMargin.locator("summary"));
    await stock.locator('[data-stock-research-card="margin"]').waitFor({state:"detached"});
    await clickWithinContent(page,stockTabs.getByRole("button",{name:"財務",exact:true}));
    await stock.locator('[data-stock-research-card="margin"]').waitFor();
    assert.equal(await optionalMargin.count(),0);
    await page.evaluate(()=>localStorage.removeItem("portfoliopilot:research-collapsed-cards:v1"));
    console.log("Stock optional margin disclosure and dedicated section PASS");
   }else{
    assert.equal(await stock.getByTestId("stock-research-default").count(),0);
    assert.equal(await stock.getByTestId("stock-card-order").count(),0);
    assert.equal(await stock.getByTestId("stock-research-settings").count(),0,"professional entry absent in other modes");
   }
  }
  console.log("Search selection stability and density-specific research defaults PASS");




 }finally{await ctx.close();}
}
await checkGlobalEtfExposureSupplement();


// Report actual synthetic task timings; no fabricated performance targets or sleeps.
async function measureAssetTaskTiming(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  const page=await ctx.newPage();const start=performance.now();await page.goto(url,{waitUntil:"domcontentloaded"});const home=page.getByTestId("classic-home");await home.waitFor();await home.getByTestId("home-daily-moves").waitFor();const homeMs=performance.now()-start;
  const nav=page.locator(".app-mobile-nav");const portfolioStart=performance.now();await nav.getByRole("button",{name:"投資組合",exact:true}).click();await page.getByTestId("holdings-display-list").waitFor({state:"attached"});await page.getByTestId("asset-trade-actions").waitFor();await page.getByTestId("empty-state").waitFor();const firstPortfolioMs=performance.now()-portfolioStart;
  const tradeStart=performance.now();await page.getByTestId("asset-trade-actions").getByRole("button",{name:"買進",exact:true}).click();await page.getByTestId("quick-trade-form").getByLabel("搜尋買進標的").waitFor();const tradeMs=performance.now()-tradeStart;
  await page.getByRole("button",{name:"關閉",exact:true}).click();await nav.getByRole("button",{name:"首頁",exact:true}).click();await home.waitFor();const warmStart=performance.now();await nav.getByRole("button",{name:"投資組合",exact:true}).click();await page.getByTestId("holdings-display-list").waitFor({state:"attached"});await page.getByTestId("asset-trade-actions").waitFor();await page.getByTestId("empty-state").waitFor();const warmPortfolioMs=performance.now()-warmStart;
  const timings={viewport:"390x844",environment:"headless Chromium; local build, reduced motion; empty local portfolio",homeMs:Math.round(homeMs),tradeEntryMs:Math.round(tradeMs),firstPortfolioMs:Math.round(firstPortfolioMs),warmPortfolioMs:Math.round(warmPortfolioMs),tradeClicks:2,portfolioClicks:1};
  await writeFile("mobile-artifacts/asset-task-timings.json",JSON.stringify(timings,null,2));console.log("Asset task timing",JSON.stringify(timings));
 }finally{await ctx.close();}
}
await measureAssetTaskTiming();

async function checkDailyHomeMoveLimit(page,limit,total){
 const moves=page.getByTestId("home-daily-moves");
 const rows=moves.getByTestId("home-daily-move-row");
 await rows.first().waitFor();
 assert.equal(await moves.getAttribute("data-initial-limit"),String(limit));
 assert.equal(await rows.count(),limit,"initial movers match density");
 const expand=moves.getByRole("button",{name:"顯示全部 "+total+" 檔",exact:true});
 await clickWithinContent(page,expand);
 assert.equal(await rows.count(),total,"all daily movers remain accessible");
 await clickWithinContent(page,moves.getByRole("button",{name:"收合至前 "+limit+" 檔",exact:true}));
 assert.equal(await rows.count(),limit,"collapse restores density-specific limit");
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings.length),total,"presentation does not change holdings");
 console.log("Home daily movers expansion PASS",limit,total);
}

async function measureLargeHoldingList(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await ctx.addInitScript(()=>{localStorage.setItem("portfoliopilot:layout","classic");localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings:Array.from({length:120},(_,i)=>({id:"synthetic-"+i,symbol:"SYN"+String(i).padStart(3,"0"),name:"Synthetic "+i,market:"US",currency:"USD",type:"stock",sector:"未分類",account:"A",quantity:1,price:i+1,averageCost:1,priceSource:"manual"})),journal:[],activities:[],snapshots:[],etfCompositions:[]}));});
  const page=await ctx.newPage();await page.goto(url,{waitUntil:"domcontentloaded"});await page.getByTestId("classic-home").waitFor();await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings.length===120);
  await checkDailyHomeMoveLimit(page,8,120);
  const start=performance.now();await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();const list=page.getByTestId("holdings-display-list");await list.waitFor();const firstMs=Math.round(performance.now()-start);
  assert.equal(await list.locator("[data-holding-motion-id]").count(),50);const pagination=page.getByTestId("holding-row-pagination");await pagination.getByRole("button",{name:"顯示更多持股"}).click();assert.equal(await list.locator("[data-holding-motion-id]").count(),100);await pagination.getByRole("button",{name:"顯示更多持股"}).click();assert.equal(await list.locator("[data-holding-motion-id]").count(),120);await pagination.getByRole("button",{name:"收合清單"}).click();assert.equal(await list.locator("[data-holding-motion-id]").count(),50);
  await page.getByLabel("持股排序").selectOption("name");assert.ok((await list.locator("[data-holding-motion-id]").first().innerText()).includes("SYN000"));assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings.length),120);await checkLayout(page,"synthetic-120","holdings");
  // Changing density is a presentation preference, not a financial mutation.
  for(const [density,expectedRows,expectedColumns] of [["comfortable",20,"gain return"],["professional",50,"prices gain return weight"]]){
   await page.evaluate(mode=>localStorage.setItem("portfoliopilot:density:v1",mode),density);
   await page.reload({waitUntil:"domcontentloaded"});
   await page.locator("html[data-pp-density='"+density+"']").waitFor();
   await page.getByTestId("classic-home").waitFor();
   await checkDailyHomeMoveLimit(page,density==="comfortable"?4:12,120);
   await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();
   const modeList=page.getByTestId("holdings-display-list");
   await modeList.waitFor();
   assert.equal(await modeList.getAttribute("data-display-mode"),"compact");
   assert.equal(await modeList.getAttribute("data-columns"),expectedColumns);
   assert.equal(await modeList.locator("[data-holding-motion-id]").count(),expectedRows);
   if(density==="comfortable"){
    await clickWithinContent(page,modeList.locator("details.workbench-holding-details").first().locator("summary"));
    await modeList.locator("details.workbench-holding-details").first().getByText("持有均價",{exact:true}).waitFor();
    await page.getByTestId("holding-row-pagination").getByRole("button",{name:"顯示更多持股"}).click();
    assert.equal(await modeList.locator("[data-holding-motion-id]").count(),40);
    await page.getByTestId("holding-row-pagination").getByRole("button",{name:"收合清單"}).click();
    assert.equal(await modeList.locator("[data-holding-motion-id]").count(),20);
   }
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings.length),120);
   await checkLayout(page,"iphone-390","holdings-density-"+density);
  }
  await page.getByRole("group",{name:"持股顯示模式"}).getByRole("button",{name:"詳細",exact:true}).click();
  await page.evaluate(()=>localStorage.setItem("portfoliopilot:density:v1","comfortable"));
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator("html[data-pp-density='comfortable']").waitFor();
  await page.getByTestId("classic-home").waitFor();
  await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();
  await page.getByTestId("holdings-display-list").waitFor();
  assert.equal(await page.getByTestId("holdings-display-list").getAttribute("data-display-mode"),"detail","explicit display survives density change");
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings.length),120);
  const typography=await page.getByTestId("holdings-display-list").evaluate(list=>{
   const metric=list.querySelector(".mini-metric"),label=metric?.querySelector("span"),value=metric?.querySelector("strong"),field=document.querySelector('input[aria-label="搜尋持股"]');
   if(!label||!value||!field)throw Error("Missing shared typography targets");
   const l=getComputedStyle(label),v=getComputedStyle(value),i=getComputedStyle(field);
   const probe=value.cloneNode(true);
   probe.textContent="NT$ 123,456,789,012,345.67";
   probe.style.width="72px";
   metric.append(probe);
   const fit=probe.scrollWidth<=probe.clientWidth+1;
   probe.remove();
   return {label:parseFloat(l.fontSize),value:parseFloat(v.fontSize),input:parseFloat(i.fontSize),numeric:v.fontVariantNumeric,wrap:v.overflowWrap,fit};
  });
  assert.ok(typography.label>=13&&typography.value>=16,"comfortable metric hierarchy "+JSON.stringify(typography));
  assert.ok(typography.input>=16,"mobile input text avoids focus zoom");
  assert.match(typography.numeric,/tabular-nums/);
  assert.equal(typography.wrap,"anywhere");
  assert.ok(typography.fit,"long financial value must wrap instead of clipping");
  await checkLayout(page,"iphone-390","holdings-readable-metrics");
  console.log("Shared mobile financial typography and long metric wrapping PASS");
  console.log("Holdings density defaults, pagination and explicit display preference PASS");
  const result={kind:"synthetic demo",totalHoldings:120,initialRows:50,firstMs};await writeFile("mobile-artifacts/large-holdings-timing.json",JSON.stringify(result,null,2));console.log("Large holdings timing",JSON.stringify(result));
 }finally{await ctx.close();}
}
await measureLargeHoldingList();

// Network status is advisory; going offline must not delete local assets.
async function verifyOfflineFeedback(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{const page=await ctx.newPage();await page.goto(url,{waitUntil:"domcontentloaded"});await page.getByTestId("classic-home").waitFor();const before=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}").holdings??[]);await ctx.setOffline(true);await page.getByTestId("offline-notice").waitFor();await page.getByTestId("home-daily-moves").waitFor();assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}").holdings??[]),before);await ctx.setOffline(false);await page.getByTestId("offline-notice").waitFor({state:"detached"});}finally{await ctx.close();}
}
await verifyOfflineFeedback();
const {checkPwaFirstVisitOffline}=await import("./pwa-first-visit-mobile-smoke.mjs");
await checkPwaFirstVisitOffline(browser,url);

async function checkHomeDeferredRevenue(){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await context.newPage(),requests=[];
  page.on("request",r=>requests.push(new URL(r.url()).pathname));
  const start=Date.now();
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"投資總覽",exact:true}).waitFor();
  const daily=page.locator('[data-ux-role="daily-drivers-details"]');
  await daily.waitFor();
  const sync=daily.locator("xpath=../..").getByRole("button",{name:"重新同步",exact:true});
  await sync.waitFor();
  const readyMs=Date.now()-start;
  const count=()=>requests.filter(p=>p.endsWith("/tw-revenue.json")).length;
  assert.equal(count(),0,"revenue is not necessary for home summary");
  const before=await page.evaluate(()=>performance.getEntriesByType("resource").filter(x=>new URL(x.name).pathname.includes("/data/")).map(x=>({path:new URL(x.name).pathname,transferBytes:x.transferSize,durationMs:Math.round(x.duration)})));
  const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/tw-revenue.json")&&r.ok());
  await clickWithinContent(page,daily.locator(":scope > summary"));
  await response;
  await daily.getByText("持股相關族群",{exact:true}).waitFor();
  assert.equal(count(),1,"first detail expansion requests revenue once");
  await clickWithinContent(page,daily.locator(":scope > summary"));
  await clickWithinContent(page,daily.locator(":scope > summary"));
  assert.equal(count(),1,"immediate reopen reuses shared catalogue");
  const after=await page.evaluate(()=>performance.getEntriesByType("resource").filter(x=>new URL(x.name).pathname.includes("/data/")).map(x=>({path:new URL(x.name).pathname,transferBytes:x.transferSize,durationMs:Math.round(x.duration)})));
  console.log("Home deferred revenue PASS",JSON.stringify({readyMs,beforeRequests:before.length,beforeBytes:before.reduce((s,r)=>s+r.transferBytes,0),afterRequests:after.length,afterBytes:after.reduce((s,r)=>s+r.transferBytes,0),revenue:after.filter(r=>r.path.endsWith("/tw-revenue.json"))}));
 }finally{await context.close();}
}
await checkHomeDeferredRevenue();

async function checkMarketQualityRetry(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"Asia/Taipei"});
  try {
    const page=await ctx.newPage();
    const quotePath=u=>u.pathname.endsWith("/data/tw-quotes.json");
    const indexPath=u=>u.pathname.endsWith("/data/tw-price-history/index.json");
    let indexUnavailable=true;
    await page.route(quotePath,r=>r.fulfill({json:{generatedAt:"2025-01-03T08:00:00Z",sources:[],quotes:[{market:"TWSE",code:"2330",name:"fixture",date:"2025-01-03",close:100},{market:"TPEx",code:"1234",name:"fixture",date:"2025-01-02",close:50}]}}));
    await page.route(indexPath,r=>indexUnavailable?r.fulfill({status:503,body:"fixture unavailable"}):r.fulfill({json:{version:1,generatedAt:"2025-01-03T08:00:00Z",calendarDays:700,startDate:"2025-01-02",endDate:"2025-01-03",targetEndDate:"2025-01-03",markets:{TWSE:{symbols:1,points:10,buckets:1,candles:9},TPEx:{symbols:1,points:10,buckets:1,candles:8}},failed:[]}}));
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"投資總覽"}).waitFor();
    await page.locator(".app-mobile-nav").getByRole("button",{name:"我的",exact:true}).click();
    await page.getByRole("heading",{name:"設定與資料"}).waitFor();
    const marketQuality=page.getByTestId("market-data-quality");
    assert.equal(await marketQuality.getAttribute("open"),null,"market diagnostics default collapsed");
    try {
      await marketQuality.locator(":scope > summary").click();
      await marketQuality.getByText("歷史行情範圍未確認",{exact:true}).waitFor();
      await marketQuality.getByText("2025-01-03",{exact:true}).waitFor();
      indexUnavailable=false;
      await marketQuality.getByRole("button",{name:"重新檢查"}).click();
      await marketQuality.getByText("85.00%",{exact:true}).waitFor();
      await marketQuality.getByText("還原權息：未開放",{exact:true}).waitFor();
      await checkLayout(page,"390-quality-fixture","market-quality-expanded");
      console.log("Market quality partial failure and retry PASS");
      await marketQuality.locator(":scope > summary").click();
    } finally {
      await page.unroute(quotePath);
      await page.unroute(indexPath);
    }
  } finally { await ctx.close(); }
}
await checkMarketQualityRetry();

async function checkSnapshotRecoveryAndTabs(){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  await context.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1")!==null)return;
   const key=(offset)=>{const d=new Date();d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:theme","light");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[],journal:[],activities:[],snapshots:[{date:key(-3),total:100,cost:90,gain:10,usdTwd:32},{date:key(-1),total:120,cost:90,gain:30,usdTwd:32}]}));
  });
  const first=await context.newPage();
  await first.goto(url,{waitUntil:"domcontentloaded"});
  await first.getByTestId("snapshot-gap-notice").waitFor();
  assert.match(await first.getByTestId("snapshot-gap-notice").innerText(),/缺 1 日資產淨值/);
  const second=await context.newPage();
  await second.goto(url,{waitUntil:"domcontentloaded"});
  await second.getByTestId("snapshot-gap-notice").waitFor();
  const prior=await first.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  const missingDate=await first.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-2);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
  await first.locator(".app-mobile-nav").getByRole("button",{name:"我的",exact:true}).click();
  const tools=first.locator('[data-ux-role="settings-data-tools"]');await tools.locator(":scope > summary").click();
  await first.getByRole("button",{name:"僅補回歷史淨值"}).waitFor();
  first.once("dialog",d=>d.accept());
  await tools.locator('input[type="file"][accept="application/json,.json"]').first().setInputFiles({name:"old-backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...prior,usdTwd:99,snapshots:[{date:missingDate,total:110,cost:90,gain:20,usdTwd:31}]}))});
  await first.waitForFunction(d=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.some(s=>s.date===d&&s.total===110),missingDate);
  const saved=await first.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.usdTwd,32,"snapshot-only restore must retain current FX");
  assert.deepEqual(saved.holdings,prior.holdings);assert.deepEqual(saved.activities,prior.activities);
  await second.getByText("另一個分頁已更新資料",{exact:true}).waitFor();
  await second.locator(".app-mobile-nav").getByRole("button",{name:"我的",exact:true}).click();
  const fx=second.locator('[data-ux-role="settings-fx"]');await fx.locator("summary").click();
  await fx.locator('input[type="number"]').fill("35");await fx.locator('input[type="number"]').press("Enter");
  assert.equal(await second.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).usdTwd),32,"stale page must not overwrite");
  await second.getByRole("button",{name:"重新整理",exact:true}).click();
  await second.getByRole("heading",{name:"投資總覽",exact:true}).waitFor();
  assert.equal(await second.getByTestId("snapshot-gap-notice").count(),0,"recovered date closes chart gap");
  console.log("Historical snapshot recovery and two-tab conflict PASS");
 }finally{await context.close();}
}
await checkSnapshotRecoveryAndTabs();

async function checkBackupRestorePreview(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  await ctx.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[],journal:[],activities:[],snapshots:[]}));
  });
  const page=await ctx.newPage();await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"投資總覽"}).waitFor();
  await page.locator(".app-mobile-nav").getByRole("button",{name:"我的",exact:true}).click();
  const tools=page.locator('[data-ux-role="settings-data-tools"]');await tools.locator(":scope > summary").click();
  const input=tools.locator('input[type="file"][accept="application/json,.json"]').nth(1);
  const prior=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  const file={name:"test-restore.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({version:18,exportedAt:"2026-12-01T00:00:00Z",state:{...prior,usdTwd:34}}))};
  await input.setInputFiles(file);
  const preview=page.getByTestId("backup-restore-preview");
  await preview.waitFor();
  assert.equal(await preview.getByRole("button",{name:"確認覆蓋還原"}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).usdTwd),32);
  const categories=page.getByRole("group",{name:"設定分類捷徑"});
  assert.equal(await categories.getByRole("button").count(),4);
  await categories.getByRole("button",{name:"個人化",exact:true}).click();
  assert.equal(await preview.isVisible(),true,"pending restore stays visible outside data category");
  assert.equal(await preview.getByRole("button",{name:"確認覆蓋還原"}).isDisabled(),true);
  assert.equal(await page.locator("#settings-trust").isVisible(),false);
  await categories.getByRole("button",{name:"系統",exact:true}).click();
  assert.equal(await preview.isVisible(),true,"pending restore survives another category change");
  await page.locator("#settings-fx").waitFor();
  assert.equal(await page.locator("#settings-danger").getAttribute("open"),null,"system grouping must not open destructive tools");
  await categories.getByRole("button",{name:"資料",exact:true}).click();
  await page.locator("#settings-trust").waitFor();
  assert.equal(await page.locator("#settings-appearance").isVisible(),false);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).usdTwd),32,"category changes never commit restore");
  await checkLayout(page,"390-restore-fixture","backup-restore-preview");
  await preview.getByRole("button",{name:"取消還原"}).click();
  assert.equal(await preview.count(),0);
  await input.setInputFiles(file);
  await preview.waitFor();
  await preview.getByRole("checkbox").check();
  await preview.getByRole("button",{name:"確認覆蓋還原"}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).usdTwd===34);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:before-replace:v1")).usdTwd),32);
  await page.evaluate(()=>localStorage.setItem("portfoliopilot:density:v1","comfortable"));
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator("html[data-pp-density='comfortable']").waitFor();
  await page.getByRole("heading",{name:"投資總覽"}).waitFor();
  await page.locator(".app-mobile-nav").getByRole("button",{name:"我的",exact:true}).click();
  const settings=page.locator(".pp-settings-grid");
  await settings.waitFor();
  assert.equal(await settings.getAttribute("data-settings-focus"),"appearance","comfortable starts with personalization");
  await page.locator("#settings-appearance").waitFor();
  assert.equal(await page.locator("#settings-data").isVisible(),false);
  await checkLayout(page,"390-restore-fixture","comfortable-settings");
  await page.getByRole("group",{name:"設定分類捷徑"}).getByRole("button",{name:"資料",exact:true}).click();
  await page.getByRole("button",{name:"匯出完整 JSON 備份",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).usdTwd),34);
  console.log("Backup comparison, cancel, explicit restore and checkpoint PASS");
 }finally{await ctx.close();}
}
await checkBackupRestorePreview();

async function checkAssetFirstTrade(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.addInitScript(()=>{if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"q-h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"券商A",quantity:10,price:110,averageCost:100};
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[]}));
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.locator(".app-mobile-nav").getByRole("button",{name:"資產",exact:true}).click();
  const actions=page.getByTestId("asset-trade-actions");await actions.waitFor();
  await actions.getByRole("button",{name:"賣出",exact:true}).click();
  let form=page.getByTestId("quick-trade-form");await form.getByLabel("成交股數").fill("4");await form.getByLabel("成交價格").fill("120");
  assert.match(await form.getByTestId("quick-trade-realized").innerText(),/\+TWD 80/);
  await form.getByRole("button",{name:"確認記錄賣出"}).click();
  await page.getByTestId("asset-realized-pnl").getByText("+TWD 80.00",{exact:true}).waitFor();
  let saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings.find(h=>h.id==="q-h").quantity,6);assert.equal(saved.holdings.filter(h=>h.type==="cash").length,0);assert.equal(saved.activities[0].settlement.deltaTwd,480);assert.equal(saved.activities[0].settlement.status,"untracked");assert.equal(saved.activities.length,1);
  await actions.getByRole("button",{name:"買進",exact:true}).click();form=page.getByTestId("quick-trade-form");
  await form.getByLabel("成交股數").fill("10");await form.getByLabel("成交價格").fill("100");
  assert.ok(await form.getByRole("button",{name:"確認記錄買進"}).isEnabled(),"Taiwan execution requires no funding");
  assert.equal(await form.getByLabel("今日實際入金").count(),0);
  await form.getByTestId("quick-trade-settlement").waitFor();
  await form.getByRole("button",{name:"確認記錄買進"}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).activities.length===2);
  saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings.find(h=>h.id==="q-h").quantity,16);assert.equal(saved.holdings.filter(h=>h.type==="cash").length,0);assert.deepEqual(saved.activities.map(a=>a.type),["sell","buy"]);assert.equal(saved.activities.at(-1).settlement.deltaTwd,-1000);assert.equal(saved.activities.at(-1).settlement.status,"untracked");assert.equal(saved.snapshots.at(-1).total,saved.holdings.reduce((sum,h)=>sum+h.price*h.quantity,0));
  await checkLayout(page,"iphone-390","asset-first-trade");
  console.log("Asset-first buy/sell, realized PnL and no forced funding PASS");
  // Latest managed buy correction is an atomic replacement, not a second trade.
  await page.locator(".app-mobile-nav").getByRole("button",{name:"紀錄",exact:true}).click();
  const edit=page.getByRole("button",{name:"更正交易",exact:true});
  await edit.waitFor();
  assert.equal(await edit.count(),1,"only last same-day managed trade is editable");
  await edit.click();
  const correction=page.getByRole("dialog",{name:"更正交易"});
  await correction.getByLabel("成交股數").fill("9");
  await correction.getByText("更正後股數：15",{exact:true}).waitFor();
  page.once("dialog",d=>d.accept());
  await correction.getByRole("button",{name:"確認更正交易"}).click();
  await correction.getByText("交易已更正，持股、交割或現金紀錄與損益已同步更新。",{exact:true}).waitFor();
  await correction.getByRole("button",{name:"關閉"}).click();
  saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.activities.length,2);
  assert.equal(saved.activities.at(-1).quantity,9);
  assert.equal(saved.holdings.find(h=>h.id==="q-h").quantity,15);
  assert.equal(saved.holdings.filter(h=>h.type==="cash").length,0);assert.equal(saved.activities.at(-1).settlement.deltaTwd,-900);assert.equal(saved.activities.at(-1).settlement.status,"untracked");
  console.log("Atomic latest trade correction PASS");
  const review=page.getByTestId("decision-review");
  await review.waitFor();
  const reviewToggle=review.getByRole("button",{name:/投資決策回顧/});
  assert.equal(await reviewToggle.getAttribute("aria-expanded"),"false");
  await clickWithinContent(page,reviewToggle);
  await review.getByText("納入 1 筆 · 排除 0 筆（未連動 0、異常或未來 0）",{exact:true}).waitFor();
  assert.match(await review.innerText(),/100\.00%/);
  await review.getByLabel("決策回顧期間").selectOption("year");
  assert.match(await review.innerText(),/納入 1 筆/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).activities.length),2);
  await checkLayout(page,"iphone-390","decision-review");
  console.log("Verified decision review, period filter and read-only ledger PASS");


 }finally{await ctx.close();}
}
await checkAssetFirstTrade();
await (await import("./quick-trade-ux-smoke.mjs")).checkQuickTradeRecordSafety(browser,url);
async function checkTrackedTaiwanSettlement(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"settle-h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",account:"券商A",quantity:10,price:110,averageCost:100,priceSource:"manual"};
   const cash={id:"settle-c",symbol:"CASH-TWD",name:"台幣現金",market:"TW",type:"cash",currency:"TWD",sector:"現金",account:"券商A",quantity:1,price:3000,averageCost:3000};
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h,cash],journal:[],activities:[],snapshots:[]}));
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator(".app-mobile-nav").getByRole("button",{name:"資產",exact:true}).click();
  await page.getByTestId("asset-trade-actions").getByRole("button",{name:"買進",exact:true}).click();
  const form=page.getByTestId("quick-trade-form");
  await form.getByLabel("成交股數").fill("5");await form.getByLabel("成交價格").fill("100");
  assert.equal(await form.getByLabel("今日實際入金").count(),0);
  await form.getByRole("button",{name:"確認記錄買進"}).click();
  await page.getByTestId("asset-pending-adjustment").waitFor();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).activities.length===1);
  const before=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(before.activities[0].settlement.status,"pending");
  assert.equal(before.holdings.find(h=>h.id==="settle-c").price,3000);
  const expected=before.holdings.reduce((s,h)=>s+h.price*h.quantity,0)-500;
  assert.equal(before.snapshots.at(-1).total,expected);
  const assetValue=await page.getByTestId("holdings-networth").innerText();
  await page.locator(".app-mobile-nav").getByRole("button",{name:"今日",exact:true}).click();
  await page.getByTestId("workbench-networth").waitFor();
  assert.equal(await page.getByTestId("workbench-networth").innerText(),assetValue,"asset and home NAV agree");
  // Simulate a previous-day execution in this isolated test fixture only.
  await page.evaluate(()=>{const key="portfoliopilot:v1",s=JSON.parse(localStorage.getItem(key)),d=new Date();d.setDate(d.getDate()-3);s.activities[0].date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");localStorage.setItem(key,JSON.stringify(s));});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator(".app-mobile-nav").getByRole("button",{name:"紀錄",exact:true}).click();
  const reconciliation=page.getByTestId("settlement-reconciliation");await reconciliation.waitFor();
  await reconciliation.locator("summary").click();
  page.once("dialog",d=>d.accept());
  await reconciliation.getByRole("button",{name:"確認已交割",exact:true}).click();
  await reconciliation.waitFor({state:"hidden"});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).activities.length===2);
  const after=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.deepEqual(after.activities.map(a=>a.type),["buy","settlement"]);
  assert.equal(after.holdings.find(h=>h.id==="settle-c").price,2500);
  assert.equal(after.snapshots.at(-1).total,expected);
  console.log("Tracked Taiwan settlement, NAV agreement and no duplicate debit PASS");
 }finally{await ctx.close();}
}
await checkTrackedTaiwanSettlement();

async function checkManualHistoryCorrection(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.addInitScript(()=>{if(localStorage.getItem("portfoliopilot:v1"))return;
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[],journal:[],snapshots:[],activities:[{id:"manual-history",date:"2020-01-02",type:"buy",symbol:"2330",amount:1002,currency:"TWD",fxRate:1,quantity:10,price:100,note:"original",account:"A",historicalTrade:{mode:"ledger_only",market:"TW",fee:2,tax:0}}]}));
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator(".app-mobile-nav").getByRole("button",{name:"紀錄",exact:true}).click();
  await clickWithinContent(page,page.getByRole("button",{name:"更正歷史補登",exact:true}));
  const form=page.getByRole("dialog",{name:"更正歷史補登"});
  await form.getByLabel("成交股數").fill("12");
  await form.getByLabel("成交價格").fill("110");
  await form.getByLabel("手續費").fill("3");
  await form.getByLabel("備註").fill("corrected");
  assert.match(await form.getByRole("status").innerText(),/1,323/);
  const before=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(before.activities[0].amount,1002);
  page.once("dialog",d=>d.accept());
  await form.getByRole("button",{name:"確認更正歷史補登"}).click();
  await form.getByText("歷史補登已更正，未修改持股、現金或淨值快照。",{exact:true}).waitFor();
  const after=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(after.activities.length,1);assert.equal(after.activities[0].id,"manual-history");
  assert.equal(after.activities[0].amount,1323);assert.equal(after.activities[0].quantity,12);
  assert.deepEqual(after.holdings,before.holdings);assert.deepEqual(after.snapshots,before.snapshots);
  console.log("Manual history correction preview and persistence without balance mutation PASS");
 }finally{await ctx.close();}
}
await checkManualHistoryCorrection();
await (await import("./corporate-action-mobile-smoke.mjs")).checkCorporateActionPrice(browser,url);
async function checkAutomaticDailyNav(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
   const h={id:"s",symbol:"2330",name:"台積電",type:"stock",market:"TW",currency:"TWD",quantity:2,price:999,averageCost:100,sector:"半導體",priceSource:"TWSE",priceAsOf:day(-2)};
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:day(-2),total:200,cost:200,gain:0,usdTwd:32,inventoryKey:JSON.stringify([["s","TW","2330","stock","TWD","",2,100]])}]}));
  });
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),async route=>{
   const d=new Date();d.setDate(d.getDate()-1);const date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
   await route.fulfill({json:{generatedAt:new Date().toISOString(),sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date,close:120}]}});
  });
  await page.route("**/data/tw-price-history/**",route=>route.fulfill({status:503,body:"fixture unavailable"}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  try{await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.some(s=>s.origin==="reconstructed"&&s.total===240),null,{timeout:30000});}catch(error){console.error("NAV fixture diagnostics",await page.evaluate(()=>({storage:JSON.parse(localStorage.getItem("portfoliopilot:v1")),recovery:document.querySelector("[data-testid=daily-nav-recovery]")?.textContent,body:document.body.innerText.slice(0,1500)})));throw error;}
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings[0].price,120,"independent foreground marking uses latest verified close");
  assert.equal(saved.holdings[0].quantity,2,"history and price marking never change quantities");
  assert.equal(saved.holdings[0].averageCost,100,"history and price marking never change cost");
  assert.equal(saved.activities.length,0,"no fabricated trades");
  assert.equal(saved.snapshots.filter(s=>s.origin==="reconstructed").length,1);
  await page.reload({waitUntil:"domcontentloaded"});await page.locator("[data-storage-ready=true]").waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.filter(s=>s.origin==="reconstructed").length),1,"idempotent on reload");
  const slider=page.getByRole("slider",{name:"查看資產日期"});await slider.waitFor();
  await slider.focus();await slider.press("Home");await slider.press("ArrowRight");
  await page.getByTestId("asset-selected-value").getByText("歷史收盤回推",{exact:false}).waitFor();
  console.log("Automatic missed-day NAV recovery PASS");
 }finally{await ctx.close();}
}
await checkAutomaticDailyNav();
// The user can leave the app on Assets all day; no home visit or manual sync.
async function checkForegroundNavRefreshOutsideHome(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:"Asia/Taipei",serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.clock.install({time:new Date("2026-12-31T07:00:00Z")});
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"s",symbol:"2330",name:"台積電",type:"stock",market:"TW",currency:"TWD",quantity:2,price:120,averageCost:100,sector:"半導體",priceSource:"TWSE",priceAsOf:"2026-12-30"};
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:"2026-12-30",total:240,cost:200,gain:40,usdTwd:32,inventoryKey:JSON.stringify([["s","TW","2330","stock","TWD","",2,100]])}]}));
  });
  let updated=false;
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),route=>route.fulfill({json:{generatedAt:updated?"2026-12-31T07:10:00Z":"2026-12-30T07:10:00Z",sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:updated?"2026-12-31":"2026-12-30",close:updated?130:120}]}}));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.locator("[data-storage-ready=true]").waitFor();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.some(x=>x.date==="2026-12-31"));
  await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();
  await page.getByRole("heading",{name:"投資組合",exact:true}).first().waitFor();
  updated=true;
  await page.clock.fastForward(15*60*1000+3000);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings[0].price===130,null,{timeout:15000});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings[0].quantity,2);assert.equal(saved.holdings[0].averageCost,100);
  assert.equal(saved.snapshots.at(-1).date,"2026-12-31");assert.equal(saved.snapshots.at(-1).total,260);
  assert.equal(saved.snapshots.at(-1).provisional,undefined);assert.equal(saved.activities.length,0);
  console.log("Foreground NAV updates outside home without manual sync PASS");
 }finally{await ctx.close();}
}
await checkForegroundNavRefreshOutsideHome();
// A long weekend must be reconstructed from the actual prior shared close, not
// from a fabricated Friday/holiday quote. The fixture never touches real holdings.
async function checkScheduledClosureNavRecovery(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:"Asia/Taipei",serviceWorkers:"block"});
 try{
  const page=await ctx.newPage();
  await page.clock.install({time:new Date("2027-01-04T02:00:00Z")});
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"s",symbol:"2330",name:"台積電",type:"stock",market:"TW",currency:"TWD",quantity:2,price:120,averageCost:100,sector:"半導體",priceSource:"TWSE",priceAsOf:"2026-12-31"};
   localStorage.setItem("portfoliopilot:layout","classic");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:"2026-12-31",total:240,cost:200,gain:40,usdTwd:32,inventoryKey:JSON.stringify([["s","TW","2330","stock","TWD","",2,100]])}]}));
  });
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),route=>route.fulfill({json:{generatedAt:"2026-12-31T07:00:00Z",sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:"2026-12-31",close:120}]}}));
  await page.route("**/data/tw-price-history/**",route=>route.fulfill({status:503,body:"fixture unavailable"}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.filter(s=>s.origin==="reconstructed").length===3,null,{timeout:30000});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.deepEqual(saved.snapshots.filter(s=>s.origin==="reconstructed").map(s=>[s.date,s.priceDate,s.total,s.cost]),["2027-01-01","2027-01-02","2027-01-03"].map(date=>[date,"2026-12-31",240,200]));
  assert.equal(saved.holdings[0].quantity,2);assert.equal(saved.holdings[0].averageCost,100);assert.equal(saved.activities.length,0);
  await page.reload({waitUntil:"domcontentloaded"});await page.locator("[data-storage-ready=true]").waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.filter(s=>s.origin==="reconstructed").length),3,"idempotent on reload");
  console.log("Scheduled holiday and long-weekend NAV recovery PASS");
 }finally{await ctx.close();}
}
await checkScheduledClosureNavRecovery();

async function checkNavAxisAndLegacy(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"Asia/Taipei"});
 try{
  const page=await ctx.newPage();
  const day=(offset)=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const get=t=>Number(parts.find(p=>p.type===t).value);return new Date(Date.UTC(get("year"),get("month")-1,get("day")+offset)).toISOString().slice(0,10);};
  const dates=[day(-3),day(-2),day(-1),day(0)];
  await page.addInitScript((dates)=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:theme","tradescope");
   const h={id:"s",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",quantity:2,price:130,averageCost:100,sector:"半導體",priceSource:"TWSE",priceAsOf:dates[1]};
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:dates[0],total:200,cost:200,gain:0,usdTwd:32},{date:dates[1],total:260,cost:200,gain:60,usdTwd:32}]}));
  },dates);
  const generation=new Date().toISOString();
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),r=>r.fulfill({json:{generatedAt:generation,sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:dates[3],close:150}]}}));
  await page.route(u=>u.pathname.includes("/data/tw-price-history/"),r=>{
   const file=new URL(r.request().url()).pathname.split("/").at(-1);
   if(file==="index.json")return r.fulfill({json:{version:1,generatedAt:generation,calendarDays:400,startDate:dates[0],endDate:dates[3],targetEndDate:dates[3],markets:{TWSE:{symbols:1,points:4,buckets:1},TPEx:{symbols:0,points:0,buckets:0}},failed:[],tradingDates:dates}});
   if(file==="twse-23.json")return r.fulfill({json:{version:1,generatedAt:generation,market:"TWSE",prefix:"23",startDate:dates[0],endDate:dates[3],securities:{"2330":{name:"台積電",points:[[dates[0],100],[dates[1],130],[dates[2],120],[dates[3],150]]}}}});
   return r.fulfill({status:404,body:"not fixture"});
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  const selected=page.getByTestId("asset-selected-value");await selected.waitFor();
  const ticks=page.getByTestId("nav-date-tick");
  try{await ticks.first().waitFor({timeout:15000});}catch(e){console.error("NAV axis fixture diagnostics",await page.evaluate(()=>({layout:document.documentElement.className,snapshot:JSON.parse(localStorage.getItem("portfoliopilot:v1"))?.snapshots,chart:document.querySelector(".recharts-wrapper")?.outerHTML.slice(0,1500),body:document.body.innerText.slice(0,1500)})));throw e;}
  assert.deepEqual(await ticks.allTextContents(),dates.map(d=>d.slice(5)),"calendar labels must be unique and aligned before recovery");
  const confirm=page.getByRole("button",{name:"確認並補算缺漏日期"});await confirm.waitFor();
  const preview=page.getByTestId("nav-review-preview");await preview.waitFor();
  assert.match(await preview.innerText(),/台積電/);assert.match(await preview.innerText(),/2 × NT\$\s*120\.00 = NT\$\s*240\.00/);
  assert.ok(await page.evaluate(date=>!JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.some(s=>s.date===date),dates[2]),"preview must not write before confirmation");
  page.once("dialog",d=>d.accept());await confirm.click();
  await page.waitForFunction(date=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.some(s=>s.date===date&&s.total===240&&s.origin==="reconstructed"),dates[2]);
  assert.deepEqual(await ticks.allTextContents(),dates.map(d=>d.slice(5)));
  const recovered=await page.evaluate(date=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.find(s=>s.date===date),dates[2]);assert.equal(recovered.priceDate,dates[2]);assert.equal(recovered.inventoryBasis,"confirmed_inventory");
  await page.getByRole("slider",{name:"查看資產日期"}).focus();await page.keyboard.press("End");await page.keyboard.press("ArrowLeft");
  assert.ok((await selected.innerText()).includes(dates[2]));assert.match(await selected.innerText(),/240[\s\S]*歷史收盤回推/);
  const dateLabel=selected.getByTestId("nav-selected-date"),amount=selected.getByTestId("nav-selected-amount");
  const previous=selected.getByRole("button",{name:"上一筆資產日期",exact:true});
  const next=selected.getByRole("button",{name:"下一筆資產日期",exact:true});
  await previous.click();
  assert.ok((await dateLabel.innerText()).includes(dates[1]));
  assert.match(await amount.innerText(),/260\.00/);
  await next.click();
  assert.ok((await dateLabel.innerText()).includes(dates[2]));
  assert.match(await amount.innerText(),/240\.00/);
  await next.click();
  assert.equal(await next.isDisabled(),true);
  const chart=page.locator(".recharts-wrapper").filter({has:ticks.first()}).first();
  await chart.scrollIntoViewIfNeeded();
  // A vertical SVG line has zero geometric width. Playwright's visibility
  // predicate is not appropriate here: assert the actual drawn line geometry,
  // nontransparent stroke and alignment with the selected calendar date.
  async function assertNavReferenceLine(index){
   const line=chart.locator(".recharts-reference-line line").first();
   await line.waitFor({state:"attached"});
   const geometry=await line.evaluate((el,index)=>{
    const svg=el.ownerSVGElement, tick=svg?.querySelectorAll('[data-testid="nav-date-tick"]')[index];
    const matrix=el.getScreenCTM();
    const x1=Number(el.getAttribute("x1")),x2=Number(el.getAttribute("x2")),y1=Number(el.getAttribute("y1")),y2=Number(el.getAttribute("y2"));
    const s=getComputedStyle(el),parent=getComputedStyle(el.parentElement);
    const p=svg?.createSVGPoint();
    if(!p||!matrix||!tick)return null;
    p.x=x1;p.y=y1;
    const screen=p.matrixTransform(matrix),bounds=tick.getBoundingClientRect();
    return {x1,x2,y1,y2,screenX:screen.x,tickX:bounds.x+bounds.width/2,stroke:s.stroke,strokeWidth:parseFloat(s.strokeWidth),strokeOpacity:parseFloat(s.strokeOpacity),visibility:s.visibility,display:s.display,parentDisplay:parent.display};
   },index);
   assert.ok(geometry,"reference line and selected tick must exist");
   assert.ok(Math.abs(geometry.x1-geometry.x2)<.1&&Math.abs(geometry.y2-geometry.y1)>20,"reference line must be a nonempty vertical segment "+JSON.stringify(geometry));
   assert.ok(geometry.stroke!=="none"&&geometry.strokeWidth>0&&geometry.strokeOpacity>0&&geometry.visibility==="visible"&&geometry.display!=="none"&&geometry.parentDisplay!=="none","reference line must have a visible stroke "+JSON.stringify(geometry));
   assert.ok(Math.abs(geometry.screenX-geometry.tickX)<3,"reference line must align with selected date "+JSON.stringify(geometry));
  }
  await assertNavReferenceLine(3);
  const tickBounds=await ticks.nth(1).boundingBox();
  const gridBounds=await chart.locator(".recharts-cartesian-grid").boundingBox();
  assert.ok(tickBounds&&gridBounds,"real plotted coordinates required");
  const tapX=tickBounds.x+tickBounds.width/2,tapY=gridBounds.y+gridBounds.height/2;
  assert.ok(await chart.evaluate((el,{x,y})=>el.contains(document.elementFromPoint(x,y)),{x:tapX,y:tapY}),"tap must reach chart, not a sticky overlay");
  await page.touchscreen.tap(tapX,tapY);
  try{await page.waitForFunction(date=>document.querySelector('[data-testid="nav-selected-date"]')?.textContent.includes(date),dates[1],{timeout:5000});}catch(error){
   console.error("NAV tap diagnostic",await chart.evaluate(el=>({rect:el.getBoundingClientRect().toJSON(),ticks:[...el.querySelectorAll('[data-testid="nav-date-tick"]')].map(t=>({time:t.getAttribute("data-nav-time"),rect:t.getBoundingClientRect().toJSON()})),selected:document.querySelector('[data-testid="nav-selected-date"]')?.textContent,reference:el.querySelector(".recharts-reference-line line")?.getBoundingClientRect().toJSON()})));
   throw error;
  }
  assert.match(await amount.innerText(),/260\.00/);
  await assertNavReferenceLine(1);
  const difference=selected.getByTestId("nav-observed-change");
  assert.match(await difference.innerText(),/60\.00/);
  assert.match(await difference.innerText(),/非投資報酬率/);
  await next.click();
  assert.match(await difference.innerText(),/20\.00/);
  await assertNavReferenceLine(2);
  assert.match(await chart.evaluate(el=>getComputedStyle(el).touchAction),/pan-y/);

  assert.deepEqual(await page.evaluate(date=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).snapshots.find(s=>s.date===date),dates[2]),recovered,"chart selection must not rewrite reconstructed NAV");
  await checkLayout(page,"iphone-390","nav-axis-legacy-recovery");
  console.log("NAV exact historical bucket (not current quote), preview, confirmed persistence and calendar axis PASS");
 }finally{await ctx.close();}
}
await checkNavAxisAndLegacy();
async function checkHomeQuoteWithoutGap(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"Asia/Taipei"});
 try{
  const day=(offset)=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const get=t=>Number(parts.find(p=>p.type===t).value);return new Date(Date.UTC(get("year"),get("month")-1,get("day")+offset)).toISOString().slice(0,10);};
  const dates=[day(-2),day(-1),day(0)];
  const page=await ctx.newPage();
  await page.addInitScript(dates=>{if(localStorage.getItem("portfoliopilot:v1"))return;
   const h={id:"sync-h",symbol:"2330",name:"台積電",market:"TW",type:"stock",currency:"TWD",sector:"半導體",quantity:2,price:100,averageCost:90,priceSource:"TWSE",priceAsOf:dates[0]};
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:dates[1],total:200,cost:180,gain:20,usdTwd:32}]}));
  },dates);
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),r=>r.fulfill({json:{generatedAt:new Date().toISOString(),sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:dates[1],close:120}]}}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).holdings[0]?.price===120,null,{timeout:30000});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")));
  assert.equal(saved.holdings[0].quantity,2);assert.equal(saved.holdings[0].averageCost,90);assert.equal(saved.activities.length,0);
  assert.equal(saved.snapshots.find(s=>s.date===dates[1]).total,200,"never overwrite legacy close without evidence");
  assert.equal(saved.snapshots.find(s=>s.date===dates[2]).total,240);
  await page.getByTestId("workbench-networth").getByText("$240",{exact:true}).waitFor();
  console.log("Foreground quote sync without historical gap PASS");
 }finally{await ctx.close();}
}
await checkHomeQuoteWithoutGap();

// Report actual first-use JavaScript request counts, not an assumed speedup.
async function measureWorkspaceScripts(){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await ctx.newPage(),seen=new Set();
  page.on("request",r=>{if(r.resourceType()==="script")seen.add(new URL(r.url()).pathname);});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"投資總覽",exact:true}).waitFor();
  await page.waitForLoadState("networkidle");
  const home=seen.size;
  const homeBytes=await page.evaluate(()=>performance.getEntriesByType("resource").filter(e=>e.initiatorType==="script").reduce((n,e)=>n+e.transferSize,0));
  await page.locator(".app-mobile-nav").getByRole("button",{name:"投資組合",exact:true}).click();
  await page.getByRole("button",{name:"持股",exact:true}).waitFor();
  await page.getByRole("button",{name:"績效",exact:true}).first().click();
  await page.getByTestId("historical-nav-preview").waitFor();
  await page.getByTestId("historical-nav-preview").locator("summary").click();
  assert.ok(await page.getByRole("button",{name:"計算歷史淨值"}).isDisabled(),"historical estimation requires explicit confirmation");
  await page.waitForLoadState("networkidle");
  const afterBytes=await page.evaluate(()=>performance.getEntriesByType("resource").filter(e=>e.initiatorType==="script").reduce((n,e)=>n+e.transferSize,0));
  assert.ok(seen.size>home,"at least one deferred script should load on first portfolio navigation");
  console.log("Workspace script request counts home="+home+" after portfolio="+seen.size+" delta="+(seen.size-home)+" transferredBytesHome="+homeBytes+" transferredBytesAfter="+afterBytes);
 }finally{await ctx.close();}
}
await measureWorkspaceScripts();


async function checkHoldingEconomics(viewport) {
  const holdings=[
    {id:"fixture-tw",symbol:"2330",name:"台積電",market:"TW",type:"stock",quantity:2,price:1000,averageCost:900,currency:"TWD",sector:"半導體",account:"測試台股",priceSource:"TWSE",priceAsOf:"2026-11-27"},
    {id:"fixture-us",symbol:"QQQM",name:"測試 ETF",market:"US",type:"etf",quantity:2,price:90,averageCost:100,currency:"USD",sector:"ETF",account:"測試美股"},
    {id:"fixture-cash",symbol:"CASH-TWD",name:"台幣現金",market:"TW",type:"cash",quantity:1,price:10000,averageCost:10000,currency:"TWD",sector:"現金",account:"測試現金"}
  ];
  for(const layout of ["classic","workbench"]){
    const ctx=await browser.newContext({viewport:{width:viewport.width,height:viewport.height},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
    try{
      await ctx.addInitScript(({layout,holdings})=>{
        localStorage.setItem("portfoliopilot:layout",layout);
        localStorage.setItem("portfoliopilot:theme","light");
        localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings,etfCompositions:[],watchlist:[{id:"watch-twse-2330",market:"TW",venue:"TWSE",symbol:"2330",name:"台積電",type:"stock",industry:"半導體",addedAt:"2026-11-27"},{id:"watch-twse-2317",market:"TW",venue:"TWSE",symbol:"2317",name:"鴻海",type:"stock",industry:"電子",addedAt:"2026-11-27"}],journal:[],activities:[],snapshots:[],allocationTargets:[]}));
      },{layout,holdings});
      const page=await ctx.newPage();
      await page.goto(url,{waitUntil:"domcontentloaded"});
      await page.locator('[data-app-layout="'+layout+'"]').waitFor();
      await page.getByRole("heading",{name:layout==="classic"?"投資總覽":"今日",exact:true}).waitFor();
      // The fixture must be hydrated before navigation.
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}").holdings?.length===3);
      const nav=page.locator(".app-mobile-nav");
      await nav.getByRole("button",{name:layout==="classic"?"投資組合":"資產",exact:true}).click();
      await page.getByTestId("holding-average-cost").first().waitFor();
      assert.equal(await page.getByTestId("holding-average-cost").count(),2);
      assert.equal(await page.getByTestId("holding-current-price").count(),2);
      assert.equal(await page.getByTestId("holding-monetary-pnl").count(),2);
      await page.getByLabel("持股排序").selectOption("return");
      assert.match(await page.getByTestId("holding-monetary-pnl").first().innerText(),/\+TWD 200\.00/);
      assert.match(await page.getByTestId("holding-monetary-pnl").last().innerText(),/−TWD 640\.00/);
      assert.equal(await page.getByRole("button",{name:"研究 台積電",exact:true}).count(),1,"one verified research entry");
      if(layout==="workbench"){
        const row=page.getByTestId("workbench-holding-row").filter({hasText:"2330"});
        assert.equal(await row.getByRole("button",{name:/更多操作/}).count(),1);
        assert.equal(await row.locator("details").getAttribute("open"),null);
        await row.getByRole("button",{name:"研究 台積電",exact:true}).click();
        await page.getByRole("heading",{name:"探索市場",exact:true}).waitFor();
        await page.getByTestId("stock-decision-panel").waitFor({timeout:30000});
        if(viewport.name==="iphone-390"){
          const browse=page.getByTestId("watchlist-browse");
          await browse.waitFor();
          assert.ok(await browse.getByRole("button",{name:"上一檔自選股"}).isDisabled());
          await browse.getByRole("button",{name:"下一檔自選股"}).click();
          await page.getByTestId("watchlist-browse").getByText("2317 鴻海",{exact:true}).waitFor({timeout:30000});
          await page.getByRole("heading",{name:"鴻海",exact:true}).first().waitFor({timeout:30000});
          assert.ok(await browse.getByRole("button",{name:"下一檔自選股"}).isDisabled());
          await browse.getByRole("button",{name:"上一檔自選股"}).click();
          await page.getByTestId("watchlist-browse").getByText("2330 台積電",{exact:true}).waitFor({timeout:30000});
          await page.getByRole("heading",{name:"台積電",exact:true}).first().waitFor({timeout:30000});
        }
        await page.getByRole("button",{name:/返回上一區/}).click();
        await page.getByTestId("holding-average-cost").first().waitFor();
        assert.equal(await page.getByLabel("持股排序").inputValue(),"return","research return preserves sort");
      }
      await checkLayout(page,viewport.name,"holdings-economics-"+layout);
      if(viewport.name==="iphone-390"){
        await page.getByRole("button",{name:"更多操作：台積電",exact:true}).click();
        await page.getByRole("dialog").getByRole("button",{name:"記錄買進",exact:true}).click();
        const trade=page.getByRole("dialog");
        await trade.getByTestId("trade-prefilled-security").waitFor();
        assert.match(await trade.getByTestId("trade-prefilled-security").innerText(),/2330.*台積電/);
        assert.equal(await trade.getByLabel("交易類型").inputValue(),"buy");
        assert.equal(await trade.getByLabel("交易現金帳戶").count(),0,"Taiwan advanced trade needs no cash account");
        assert.equal(await trade.getByLabel("實際成交價").inputValue(),"");
        assert.equal(await trade.getByLabel("成交股數").inputValue(),"");
        assert.ok(await trade.getByRole("button",{name:"確認記錄買進"}).isDisabled());
        await trade.getByLabel("成交股數").fill("1");
        await trade.getByLabel("實際成交價").fill("900");
        await trade.getByText("定期定額模板",{exact:true}).click();
        await trade.getByLabel(/每月計畫金額/).fill("3000");
        await trade.getByRole("button",{name:"儲存模板",exact:true}).click();
        await trade.getByText("定期定額模板 · 已設定",{exact:true}).click();
        await trade.getByText("交易草稿",{exact:true}).click();
        await trade.getByRole("button",{name:"暫存草稿",exact:true}).click();
        await trade.getByRole("button",{name:"關閉",exact:true}).click();
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}").activities.length),0);
        await page.getByRole("button",{name:"更多操作：台積電",exact:true}).click();
        await page.getByRole("dialog").getByRole("button",{name:"記錄買進",exact:true}).click();
        assert.equal(await trade.getByLabel("實際成交價").inputValue(),"","draft never auto applies");
        await trade.getByText("定期定額模板 · 已設定",{exact:true}).click();
        await page.evaluate(()=>{const key="portfoliopilot:recurring-buy:v1";const rows=JSON.parse(localStorage.getItem(key)??"[]");rows[0].budget=4000;localStorage.setItem(key,JSON.stringify(rows));});
        await trade.getByRole("button",{name:"套用模板",exact:true}).click();
        await trade.getByText("模板已變更或移除，請核對最新設定後重新套用。",{exact:true}).waitFor();
        assert.equal(await trade.getByLabel(/每月計畫金額/).inputValue(),"","changed template cannot silently fill form");
        await page.evaluate(()=>{const key="portfoliopilot:recurring-buy:v1";const rows=JSON.parse(localStorage.getItem(key)??"[]");rows[0].budget=3000;localStorage.setItem(key,JSON.stringify(rows));});
        await trade.getByRole("button",{name:"套用模板",exact:true}).click();
        await trade.getByText("模板已變更或移除，請核對最新設定後重新套用。",{exact:true}).waitFor();
        await trade.getByRole("button",{name:"套用模板",exact:true}).click();
        assert.equal(await trade.getByLabel("交易現金帳戶").count(),0);
        assert.equal(await trade.getByLabel(/每月計畫金額/).inputValue(),"3000");
        assert.equal(await trade.getByLabel("實際成交價").inputValue(),"","template never copies price");
        assert.equal(await trade.getByLabel("成交股數").inputValue(),"","template never copies quantity");
        await trade.getByText("定期定額模板 · 已設定",{exact:true}).click();
        await trade.getByRole("button",{name:"恢復草稿",exact:true}).click();
        assert.equal(await trade.getByLabel("實際成交價").inputValue(),"900");
        assert.equal(await trade.getByLabel("成交股數").inputValue(),"1");
        await trade.getByLabel("成交股數").fill("100");
        await trade.getByLabel("實際成交價").fill("900");
        assert.ok(await trade.getByRole("button",{name:"確認記錄買進"}).isEnabled(),"Taiwan executed buy is not blocked by tracked cash");
        await trade.getByLabel("成交股數").fill("1");
        await trade.getByRole("button",{name:"確認記錄買進"}).click();
        await trade.waitFor({state:"hidden"});
        assert.equal(await page.evaluate(()=>sessionStorage.getItem("portfoliopilot:session-trade-draft:v1")),null,"confirmed draft cleared");
        await page.waitForFunction(()=>{const d=JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}");return d.holdings?.find(h=>h.id==="fixture-tw")?.quantity===3&&d.holdings?.find(h=>h.id==="fixture-cash")?.price===10000&&d.activities?.length===1&&d.activities[0]?.settlement?.deltaTwd===-900;});
        await page.getByRole("button",{name:"更多操作：台積電",exact:true}).click();
        await page.getByRole("dialog").getByRole("button",{name:"記錄賣出",exact:true}).click();
        await trade.getByTestId("trade-prefilled-security").waitFor();
        assert.equal(await trade.getByLabel("交易類型").inputValue(),"sell");
        assert.equal(await trade.getByLabel("實際成交價").inputValue(),"","previous price must not be reused");
        await trade.getByRole("button",{name:"關閉",exact:true}).click();
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}").activities.length),1,"cancel never writes");
        await page.getByRole("button",{name:"更多操作：台積電",exact:true}).click();
        await page.getByRole("dialog").getByRole("button",{name:"記錄賣出",exact:true}).click();
        await trade.getByLabel("成交股數").fill("4");
        await trade.getByLabel("實際成交價").fill("1000");
        assert.ok(await trade.getByRole("button",{name:"確認記錄賣出"}).isDisabled(),"cannot sell more than held");
        await trade.getByLabel("成交股數").fill("1");
        await trade.getByRole("button",{name:"確認記錄賣出"}).click();
        await trade.waitFor({state:"hidden"});
        await page.waitForFunction(()=>{const d=JSON.parse(localStorage.getItem("portfoliopilot:v1")??"{}");return d.holdings?.find(h=>h.id==="fixture-tw")?.quantity===2&&d.holdings?.find(h=>h.id==="fixture-cash")?.price===10000&&d.activities?.length===2&&d.activities[1]?.settlement?.deltaTwd===1000;});

      }
      if(layout==="workbench"){
        const topbar=page.locator(".app-topbar");
        await topbar.getByRole("button",{name:"快速搜尋"}).click();
        const dialog=page.getByRole("dialog");
        await dialog.getByRole("region",{name:"最近瀏覽"}).getByRole("button",{name:/2330/}).waitFor();
        await dialog.getByLabel("搜尋股票與功能").fill("ETF 重複持股");
        await dialog.locator('[data-action-id="portfolio.lookthrough"]').click();
        await page.getByRole("heading",{name:"你真正持有哪些公司？"}).waitFor();
        await topbar.getByRole("button",{name:"快速搜尋"}).click();
        if(viewport.name==="iphone-390"){
          const pins=dialog.getByRole("region",{name:"常用功能"});
          await pins.getByRole("button",{name:"編輯捷徑"}).click();
          await pins.getByRole("checkbox",{name:"資產績效",exact:true}).check();
          assert.ok(await pins.getByRole("checkbox",{name:"公司營收",exact:true}).isDisabled());
          await pins.getByRole("button",{name:"完成設定"}).click();
          await pins.getByRole("button",{name:"資產績效",exact:true}).waitFor();
          await dialog.getByRole("button",{name:"關閉",exact:true}).click();
          await topbar.getByRole("button",{name:"快速搜尋"}).click();
          await dialog.getByRole("region",{name:"常用功能"}).getByRole("button",{name:"資產績效",exact:true}).waitFor();
        }
        await dialog.getByLabel("搜尋股票與功能").fill("記帳");
        await dialog.locator('[data-action-id="records.new"]').click();
        await page.getByRole("dialog",{name:"新增交易／現金流"}).waitFor();
        await page.getByRole("dialog",{name:"新增交易／現金流"}).getByRole("button",{name:"關閉",exact:true}).click();
        if(viewport.name==="iphone-390"){
          await page.getByRole("button",{name:"股息",exact:true}).click();
          await page.getByRole("button",{name:"交易／現金流",exact:true}).click();
          assert.equal(await page.getByRole("dialog",{name:"新增交易／現金流"}).count(),0,"closed quick record must not reopen when switching tabs");
          const started=performance.now();
          await topbar.getByRole("button",{name:"快速搜尋"}).click();
          await dialog.getByRole("region",{name:"常用功能"}).locator('[data-action-id="records.new"]').click();
          await page.getByRole("dialog",{name:"新增交易／現金流"}).waitFor();
          console.log("UX task pinned new record: 2 clicks, synthetic ms",Math.round(performance.now()-started));
          await page.getByRole("dialog",{name:"新增交易／現金流"}).getByRole("button",{name:"關閉",exact:true}).click();
        }
        await topbar.getByRole("button",{name:"快速搜尋"}).click();
        await dialog.getByRole("button",{name:"清除紀錄"}).click();
        assert.equal(await dialog.getByRole("region",{name:"最近瀏覽"}).count(),0);
        await dialog.getByRole("button",{name:"關閉",exact:true}).click();
      }
    }finally{await ctx.close();}
  }
}

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce"
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "投資總覽" }).waitFor({ timeout: 20000 });
    const nav = page.locator(".app-mobile-nav");

    const marketToggle=page.getByTestId("home-market-toggle");
    await marketToggle.waitFor();
    assert.equal(await marketToggle.getAttribute("aria-expanded"),"false","market opens in compact summary");
    await page.getByTestId("home-daily-moves").waitFor();
    assert.ok(await page.getByTestId("home-daily-moves").evaluate(el=>el.getBoundingClientRect().top<document.querySelector("[data-testid=home-market-summary]").getBoundingClientRect().top),"holding movements precede expanded market charts");
    await marketToggle.click();
    await page.getByTestId("taiex-plot").waitFor({timeout:20000});
    await page.getByTestId("taiex-chart").getByRole("button",{name:"全部",exact:true}).click();
    const selectedIndex=page.getByTestId("taiex-selected-value");
    await selectedIndex.waitFor();
    const lastIndex=await selectedIndex.innerText();
    await page.getByRole("slider",{name:"查看加權指數日期",exact:true}).focus();
    await page.getByRole("slider",{name:"查看加權指數日期",exact:true}).press("Home");
    assert.notEqual(await selectedIndex.innerText(),lastIndex,"index history date and value must change");
    await checkLayout(page, viewport.name, "home");
    const assetSummary=page.getByTestId("classic-asset-summary");await assetSummary.getByTestId("asset-key-metrics").waitFor();
    assert.equal(await page.locator('[data-ux-role="home-first-run"]').count(),0,"no duplicate onboarding card");
    assert.equal(await page.getByTestId("home-trade-actions").count(),0,"trading belongs to assets");
    assert.equal(await page.getByTestId("home-holdings-summary").count(),0,"no duplicate portfolio");
    assert.equal(await page.locator('[data-ux-role="home-allocation-details"]').count(),0,"no historical allocation on home");
    await page.getByTestId("home-daily-moves").waitFor();
    assert.ok(await assetSummary.getByTestId("asset-key-metrics").evaluate(el=>el.getBoundingClientRect().top<document.querySelector("[data-testid=home-market-summary]").getBoundingClientRect().top),"net worth precedes market charts");
    const sourceRow=page.getByTestId("taiex-source-row");await sourceRow.waitFor();assert.equal(await sourceRow.getByRole("link",{name:"證交所日行情",exact:true}).getAttribute("href"),"https://www.twse.com.tw/zh/indices/taiex/fmtqik.html");
    const sourceLink=page.getByTestId("taiex-official-intraday-link");await sourceLink.waitFor();assert.equal(await sourceLink.getAttribute("href"),"https://www.twse.com.tw/zh/indices/taiex/mi-5min-indices.html");assert.ok(await sourceLink.evaluate(el=>el.getBoundingClientRect().height>=44),"official report link touch target");
    const cashPlot=page.getByTestId("taiex-plot");await cashPlot.waitFor({timeout:20000});assert.ok(await cashPlot.evaluate(el=>el.getBoundingClientRect().height>=250),"full-size cash chart");
    const tx=page.getByTestId("tx-futures-chart");
    const txPlot=tx.locator('[data-testid="tx-futures-plot"],[data-testid="intraday-plot"]');
    await txPlot.first().waitFor({timeout:20000});
    assert.ok(await txPlot.first().evaluate(el=>el.getBoundingClientRect().height>=250),"full-size TX chart in either verified mode");
    const dailySecondary=page.locator('[data-ux-role="daily-drivers-details"]');await dailySecondary.waitFor();
    assert.equal(await dailySecondary.getAttribute("open"),null,"daily attribution summarized by default");
    await page.locator('[data-ux-role="daily-key-metrics"]').waitFor();

    await nav.getByRole("button", { name: "投資組合", exact: true }).click();
    await page.getByRole("heading", { name: "投資組合" }).waitFor();
    await checkLayout(page, viewport.name, "portfolio");

    await page.getByRole("button", { name: "ETF 穿透", exact: true }).click();
    await page.getByRole("heading", { name: "同一家公司，分別透過哪些 ETF 持有？" }).waitFor();
    await checkLayout(page, viewport.name, "cross-etf");

    // Account/month report filters must work on small touch screens. A
    // historical month filters activities, not the current holdings value.
    await page.getByRole("button", { name: "績效", exact: true }).click();
    await page.getByRole("button", { name: "報告", exact: true }).click();
    await page.getByRole("heading", { name: "投資組合報告" }).waitFor();
    await page.getByRole("heading", { name: "美元持股 · 股價／匯率成本來源" }).waitFor();
    await page.getByRole("progressbar", { name: "美元證券成本核對覆蓋率" }).waitFor();
    await checkLayout(page, viewport.name, "portfolio-report");
    const missingFxFilter = page.getByRole("button", { name: /只看資料不足（.*筆）/ });
    if (await missingFxFilter.count()) {
      await missingFxFilter.click();
      await page.getByRole("button", { name: "顯示所有美元部位" }).waitFor();
      await checkLayout(page, viewport.name, "fx-missing-only");
      await page.getByRole("button", { name: "顯示所有美元部位" }).click();
    }
    const accountFilter = page.getByLabel("帳戶範圍");
    const accountChoices = await accountFilter.locator("option").count();
    if (accountChoices > 1) {
      await accountFilter.selectOption({ index: 1 });
      await page.getByRole("heading", { name: "帳戶績效（資料不足）" }).waitFor();
    }
    await page.getByLabel("活動月份").fill("2026-09");
    await page.getByText("活動 2026-09").waitFor();
    await checkLayout(page, viewport.name, "account-month-report");

    // Regression: switching bottom tabs must not carry a long report's
    // document scroll position into a different section on iPhone.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForFunction(() => window.scrollY > 100);
    await nav.getByRole("button", { name: "研究", exact: true }).click();
    await page.getByRole("heading", { name: "研究中心" }).waitFor();
    await page.waitForFunction(() => window.scrollY <= 2);
    await checkLayout(page, viewport.name, "research-tab-at-top");
    // Exercise the new panel rather than merely checking unrelated views.
    await page.getByPlaceholder("搜尋股票／ETF 代號、名稱或產業").fill("2330");
    await page.getByRole("button", { name: /2330.*台積電/ }).first().click({timeout:20000});
    const decision = page.getByTestId("stock-decision-panel");
    await decision.getByTestId("stock-decision-result").waitFor({timeout:30000});
    const classicBrowse=page.getByTestId("stock-research-browse");
    assert.equal(await classicBrowse.count(),0,"classic research collapses browse after selection");
    await page.getByRole("button",{name:"瀏覽標的",exact:true}).click();
    await classicBrowse.waitFor();
    await page.getByRole("button",{name:"收起標的",exact:true}).click();
    assert.equal(await classicBrowse.count(),0);
    await checkLayout(page, viewport.name, "stock-decision");
    await decision.getByRole("button",{name:"長期",exact:true}).click();
    assert.equal(await decision.getByRole("button",{name:"長期",exact:true}).getAttribute("aria-pressed"),"true");
    const technicals=decision.getByTestId("stock-decision-technicals");
    assert.equal(await technicals.getAttribute("open"),null);
    await technicals.locator("summary").click();
    await technicals.getByText("240MA",{exact:true}).waitFor();
    await checkLayout(page,viewport.name,"stock-decision-technicals");
    await technicals.locator("summary").click();
    const sizing=decision.getByTestId("stock-decision-sizing");
    await sizing.locator("summary").click();
    await sizing.getByText("可用資金（元）",{exact:true}).waitFor();
    await checkLayout(page,viewport.name,"stock-decision-risk");
    await sizing.locator("summary").click();
    await decision.getByRole("button",{name:"更新評估",exact:true}).click();
    await decision.getByTestId("stock-decision-result").waitFor({timeout:30000});
    const watchButton=decision.getByRole("button",{name:"加入自選，持續觀察",exact:true});
    if(await watchButton.count())await watchButton.click();
    await decision.getByRole("button",{name:"已在自選清單",exact:true}).waitFor();
    await page.getByRole("button",{name:"選股",exact:true}).click();
    await page.getByRole("button",{name:"選股 Scanner",exact:true}).click();
    const scan=page.getByTestId("decision-scanner");
    await scan.waitFor();
    await scan.getByLabel("掃描範圍").selectOption("watch");
    const marketResearch=page.getByTestId("market-research-scanner");
    await marketResearch.locator("summary").click();
    await marketResearch.getByRole("button",{name:"技術條件選股",exact:true}).click();
    await marketResearch.getByRole("button",{name:"開始市場研究掃描",exact:true}).waitFor();
    await marketResearch.locator("summary").click();
    await scan.getByRole("button",{name:"開始六面向掃描",exact:true}).click();
    await scan.getByTestId("decision-scan-result").waitFor({timeout:30000});
    await scan.getByRole("button",{name:/2330.*台積電/}).waitFor();
    await checkLayout(page,viewport.name,"decision-scanner-watch");
    await page.getByRole("button",{name:"標的",exact:true}).click();
    await page.getByRole("button", { name: "ETF 深度", exact: true }).click();
    await page.getByRole("heading", { name: "ETF 成分與績效" }).waitFor();
    // The verbose introduction has been removed; research starts with the actual ETF data.
    await page.getByRole("button", { name: "重新整理" }).first().waitFor();
    const etfDataStatus = page.getByRole("status", { name: "ETF 官方資料狀態" });
    await etfDataStatus.waitFor();
    await page.waitForFunction(() => {
      const status = document.querySelector('[role="status"][aria-label="ETF 官方資料狀態"]');
      return status && (/非盤中即時行情|台股官方收盤行情未載入/.test(status.textContent ?? ""));
    });
    await checkLayout(page, viewport.name, "etf-research");

    // ETF historical holdings were previously only checked while collapsed.
    // Open the actual chart and full change list: narrow-screen long names
    // and percentage-point strings must not widen the document viewport.
    const etfPicker=page.getByRole("combobox",{name:"選擇 ETF",exact:true});
    await etfPicker.waitFor();
    const coverage=page.getByTestId("etf-coverage-count");
    await coverage.waitFor();assert.match(await coverage.innerText(),/有成分分析 \d+ 檔/);
    assert.ok(await etfPicker.locator('optgroup[label^="有成分或官方股票揭露"]').count(),"real-data ETFs grouped separately");
    await etfPicker.selectOption("TW:00412A");
    const disclosure=page.getByTestId("etf-global-disclosure");
    await disclosure.waitFor();await disclosure.getByText(/基金股票資產.*檔/).waitFor();
    assert.match(await etfPicker.locator('option[value="TW:00412A"]').innerText(),/官方股票揭露/);
    assert.equal(await page.getByText("00412A 尚無官方成份資料",{exact:true}).count(),0,"do not hide actual overseas disclosure");
    await clickWithinContent(page,disclosure.getByRole("button",{name:"展開全部股票"}));
    await checkLayout(page,viewport.name,"etf-official-overseas-all");
    await etfPicker.selectOption("TW:00411A");
    await disclosure.getByText(/PCF 申贖揭露（非完整基金持股）/).waitFor();
    assert.match(await etfPicker.locator('option[value="TW:00411A"]').innerText(),/PCF 揭露/);
    await etfPicker.selectOption("TW:00935");
    await page.getByTestId("etf-constituents-primary").waitFor();
    assert.ok(await page.getByTestId("etf-constituents-primary").evaluate(el=>{const t=document.querySelector('[data-testid="etf-composition-compare"]');return t&&Boolean(el.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING);}),"constituents precede historical research");
    const summary=page.getByTestId("etf-summary");await summary.waitFor();
    assert.equal(await page.getByTestId("etf-quick-switch").count(),0,"single ETF directory, no duplicate chips");
    await clickWithinContent(page,summary.getByRole("button",{name:"查看歷史價格走勢"}));
    const priceCard=page.getByTestId("etf-history-price");await priceCard.waitFor();
    await page.waitForFunction(()=>{const el=document.getElementById("etf-history-price");if(!el)return false;const r=el.getBoundingClientRect(),h=document.querySelector(".app-topbar")?.getBoundingClientRect().bottom??0;return r.top>=h-4&&r.top<innerHeight;});
    const focusTabs=page.getByRole("group",{name:"ETF 研究區段"});assert.equal(await focusTabs.getByRole("button",{name:"績效",exact:true}).getAttribute("aria-pressed"),"true");
    assert.equal(await page.getByTestId("etf-constituents-primary").count(),0,"performance focus avoids mounting constituent list");
    assert.equal(await page.getByTestId("etf-secondary-5").count(),0,"performance focus avoids mounting risk cards");
    await clickWithinContent(page,focusTabs.getByRole("button",{name:"總覽",exact:true}));
    await page.getByTestId("etf-constituents-primary").waitFor();
    assert.equal(await page.locator("[data-testid^=etf-secondary-][open]").count(),0,"secondary ETF detail cards default collapsed");
    const quality=page.getByTestId("etf-secondary-5");await clickWithinContent(page,quality.locator("summary"));await quality.getByText("加權營收 YoY",{exact:true}).waitFor();await clickWithinContent(page,quality.locator("summary"));
    const tracker=page.getByTestId("etf-composition-compare");await tracker.waitFor();
    const customButton=tracker.getByRole("button",{name:"自選兩個日期"});
    if(await customButton.count()){
      await clickWithinContent(page,customButton);
      const start=tracker.getByLabel("起始資料日"),end=tracker.getByLabel("結束資料日");
      const choices=await start.locator("option").allTextContents();
      if(choices.length>1)await start.selectOption(choices.at(-1));
      assert.ok((await start.inputValue())<(await end.inputValue()),"comparison dates must increase");
      assert.match(await tracker.getByRole("status",{name:"ETF 比較摘要"}).innerText(),/\d{4}-\d{2}-\d{2} → \d{4}-\d{2}-\d{2}/);
      const search=tracker.getByRole("searchbox",{name:"搜尋異動成份"});await search.fill("ZZZ-not-a-constituent");await tracker.getByText("這段期間沒有符合篩選條件的成份變動。").waitFor();await search.fill("");
      const observations=tracker.getByTestId("etf-weight-observations");await clickWithinContent(page,observations.locator("summary"));await observations.getByLabel("選擇權重歷史成份").selectOption({index:1});await observations.getByTestId("etf-observation-rows").waitFor();
      await clickWithinContent(page,observations.locator("summary"));await clickWithinContent(page,tracker.getByRole("button",{name:"相鄰快照"}));
    }
    const historySummary = page.getByText("展開進階歷史成份異動圖表", { exact: true });
    await historySummary.waitFor({ timeout: 20000 });
    // Use the visible content region, excluding fixed navigation, just as a
    // person would scroll a disclosure into reach before tapping it. A real
    // pointer hit is still required; do not force or bypass the click.
    await clickWithinContent(page,historySummary);

    await page.getByText("歷史快照與成份異動／調倉線索", { exact: true }).waitFor();
    await checkLayout(page, viewport.name, "etf-history-expanded");
    const fullChanges = page.locator("summary").filter({ hasText: /^查看全部 \d+ 筆成份變化$/ });
    if (await fullChanges.count()) {
      await clickWithinContent(page,fullChanges);
      await checkLayout(page, viewport.name, "etf-history-full-changes");
    }

    // Short-range history is readable without trying to land a fingertip
    // on a tiny Recharts tooltip target. Verify each range changes visible
    // dates and does not introduce horizontal overflow.
    const chartRanges = page.getByRole("group", { name: "ETF 歷史價格圖表期間" });
    await chartRanges.waitFor({ timeout: 20000 });
    const geometry=await chartRanges.evaluate(el=>({group:el.getBoundingClientRect().toJSON(),layoutWidth:document.documentElement.clientWidth,visual:window.visualViewport?.width,scale:window.visualViewport?.scale,buttons:[...el.querySelectorAll("button")].map(b=>({label:b.textContent,rect:b.getBoundingClientRect().toJSON()}))}));
    console.log("ETF range geometry "+JSON.stringify(geometry));
    assert.ok(geometry.group.left>=-2&&geometry.group.right<=geometry.layoutWidth+2,"ETF range group must fit viewport");
    assert.ok(geometry.buttons.every(b=>b.rect.width>=44&&b.rect.height>=44),"ETF range controls must be at least 44px");
    const chartSummary = page.getByRole("status", { name: "歷史價格區間摘要" });
    assert.match(await chartSummary.innerText(), /^全部 · /);
    const oneMonth = chartRanges.getByRole("button", { name: "1M", exact: true });
    assert.equal(await oneMonth.isDisabled(), false, `${viewport.name}: expected verified one-month ETF close history`);
    await clickWithinContent(page,oneMonth);
    assert.equal(await oneMonth.getAttribute("aria-pressed"), "true");
    assert.match(await chartSummary.innerText(), /^1M · \d{4}-\d{2}-\d{2} → \d{4}-\d{2}-\d{2} · 價格報酬 /);
    await checkLayout(page, viewport.name, "etf-price-chart-1m");
    await clickWithinContent(page,chartRanges.getByRole("button", { name: "全部", exact: true }));
    assert.equal(await chartRanges.getByRole("button", { name: "全部", exact: true }).getAttribute("aria-pressed"), "true");
    assert.match(await chartSummary.innerText(), /^全部 · /);

    // Strategy Lab shares the original state/backup flow but has a dedicated
    // small-screen workspace. Check the actual six-seed view for overflow.
    await nav.getByRole("button", { name: "策略", exact: true }).click();
    await page.getByRole("heading", { name: "策略實驗室", level: 1, exact: true }).waitFor();
    await page.getByRole("heading", { name: "2317 · 鴻海", level: 4, exact: true }).waitFor();
    await checkLayout(page, viewport.name, "strategy-lab");
    const strategyConfig = page.locator('[data-ux-section="strategy-parameters"]');
    assert.equal(await strategyConfig.getAttribute("open"), null, "strategy configuration defaults to collapsed");
    const watchCards = page.locator('[data-testid="watch-target-card"]');
    assert.equal(await watchCards.count(), 6, "default watchlist must retain all six research stocks");
    // The research page has already added 2330 to favourites.
    const addWatch=page.locator('[data-ux-section="add-watch"]');
    await addWatch.locator(":scope > summary").click();
    const picker=addWatch.getByLabel("從自選股票挑選");
    await picker.selectOption("TWSE:2330");
    assert.equal(await addWatch.getByLabel("股票代號",{exact:true}).count(),0,"favourite identity must not require re-entry");
    await addWatch.getByLabel("第一觀察價",{exact:true}).fill("100");
    await addWatch.getByLabel("第二觀察價",{exact:true}).fill("90");
    await addWatch.getByRole("button",{name:"加入研究清單",exact:true}).click();
    const newTarget=watchCards.filter({has:page.getByRole("heading",{name:"2330 · 台積電",exact:true})});
    await newTarget.getByText("已在自選清單",{exact:true}).waitFor();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).strategyLab.targets.some(t=>t.symbol==="2330"&&t.firstPrice===100&&t.secondPrice===90));
    await newTarget.getByTestId("watch-target-details").locator(":scope > summary").click();
    await newTarget.getByText("編輯觀察價",{exact:true}).click();
    await newTarget.getByRole("button",{name:"移除",exact:true}).click();
    await page.waitForFunction(()=>{const state=JSON.parse(localStorage.getItem("portfoliopilot:v1"));return state.strategyLab.targets.length===6&&state.watchlist.some(w=>w.venue==="TWSE"&&w.symbol==="2330");});
    await addWatch.locator(":scope > summary").click();
    console.log("Shared favourite strategy picker and independent removal PASS");
    assert.equal(await page.getByTestId("watch-target-actions").count(),6,"one compact action row per stock");
    assert.ok(await page.locator('[data-ux-section="add-watch"]').evaluate(el=>el.getBoundingClientRect().top < document.querySelector('[data-testid="watch-target-card"]').getBoundingClientRect().top),"add stock must be reachable before the list");
    assert.equal(await page.locator('[data-testid="watch-target-details"][open]').count(), 0, "detailed indicators must not all be expanded");
    await watchCards.first().locator('[data-testid="watch-target-details"] > summary').click();
    await watchCards.first().locator('[data-testid="watch-target-details"] > div > p').filter({ hasText: "MACD" }).waitFor();
    await checkLayout(page, viewport.name, "strategy-watch-details-expanded");
    await watchCards.first().locator('[data-testid="watch-target-details"] > summary').click();
    await strategyConfig.locator("summary").click();
    await page.getByRole("button", { name: "複製為新策略" }).click();
    assert.equal(await page.locator("select").first().locator("option").count(), 2);
    await checkLayout(page, viewport.name, "strategy-lab-new-profile");
    // New V0.93 backtesting report must fit narrow iPhone screens and
    // fail closed without published official OHLCV.
    await page.locator('[data-ux-section="legacy-backtest"] > summary').click();
    await page.getByRole("heading", { name: "歷史回測報告", exact: true }).waitFor();
    await checkLayout(page, viewport.name, "strategy-backtest-report");
    await page.locator('[data-ux-section="legacy-backtest"] > summary').click();
    await strategyConfig.locator("summary").click();

    // Regression: the former very tall Strategy Lab may leave scroll offset
    // under the sticky header when swapping to its shorter quant subtab.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole("button", { name: "PilotQuant 量化研究", exact: true }).click();
    await page.getByRole("heading", { name: "個股量化研究", exact: true }).waitFor();
    await page.getByRole("tabpanel", { name: "回測摘要" }).waitFor({ timeout: 20000 });
    await page.waitForFunction(() => window.scrollY <= 2);
    const topGeometry = await page.evaluate(() => {
      const appHeader = document.querySelector(".app-topbar");
      const top = document.querySelector('[data-testid="pilotquant-top"]');
      return { headerBottom: appHeader?.getBoundingClientRect().bottom ?? -1,
        topStart: top?.getBoundingClientRect().top ?? -1 };
    });
    assert.ok(topGeometry.topStart >= topGeometry.headerBottom - 2,
      `${viewport.name}: quant page start is obscured by sticky app header: ${JSON.stringify(topGeometry)}`);
    const advanced = page.locator('[data-testid="pilotquant-advanced"]');
    assert.equal(await advanced.getAttribute("open"), null, "advanced params must default closed");
    const source = page.locator('[data-testid="pilotquant-source"]');
    await source.waitFor();
    assert.match(await source.innerText(), /2330/);
    const metricSummary = page.locator('[data-testid="pilotquant-summary"]');
    assert.equal(await metricSummary.locator(":scope > div").count(), 4,
      "default research screen should show only four key metrics");
    await checkLayout(page, viewport.name, "pilotquant-compact");

    // Disclose detail only on demand, without losing the selected stock.
    await page.locator('[data-testid="pilotquant-full-report"] > summary').click();
    await page.getByText("前 70% · 樣本內", { exact: true }).waitFor();
    await checkLayout(page, viewport.name, "pilotquant-details-expanded");
    await page.locator('[data-testid="pilotquant-full-report"] > summary').click();

    await page.getByRole("tab", { name: "未來情境" }).click();
    await page.getByRole("tabpanel", { name: "未來情境" }).waitFor();
    await page.getByRole("button", { name: "1年", exact: true }).click();
    await checkLayout(page, viewport.name, "pilotquant-year-scenarios");
    await page.getByRole("tab", { name: "交易明細" }).click();
    await page.getByRole("tabpanel", { name: "交易明細" }).waitFor();
    await checkLayout(page, viewport.name, "pilotquant-trades");

    // Return to the old strategy tab; scroll must also reset here.
    await page.getByRole("button", { name: "觀察價與舊策略", exact: true }).click();
    await page.getByRole("heading", { name: "自訂股票研究清單", exact: true }).waitFor();
    await page.waitForFunction(() => window.scrollY <= 2);

    await nav.getByRole("button", { name: "我的", exact: true }).click();
    await page.getByRole("heading", { name: "設定與資料" }).waitFor();
    await page.locator('[data-ux-role="settings-backup-entry"]').waitFor();
    const settingsTabs=page.getByRole("group",{name:"設定分類捷徑"});await settingsTabs.getByRole("button",{name:"個人化",exact:true}).click();await page.getByRole("heading",{name:"外觀主題",exact:true}).waitFor();assert.equal(await page.locator("#settings-trust").isVisible(),false);await settingsTabs.getByRole("button",{name:"全部",exact:true}).click();await page.locator("#settings-trust").waitFor();
    const dataTools = page.locator('[data-ux-role="settings-data-tools"]');
    await dataTools.waitFor();
    assert.equal(await dataTools.getAttribute("open"), null, "low-frequency CSV tools should be folded");
    assert.equal(await page.locator('[data-ux-role="settings-danger"]').getAttribute("open"), null, "destructive actions should be folded");
    await checkLayout(page, viewport.name, "settings");
    const marketQuality=page.getByTestId("market-data-quality");
    assert.equal(await marketQuality.getAttribute("open"),null,"market diagnostics default collapsed");
    await marketQuality.locator(":scope > summary").click();
    await marketQuality.getByText("還原權息：未開放",{exact:true}).waitFor();
    await checkLayout(page,viewport.name,"market-quality-expanded");
    await marketQuality.locator(":scope > summary").click();
    await dataTools.locator("summary").first().click();
    await page.getByRole("heading", { name: "完整備份" }).waitFor();
    await page.getByRole("heading", { name: "持股 CSV" }).waitFor();
    await checkLayout(page, viewport.name, "settings-data-tools-expanded");
    await dataTools.locator("summary").first().click();

    // Theme cycling: keep existing forest-dark as the second option,
    // then enter the new screenshot-inspired TradeScope palette.
    await page.getByRole("button", { name: "切換外觀模式" }).click();
    await page.waitForFunction(() => document.documentElement.classList.contains("dark") &&
      !document.documentElement.classList.contains("theme-tradescope"));
    assert.equal(await page.evaluate(() => localStorage.getItem("portfoliopilot:theme")), "dark");
    await checkLayout(page, viewport.name, "settings-dark");

    await page.getByRole("button", { name: "切換外觀模式" }).click();
    await page.waitForFunction(() => document.documentElement.classList.contains("theme-tradescope"));
    // Wait for the theme color transition to settle before sampling computed color.
    await page.waitForFunction(() => {const card=document.querySelector(".pp-card");return card&&getComputedStyle(card).backgroundColor==="rgb(17, 21, 20)";});
    const themeColors = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      card: getComputedStyle(document.querySelector(".pp-card")).backgroundColor
    }));
    assert.equal(themeColors.body, "rgb(11, 14, 12)", "TradeScope page must be near-black");
    assert.equal(themeColors.card, "rgb(17, 21, 20)", "TradeScope card must have graphite surface");
    assert.equal(await page.evaluate(() => localStorage.getItem("portfoliopilot:theme")), "tradescope");
    await checkLayout(page, viewport.name, "settings-tradescope");

    // The third theme must persist across reload, not just tab changes.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "投資總覽" }).waitFor();
    await page.waitForFunction(() => document.documentElement.classList.contains("theme-tradescope"));
    await checkLayout(page, viewport.name, "home-tradescope");
    await nav.getByRole("button", { name: "策略", exact: true }).click();
    await page.getByRole("heading", { name: "策略實驗室", level: 1, exact: true }).waitFor();
    const heroContrast = await page.getByRole("heading", { name: "投資策略實驗室", exact: true }).evaluate((heading) => {
      const hero = heading.parentElement;
      return { foreground: hero ? getComputedStyle(hero).color : "", heading: getComputedStyle(heading).color };
    });
    assert.equal(heroContrast.foreground, "rgb(229, 232, 225)", "Graphite hero text must be readable ivory, not original dark-on-mint");
    assert.equal(heroContrast.heading, "rgb(209, 167, 94)", "Graphite hero heading must be warm gold");
    await checkLayout(page, viewport.name, "strategy-tradescope");
    await nav.getByRole("button", { name: "我的", exact: true }).click();
    await page.getByRole("heading", { name: "設定與資料" }).waitFor();

    // Direct selection of any theme also works.
    const themeGroup = page.getByRole("group", { name: "外觀主題" });
    await themeGroup.getByRole("button", { name: /淺色/ }).click();
    await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
    assert.equal(await page.evaluate(() => localStorage.getItem("portfoliopilot:theme")), "light");
    await themeGroup.getByRole("button", { name: /TradeScope/ }).click();
    await page.waitForFunction(() => document.documentElement.classList.contains("theme-tradescope"));
    await checkLayout(page, viewport.name, "theme-choices-tradescope");

    // End-to-end CSV interaction with demo-only data in a fresh browser context:
    // preview -> confirm -> guarded undo. No personal portfolio is involved.
    const csv = [
      "symbol,name,market,type,quantity,price,averageCost,currency,sector,account",
      "2330,台積電,TW,stock,2,1000,900,TWD,半導體,測試券商"
    ].join("\n");
    await page.locator('input[type="file"][accept=".csv,text/csv"]').first().setInputFiles({
      name: "mobile-smoke-holdings.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv, "utf8")
    });
    const preview = page.locator("#holding-csv-import-preview");
    await preview.getByText("mobile-smoke-holdings.csv", { exact: false }).waitFor();
    await preview.getByRole("button", { name: /確認套用 1 筆/ }).waitFor();
    await checkLayout(page, viewport.name, "csv-import-preview");

    page.once("dialog", (dialog) => dialog.accept());
    await preview.getByRole("button", { name: /確認套用 1 筆/ }).click();
    const undoHeading = page.getByRole("heading", { name: "最近一次持股 CSV 匯入 · 一步撤銷" });
    await undoHeading.waitFor();
    await checkLayout(page, viewport.name, "csv-import-undo");

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "撤銷這次匯入" }).click();
    await undoHeading.waitFor({ state: "detached" });
    // Alternate layout is a UI preference, not a separate portfolio.
    const originalData=await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1"));
    const originalTheme=await page.evaluate(()=>localStorage.getItem("portfoliopilot:theme"));
    const layouts=page.getByRole("group",{name:"介面版型"});
    await layouts.getByRole("button",{name:/工作台版/}).click();
    await page.waitForFunction(()=>document.documentElement.classList.contains("layout-workbench"));
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:layout")),"workbench");
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1")),originalData);
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:theme")),originalTheme);
    await checkLayout(page,viewport.name,"workbench-settings");
    await nav.getByRole("button",{name:"今日",exact:true}).click();
    await page.getByTestId("workbench-home").waitFor();
    const metricGroup=page.getByRole("group",{name:"資產圖表指標"});
    assert.equal(await metricGroup.count(),0,"historical cost and cumulative gain not shown on home");
    await page.getByRole("button",{name:"隱藏資產金額"}).click();
    assert.equal(await page.getByTestId("workbench-networth").innerText(),"••••••");
    assert.equal(await metricGroup.count(),0,"private mode removes irrelevant chart controls");
    assert.equal(await page.getByTestId("daily-priority").count(),0,"private mode hides portfolio-specific tasks");
    await page.getByRole("button",{name:"顯示資產金額"}).click();
    await page.getByTestId("home-market-toggle").click();
    await page.getByTestId("taiex-plot").waitFor({timeout:20000});
    await checkLayout(page,viewport.name,"workbench-home");
    if(viewport.name==="iphone-390"){
      await page.locator(".app-topbar").getByRole("button",{name:"設定與資料"}).click();
      await page.getByText("首頁模組與排序",{exact:true}).click();
      const prefs=page.getByRole("group",{name:"首頁模組"});
      assert.ok(await prefs.getByRole("checkbox",{name:/風險與資料狀態/}).isDisabled());
      await prefs.getByRole("checkbox",{name:"市場走勢",exact:true}).uncheck();
      await prefs.getByRole("button",{name:"上移 風險與資料狀態"}).click();
      await prefs.getByRole("button",{name:"上移 風險與資料狀態"}).click();
      assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1")),originalData);
      await nav.getByRole("button",{name:"今日",exact:true}).click();
      await page.getByTestId("workbench-home").waitFor();
      assert.equal(await page.getByTestId("home-market-summary").count(),0);
      assert.equal(await page.getByTestId("public-data-health").count(),1,"market health remains visible");
      assert.equal(await page.locator(".workbench-home .workbench-priority").count(),1);
      assert.ok(await page.locator(".workbench-priority").evaluate(el=>el.getBoundingClientRect().top < document.querySelector(".workbench-drivers").getBoundingClientRect().top));
      await page.reload({waitUntil:"domcontentloaded"});
      await page.getByTestId("workbench-home").waitFor();
      assert.equal(await page.getByTestId("home-market-summary").count(),0,"home preferences survive reload");
      await page.locator(".app-topbar").getByRole("button",{name:"設定與資料"}).click();
      await page.getByText("首頁模組與排序",{exact:true}).click();
      await page.getByRole("button",{name:"恢復首頁預設"}).click();
      await nav.getByRole("button",{name:"今日",exact:true}).click();
      await page.getByTestId("home-market-summary").waitFor();
    }
    await nav.getByRole("button",{name:"資產",exact:true}).click();
    await page.getByRole("group",{name:"資產分類"}).waitFor();
    await checkLayout(page,viewport.name,"workbench-assets");
    await clickWithinContent(page,page.getByRole("group",{name:"資產分類"}).getByRole("button",{name:"風險",exact:true}));
    const stress=page.getByTestId("portfolio-stress-test");
    await stress.waitFor();
    assert.equal(await stress.getByTestId("stress-result").count(),0,"stress scenario is collapsed by default");
    const savedBefore=await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1"));
    await clickWithinContent(page,stress.getByRole("button",{name:/市場壓力測試/}));
    assert.equal(await stress.getByRole("button",{name:/市場壓力測試/}).getAttribute("aria-expanded"),"true");
    const result=stress.getByTestId("stress-result");
    try{await result.waitFor({timeout:10000});}catch(error){console.error("Stress panel fixture diagnostic",await stress.innerText());throw error;}
    await clickWithinContent(page,stress.getByRole("button",{name:"台幣升值",exact:true}));
    assert.equal(await stress.getByRole("slider",{name:"美元兌台幣變動"}).inputValue(),"-10");
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1")),savedBefore,"scenario must not modify local portfolio");
    await checkLayout(page,viewport.name,"portfolio-stress-test");
    const overlap=page.getByTestId("etf-overlap");
    await overlap.waitFor();
    assert.equal(await overlap.getByRole("button",{name:/ETF 成分重疊比較/}).getAttribute("aria-expanded"),"false");
    await clickWithinContent(page,overlap.getByRole("button",{name:/ETF 成分重疊比較/}));
    assert.equal(await overlap.getByRole("button",{name:/ETF 成分重疊比較/}).getAttribute("aria-expanded"),"true");
    const selects=overlap.getByRole("combobox");
    if(await selects.count()){
      const a=await overlap.getByLabel("ETF A",{exact:true}).inputValue(),b=await overlap.getByLabel("ETF B",{exact:true}).inputValue();
      assert.notEqual(a,b,"ETF selectors must compare distinct funds");
      assert.ok(await overlap.getByTestId("etf-overlap-result").count()||await overlap.getByRole("status").count(),"show either disclosed overlap or missing composition warning");
    }else assert.match(await overlap.innerText(),/持有至少兩檔不同 ETF/);
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:v1")),savedBefore,"ETF comparison must not modify portfolio");
    await clickWithinContent(page,overlap.getByRole("button",{name:/ETF 成分重疊比較/}));

    await nav.getByRole("button",{name:"探索",exact:true}).click();
    await page.getByRole("group",{name:"探索工具"}).waitFor();
    const sectorRank=page.getByTestId("sector-rank-list");
    await sectorRank.getByTestId("sector-rank-row").first().waitFor({timeout:20000});
    const shortCount=await sectorRank.getByTestId("sector-rank-row").count();
    assert.ok(shortCount<=6,"market landing should not render every industry by default");
    const showAll=sectorRank.getByRole("button",{name:/顯示全部 .* 個產業/});
    if(await showAll.count()){
      await showAll.click();
      assert.ok(await sectorRank.getByTestId("sector-rank-row").count()>shortCount);
      await sectorRank.getByRole("button",{name:"收合為前六個"}).click();
    }
    const heat=page.getByTestId("sector-heatmap");
    assert.equal(await heat.getAttribute("open"),null,"heatmap is optional, not a second default list");
    await heat.locator("summary").click();
    const tile=heat.locator("button[data-sector]").first();
    const industry=await tile.getAttribute("data-sector");
    await clickWithinContent(page,tile);
    assert.equal(await page.getByLabel("搜尋市場產業").inputValue(),industry);
    await clickWithinContent(page,page.getByRole("button",{name:"清除產業篩選"}));
    await clickWithinContent(page,heat.locator("summary"));
    await page.getByRole("button",{name:"月營收基本面"}).click();
    await sectorRank.getByTestId("sector-rank-row").first().waitFor({timeout:20000});
    assert.ok(await sectorRank.getByTestId("sector-rank-row").count()<=6);
    await page.getByRole("button",{name:"市場日行情"}).click();
    await sectorRank.getByTestId("sector-rank-row").first().waitFor({timeout:20000});
    await checkLayout(page,viewport.name,"compact-market-explore");
    await page.getByRole("button",{name:"選股 Scanner",exact:true}).click();
    await page.getByTestId("decision-scanner").waitFor();
    await checkLayout(page,viewport.name,"workbench-explore");
    await page.getByRole("button",{name:"個股研究",exact:true}).click();
    await page.getByPlaceholder("搜尋股票／ETF 代號、名稱或產業").fill("2330");
    await page.getByRole("button",{name:/2330.*台積電/}).first().click({timeout:20000});
    // The selected security must replace the browse list, not push the chart down.
    const browse=page.getByTestId("stock-research-browse");
    const stockPriceSummary=page.getByTestId("stock-research-price-summary");
    await stockPriceSummary.waitFor();
    assert.equal(await browse.count(),0,"stock browse list collapses after selection");
    assert.equal(await page.getByPlaceholder("搜尋股票／ETF 代號、名稱或產業").inputValue(),"");
    await page.getByRole("button",{name:"瀏覽標的",exact:true}).click();
    await browse.waitFor();
    await page.getByRole("button",{name:"收起標的",exact:true}).click();
    assert.equal(await browse.count(),0);
    await page.getByPlaceholder("搜尋股票／ETF 代號、名稱或產業").fill("zzzz-no-stock-fixture");
    await browse.getByText("找不到符合的標的，請修改搜尋或篩選條件。",{exact:true}).waitFor();
    await page.getByRole("button",{name:"收起標的",exact:true}).click();
    await stockPriceSummary.waitFor();
    await checkLayout(page,viewport.name,"compact-stock-overview");
    const securityTabs=page.getByRole("group",{name:"個股研究分類"});
    const tabGeometry=()=>securityTabs.evaluate(el=>[...el.querySelectorAll("button")].map(b=>({label:b.textContent.trim(),width:b.getBoundingClientRect().width,weight:getComputedStyle(b).fontWeight,animation:getComputedStyle(b).animationName})));
    const beforeTab=await tabGeometry();
    await securityTabs.getByRole("button",{name:"財務",exact:true}).click();
    const afterTab=await tabGeometry();
    assert.equal(await securityTabs.getByRole("button",{name:"財務",exact:true}).getAttribute("aria-pressed"),"true");
    assert.deepEqual(afterTab,beforeTab,"changing research tabs must not resize or fade labels");
    assert.ok(afterTab.every(b=>b.animation==="none"),"tab selection uses a stable label and color indicator");
    await page.getByRole("heading",{name:"市場與估值",exact:true}).waitFor();
    assert.equal(await page.getByTestId("workbench-price-chart").count(),0,"financial tab unmounts chart");
    await securityTabs.getByRole("button",{name:"籌碼",exact:true}).click();
    await page.getByRole("heading",{name:"法人最近 10 個交易日",exact:true}).waitFor();
    await securityTabs.getByRole("button",{name:"事件",exact:true}).click();
    await page.getByRole("heading",{name:"2330 台積電 重大訊息",exact:true}).waitFor();
    await checkLayout(page,viewport.name,"workbench-stock-events");
    await securityTabs.getByRole("button",{name:"總覽",exact:true}).click();
    await page.getByTestId("stock-decision-result").waitFor({timeout:30000});
    const priceChart=page.getByTestId("workbench-price-chart");
    await priceChart.waitFor({timeout:30000});
    // Preserve the shared chart contract, and exercise the new chart instead
    // of merely falling back to the old implementation.
    const proChart=priceChart.getByTestId("technical-analysis");
    const simpleEntry=priceChart.getByRole("button",{name:"開啟專業技術分析",exact:true});
    if(await simpleEntry.isVisible()){await priceChart.getByTestId("simple-workbench-price-chart").waitFor();await simpleEntry.click();}
    await proChart.waitFor();
    await proChart.getByRole("img",{name:"互動歷史價格主圖"}).waitFor();
    for(const period of ["週K","月K","日K"]){
      const button=proChart.getByRole("button",{name:period,exact:true});
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"),"true");
    }
    const closeButton=proChart.getByRole("button",{name:"收盤線",exact:true});
    await closeButton.click();
    assert.equal(await closeButton.getAttribute("aria-pressed"),"true");
    const dateSlider=proChart.getByRole("slider",{name:"查看圖表日期"});
    const dateValue=proChart.getByTestId("technical-selected-date");
    const lastDate=await dateValue.innerText();
    await dateSlider.fill("0");
    assert.equal(await dateSlider.inputValue(),"0");
    assert.ok(await dateValue.innerText() < lastDate,"date slider must select an earlier visible candle");
    await proChart.getByRole("img",{name:"MACD歷史曲線",exact:true}).waitFor();
    await proChart.getByRole("img",{name:"RSI歷史曲線",exact:true}).waitFor();
    const patternPanel=proChart.getByTestId("technical-pattern-research");
    await patternPanel.waitFor();
    await patternPanel.getByRole("button",{name:"指標背離",exact:true}).click();
    assert.equal(await patternPanel.getByRole("button",{name:"指標背離",exact:true}).getAttribute("aria-pressed"),"true");
    await patternPanel.getByRole("button",{name:"全部訊號",exact:true}).click();
    await proChart.getByRole("button",{name:"開始重播",exact:true}).click();
    await proChart.getByText(/已揭露 .* 根；/).waitFor();
    const replayBefore=await proChart.getByText(/已揭露 .* 根；/).innerText();
    await proChart.getByRole("button",{name:"下一根",exact:true}).click();
    assert.notEqual(await proChart.getByText(/已揭露 .* 根；/).innerText(),replayBefore);
    await proChart.getByRole("button",{name:"結束",exact:true}).click();
    await proChart.getByRole("button",{name:"全螢幕",exact:true}).click();
    await proChart.getByRole("button",{name:"退出全螢幕",exact:true}).click();
    await checkLayout(page,viewport.name,"workbench-stock");
    await priceChart.getByRole("button",{name:"切換簡易圖",exact:true}).click();
    const simpleChart=priceChart.getByTestId("simple-workbench-price-chart");
    await simpleChart.waitFor();
    const chartOptions=simpleChart.getByTestId("simple-chart-options");
    assert.equal(await chartOptions.getAttribute("open"),null,"advanced chart options default collapsed");
    await chartOptions.locator(":scope > summary").click();
    const countSelect=chartOptions.getByLabel("圖表筆數");
    const priorCount=await countSelect.inputValue();
    await countSelect.selectOption(priorCount==="30"?"60":"30");
    await countSelect.selectOption(priorCount);
    await chartOptions.locator(":scope > summary").click();
    await simpleChart.getByRole("button",{name:"週K",exact:true}).click();
    const plot= simpleChart.getByTestId("static-price-plot");
    const plotBefore=await plot.innerHTML();
    await simpleChart.getByRole("slider",{name:"查看圖表日期"}).fill("0");
    assert.equal(await plot.innerHTML(),plotBefore,"changing the cursor must not change candle/MA/volume geometry");
    const dateLabel=simpleChart.getByTestId("simple-selected-date"),firstDate=await dateLabel.innerText();
    const svg=simpleChart.getByRole("img",{name:"官方歷史價格、日均線與成交股數圖"});await svg.scrollIntoViewIfNeeded();
    await svg.evaluate(el=>{const p=el.createSVGPoint();p.x=490;p.y=100;const pt=p.matrixTransform(el.getScreenCTM());el.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerId:1,pointerType:"mouse",button:0,clientX:pt.x,clientY:pt.y}));});
    assert.ok((await dateLabel.innerText())>=firstDate,"chart selects a real observed date via pointer");
    assert.equal(await plot.innerHTML(),plotBefore,"pointer cursor does not alter actual price geometry");
    assert.equal(await simpleChart.getByRole("button",{name:"週K",exact:true}).getAttribute("aria-pressed"),"true");
    await priceChart.getByRole("button",{name:"開啟專業技術分析",exact:true}).click();
    await proChart.waitFor();
    assert.equal(await proChart.getByRole("button",{name:"收盤線",exact:true}).getAttribute("aria-pressed"),"true","pro chart mode survives switching");
    await checkLayout(page,viewport.name,"workbench-stock-restored");
    await priceChart.getByRole("button",{name:"切換簡易圖",exact:true}).click();
    await simpleChart.waitFor();assert.equal(await simpleChart.getByRole("button",{name:"週K",exact:true}).getAttribute("aria-pressed"),"true","simple chart period survives remount");
    await priceChart.getByRole("button",{name:"開啟專業技術分析",exact:true}).click();
    await nav.getByRole("button",{name:"探索",exact:true}).click();
    await page.getByRole("button",{name:"自選清單",exact:true}).click();
    await page.getByTestId("decision-scanner").getByLabel("掃描範圍").waitFor();
    assert.equal(await page.getByTestId("decision-scanner").getByLabel("掃描範圍").inputValue(),"watch");
    await page.getByTestId("decision-scanner").getByRole("button",{name:"開始六面向掃描"}).click();
    await page.getByTestId("watch-review").waitFor({timeout:30000});
    await checkLayout(page,viewport.name,"workbench-watch");
    await nav.getByRole("button",{name:"紀錄",exact:true}).click();
    await page.getByRole("group",{name:"紀錄分類"}).waitFor();
    const recordActions=page.getByTestId("ledger-record-actions");
    const specialist=recordActions.getByTestId("ledger-special-actions");
    await recordActions.getByRole("button",{name:"新增紀錄",exact:true}).waitFor();
    assert.equal(await specialist.getAttribute("open"),null,"specialist ledger actions default collapsed");
    const specialSummary=specialist.locator(":scope > summary");
    await specialSummary.click();
    for(const [label,title] of [["補歷史買賣","補登歷史買賣"],["首次買進","首次買進新標的"],["換匯","內部換匯"],["移轉持股","持股帳戶移轉"]]){
      await specialist.getByRole("button",{name:label,exact:true}).click();
      const dialog=page.getByRole("dialog",{name:title,exact:true});
      await dialog.waitFor();
      await dialog.getByRole("button",{name:"關閉",exact:true}).click();
    }
    await specialSummary.click();
    assert.equal(await specialist.getAttribute("open"),null);
    await page.getByRole("button",{name:"投資筆記",exact:true}).click();
    await page.getByRole("button",{name:"返回交易紀錄",exact:false}).click();
    await checkLayout(page,viewport.name,"workbench-records");
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByTestId("workbench-home").waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem("portfoliopilot:theme")),originalTheme);
    await page.getByRole("button",{name:"設定與資料",exact:true}).filter({visible:true}).first().click();
    await page.getByRole("group",{name:"介面版型"}).getByRole("button",{name:/經典版/}).click();
    await nav.getByRole("button",{name:"首頁",exact:true}).click();
    await page.getByRole("heading",{name:"投資總覽"}).waitFor();
    await checkLayout(page,viewport.name,"classic-restored");
    await context.close();
    await checkHoldingEconomics(viewport);
    console.log(`PASS ${viewport.name}: legacy themes, TradeScope theme, settings persistence, mobile layouts, report/CSV`);
  }

  // The supplied design reference is a desktop trading terminal.
  // Verify its defining near-black sidebar / gold active navigation at 1440px.
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    reducedMotion: "reduce"
  });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(url, { waitUntil: "domcontentloaded" });
  await desktopPage.getByRole("heading", { name: "投資總覽" }).waitFor();
  await desktopPage.getByRole("button", { name: "切換外觀模式" }).click();
  await desktopPage.getByRole("button", { name: "切換外觀模式" }).click();
  await desktopPage.waitForFunction(() => document.documentElement.classList.contains("theme-tradescope"));
  const desktopPalette = await desktopPage.evaluate(() => {
    const sidebar = document.querySelector(".app-desktop-sidebar");
    const activeTab = sidebar?.querySelector('nav button[aria-current="page"]');
    return {
      sidebar: sidebar ? getComputedStyle(sidebar).backgroundColor : null,
      active: activeTab ? getComputedStyle(activeTab).color : null,
      contentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth
    };
  });
  assert.equal(desktopPalette.sidebar, "rgb(8, 11, 10)", "desktop rail must match black trading-terminal palette");
  // Tailwind can animate text color between theme modes. Verify the stable
  // computed state, not the first animation frame after applying the class.
  await desktopPage.waitForFunction(() => {
    const active = document.querySelector('.app-desktop-sidebar nav button[aria-current="page"]');
    return active && getComputedStyle(active).color === "rgb(209, 167, 94)";
  }, undefined, { timeout: 2500 });
  assert.ok(desktopPalette.contentWidth <= desktopPalette.viewportWidth + 2, "desktop TradeScope must not horizontally overflow");
  await desktopPage.screenshot({ path: "mobile-artifacts/desktop-tradescope.png", fullPage: false, animations: "disabled" });
  await desktopPage.locator(".app-desktop-sidebar").getByRole("button",{name:"我的",exact:true}).click();
  await desktopPage.getByRole("group",{name:"介面版型"}).getByRole("button",{name:/工作台版/}).click();
  await desktopPage.locator(".app-desktop-sidebar").getByRole("button",{name:"今日",exact:true}).click();
  await desktopPage.getByTestId("workbench-home").waitFor();
  assert.equal(await desktopPage.evaluate(()=>document.documentElement.classList.contains("theme-tradescope")),true);
  assert.ok(await desktopPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"desktop workbench must not overflow");
  await desktopPage.screenshot({path:"mobile-artifacts/desktop-workbench.png",animations:"disabled"});
  await desktop.close();
  // Device-local motion preference and OS reduced-motion always take precedence.
  for(const reducedMotion of ["no-preference","reduce"]){
    const motionCtx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion,serviceWorkers:"block"});
    const motionPage=await motionCtx.newPage();await motionPage.goto(url,{waitUntil:"domcontentloaded"});
    await motionPage.getByTestId("classic-home").waitFor();
    const nav=motionPage.locator(".app-mobile-nav");await nav.getByRole("button",{name:"我的",exact:true}).click();
    const group=motionPage.getByRole("group",{name:"介面動畫"});await group.waitFor();
    const dataBefore=await motionPage.evaluate(()=>localStorage.getItem("portfoliopilot:v1"));
    const density=motionPage.getByRole("group",{name:"資訊密度"});
    const previewSizes=async()=>motionPage.locator("#settings-layout").evaluate(el=>{
      const preview=el.querySelector(".layout-preview");
      if(!preview)throw Error("Missing layout preview");
      return {preview:preview.getBoundingClientRect().height,controls:[...document.querySelectorAll(".pp-settings-personalization :is(.theme-choice,.layout-choice)")].map(b=>b.getBoundingClientRect().height)};
    });
    for(const [label,key,height] of [["舒適","comfortable",76],["標準","standard",60],["專業","professional",48]]){
      await density.getByRole("button",{name:label,exact:true}).click();
      assert.equal(await motionPage.locator("html").getAttribute("data-pp-density"),key);
      const sizes=await previewSizes();
      assert.equal(Math.round(sizes.preview),height,"decorative preview follows density");
      assert.equal(sizes.controls.length,5);
      assert.ok(sizes.controls.every(h=>h>=44),"personalization controls retain full touch targets");
      const compact=await motionPage.evaluate(()=>{
        const choices=[...document.querySelectorAll(".pp-settings-personalization :is(.theme-choice,.layout-choice)")];
        const home=document.querySelector('[data-testid="home-module-settings"]');
        return {labels:choices.map(b=>({count:b.querySelectorAll('[data-testid$="choice-label"]').length,overflow:b.scrollWidth>b.clientWidth+2,pressed:b.getAttribute("aria-pressed")})),homeHeight:home?.getBoundingClientRect().height??0,homeOpen:home?.open,homeSummaryHeight:home?.querySelector("summary")?.getBoundingClientRect().height??0};
      });
      assert.equal(compact.labels.length,5);
      assert.ok(compact.labels.every(b=>b.count===1&&!b.overflow),"compact choice labels remain readable without horizontal overflow");
      assert.equal(compact.labels.filter(b=>b.pressed==="true").length,2,"one selected theme and one selected layout");
      assert.equal(compact.homeOpen,false);
      assert.ok(compact.homeSummaryHeight>=44&&compact.homeHeight<=compact.homeSummaryHeight+4,"closed home settings has no redundant vertical padding");
      console.log("Compact personalization geometry",key,JSON.stringify(compact));
    }
    assert.equal(await motionPage.locator("html").getAttribute("data-pp-density"),"professional");
    await group.getByRole("button",{name:"流暢",exact:true}).click();
    assert.equal(await motionPage.locator("html").getAttribute("data-pp-motion"),"expressive");
    assert.equal(await motionPage.evaluate(()=>getComputedStyle(document.querySelector(".app-page-content")).animationName),reducedMotion==="reduce"?"none":"pp-page-in");
    await group.getByRole("button",{name:"關閉",exact:true}).click();
    assert.equal(await motionPage.evaluate(()=>getComputedStyle(document.querySelector(".app-page-content")).animationName),"none");
    assert.equal(await motionPage.evaluate(()=>localStorage.getItem("portfoliopilot:v1")),dataBefore,"motion must not alter financial storage");
    await motionPage.reload({waitUntil:"domcontentloaded"});await motionPage.getByTestId("classic-home").waitFor();
    assert.equal(await motionPage.locator("html").getAttribute("data-pp-motion"),"off");
    assert.equal(await motionPage.locator("html").getAttribute("data-pp-density"),"professional");
    await nav.getByRole("button",{name:"投資組合",exact:true}).click();await motionPage.getByTestId("asset-trade-actions").getByRole("button",{name:"買進",exact:true}).click();
    assert.equal(await motionPage.locator(".pp-modal").evaluate(el=>getComputedStyle(el).animationName),"none");
    const us=motionPage.getByRole("group",{name:"買進市場"});await us.getByRole("button",{name:"新增美股（手動）"}).click();
    const usForm=motionPage.getByTestId("manual-us-trade");await usForm.waitFor();
    await usForm.getByLabel("美股代號").fill("VOO");await usForm.getByLabel("美股名稱").fill("Vanguard S&P 500 ETF");
    await usForm.getByRole("combobox",{name:"美股類型",exact:true}).selectOption("etf");await motionPage.getByLabel("成交股數").fill("0.5");await motionPage.getByLabel("成交價格").fill("500");
    assert.equal(await motionPage.getByRole("button",{name:"確認記錄買進"}).isDisabled(),true,"manual US entry requires identity and actual funding confirmation");
    await motionCtx.close();
  }
  // Tablet home geometry and shared trade entry, in both layouts.
  for(const v of [{name:"ipad-portrait",width:820,height:1180},{name:"ipad-landscape",width:1180,height:820}]){
    for(const layout of ["classic","workbench"]){
      const ctx=await browser.newContext({viewport:{width:v.width,height:v.height},hasTouch:true,serviceWorkers:"block"});
      await ctx.addInitScript(layout=>{localStorage.setItem("portfoliopilot:layout",layout);localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"demo",usdTwd:32,holdings:[{id:"tablet-tw",symbol:"2330",name:"台積電",market:"TW",type:"stock",quantity:2,price:1000,averageCost:900,currency:"TWD",sector:"半導體",account:"A",priceSource:"TWSE",priceAsOf:"2026-11-27"},{id:"tablet-us",symbol:"QQQM",name:"測試 ETF",market:"US",type:"etf",quantity:2,price:90,averageCost:100,currency:"USD",sector:"ETF",account:"A",priceSource:"manual"}],journal:[],activities:[],snapshots:[],etfCompositions:[]}));},layout);
      const p=await ctx.newPage();await p.goto(url,{waitUntil:"domcontentloaded"});
      const home=p.getByTestId(layout==="classic"?"classic-home":"workbench-home");await home.waitFor({timeout:30000});
      await home.getByTestId("home-daily-moves").waitFor();
      const geometry=await p.evaluate(()=>{
        const core=document.querySelector(".pp-home-core"),asset=core?.firstElementChild?.getBoundingClientRect(),holdings=document.querySelector('[data-testid="home-market-summary"]')?.getBoundingClientRect(),rail=document.querySelector(".app-desktop-sidebar")?.getBoundingClientRect();
        return {width:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,asset:asset?.toJSON(),holdings:holdings?.toJSON(),rail:rail?.width,columns:getComputedStyle(core).gridTemplateColumns};
      });
      assert.ok(geometry.width<=geometry.viewport+2,"tablet root overflow "+JSON.stringify(geometry));
      assert.ok(geometry.rail<=65,"tablet rail must be compact");
      if(v.name==="ipad-landscape"&&layout==="workbench"){const rail=p.locator(".app-desktop-sidebar");const toggle=rail.getByRole("button",{name:"切換側欄寬度"});await toggle.click();await p.waitForFunction(()=>document.querySelector(".app-desktop-sidebar").getBoundingClientRect().width>=205);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"expanded rail must not overflow");await toggle.click();await p.waitForFunction(()=>document.querySelector(".app-desktop-sidebar").getBoundingClientRect().width<=65);assert.equal(await p.evaluate(()=>localStorage.getItem("portfoliopilot:sidebar:v1")),"collapsed");}
      assert.ok(geometry.asset&&geometry.holdings,"core summary missing");
      assert.ok(geometry.holdings.top>=geometry.asset.bottom-2,"tablet preserves full-width asset-first reading order");
      assert.equal(await home.getByTestId("home-holdings-summary").count(),0);
      assert.equal(await home.getByTestId("home-trade-actions").count(),0);
      await home.getByTestId("home-daily-moves").getByText("QQQM 測試 ETF",{exact:true}).waitFor();
      assert.match(await home.getByTestId("home-daily-moves").innerText(),/美股日行情未接入/);
      await p.screenshot({path:`mobile-artifacts/${v.name}-${layout}.png`,animations:"disabled"});
      await p.evaluate(()=>localStorage.setItem("portfoliopilot:density:v1","professional"));
      await p.reload({waitUntil:"domcontentloaded"});
      const proHome=p.locator('[data-home-presentation="professional"]');await proHome.waitFor();
      await proHome.getByTestId("home-risk-metrics").waitFor();
      assert.equal(await p.getByTestId("home-nav-details").count(),1);

      const lane=proHome.getByTestId("home-secondary-lane");await lane.waitFor();
      const sizing=await lane.evaluate(el=>{
        const a=el.children[0].getBoundingClientRect(),b=el.children[1].getBoundingClientRect(),market=document.querySelector('[data-testid="home-market-summary"]').getBoundingClientRect(),home=document.querySelector(".pp-home-page").getBoundingClientRect();
        return {container:home.width,market:market.width,a:a.toJSON(),b:b.toJSON(),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
      });
      assert.ok(sizing.market<=sizing.container+2,"professional compact market fits its lane "+JSON.stringify(sizing));
      if(sizing.container>=880){
       assert.ok(sizing.b.left>=sizing.a.right+4,"wide professional secondary cards use independent columns");
       assert.ok(Math.abs(sizing.a.top-sizing.b.top)<=2,"secondary cards must start on same row; no legacy grid whitespace "+JSON.stringify(sizing));
      }else assert.ok(sizing.b.top>=sizing.a.bottom&&sizing.b.top-sizing.a.bottom<=20,"narrow professional secondary cards stack without unintended space");
      assert.ok(sizing.overflow<=2,"professional tablet root overflow");
      await p.screenshot({path:`mobile-artifacts/${v.name}-${layout}-home-professional.png`,animations:"disabled"});
      console.log("Professional tablet home geometry PASS",v.name,layout,JSON.stringify(sizing));
      await p.evaluate(()=>localStorage.setItem("portfoliopilot:density:v1","standard"));
      await p.reload({waitUntil:"domcontentloaded"});
      await p.locator('[data-home-presentation="standard"]').waitFor();

      await p.locator(".app-desktop-sidebar").getByRole("button",{name:layout==="classic"?"投資組合":"資產",exact:true}).click();
      await p.getByTestId("asset-trade-actions").getByRole("button",{name:"買進",exact:true}).click();
      await p.getByTestId("quick-trade-form").getByLabel("搜尋買進標的").waitFor();
      await p.getByRole("button",{name:"關閉",exact:true}).click();

      const modes=p.getByRole("group",{name:"持股顯示模式"});await modes.waitFor();
      for(const [mode,label] of [["compact","精簡"],["allocation","配置"],["detail","詳細"]]){
        await modes.getByRole("button",{name:label,exact:true}).click();
        assert.equal(await p.getByTestId("holdings-display-list").getAttribute("data-display-mode"),mode);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"tablet holdings root overflow "+mode);
        await p.screenshot({path:`mobile-artifacts/${v.name}-${layout}-holdings-${mode}.png`,animations:"disabled"});
      }
      await modes.getByRole("button",{name:"精簡",exact:true}).click();
      const list=p.getByTestId("holdings-display-list");assert.equal(await list.locator("[data-holding-motion-id]").count(),2);
      await p.getByText("自訂持股欄位",{exact:true}).click();const columns=p.getByRole("group",{name:"自訂持股欄位"});const priceColumn=columns.getByRole("button",{name:"均價／現價",exact:true});await priceColumn.click();assert.equal(await priceColumn.getAttribute("aria-pressed"),"false");await priceColumn.click();
      await p.getByLabel("檢視部位").selectOption("tablet-tw");const inspector=p.getByTestId("holding-inspector");await inspector.waitFor();await inspector.getByLabel("並排比較").selectOption("tablet-us");await inspector.getByText("QQQM 測試 ETF",{exact:true}).waitFor();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"tablet populated inspector overflow");
      await inspector.getByTestId("security-trade-actions").getByRole("button",{name:"買進記帳",exact:true}).click();await p.getByTestId("quick-trade-form").waitFor();await p.getByRole("button",{name:"關閉",exact:true}).click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("portfoliopilot:v1")).activities.length),0,"cancelled tablet trade does not mutate ledger");
      await p.screenshot({path:`mobile-artifacts/${v.name}-${layout}-comparison.png`,animations:"disabled"});
      await p.locator(".app-desktop-sidebar").getByRole("button",{name:layout==="classic"?"研究":"探索",exact:true}).click();
      const research=p.getByTestId("research-workspace");await research.waitFor();
      await research.getByRole("button",{name:"ETF 深度",exact:true}).click();
      const workspace=research.getByTestId("etf-responsive-workspace");await workspace.waitFor();
      await workspace.getByLabel("搜尋 ETF 目錄").waitFor();
      const etfGeometry=await workspace.evaluate(el=>{
        const browser=el.querySelector('[data-testid="etf-browser-pane"]').getBoundingClientRect(),detail=el.querySelector('[data-testid="etf-detail-pane"]').getBoundingClientRect();
        return {width:el.getBoundingClientRect().width,browser:browser.toJSON(),detail:detail.toJSON(),rootOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
      });
      if(etfGeometry.width>=880)assert.ok(etfGeometry.detail.left>=etfGeometry.browser.right+8,"wide ETF workspace uses two independent panes");
      else assert.ok(etfGeometry.detail.top>=etfGeometry.browser.bottom,"narrow ETF workspace preserves browser-first order");
      assert.ok(etfGeometry.rootOverflow<=2,"ETF workspace does not overflow viewport");
      assert.equal(await workspace.getByLabel("選擇 ETF",{exact:true}).count(),1,"single directory, no duplicate controls");
      assert.ok(await workspace.getByLabel("搜尋 ETF 目錄").evaluate(el=>el.getBoundingClientRect().height>=44),"ETF search retains touch height");
      await p.screenshot({path:`mobile-artifacts/${v.name}-${layout}-etf-workspace.png`,animations:"disabled"});
      console.log("ETF responsive workspace",v.name,layout,JSON.stringify(etfGeometry));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
