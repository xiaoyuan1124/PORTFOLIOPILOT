import assert from "node:assert/strict";

export async function checkHomeFirstScreen(browser,url){
 const measurements=[];
 for(const layout of ["classic","workbench"])for(const density of ["comfortable","standard","professional"]){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"Asia/Taipei"});
  try{
   const page=await context.newPage();
   await page.clock.install({time:new Date("2027-01-02T02:00:00Z")});
   await page.addInitScript(({layout,density})=>{
    if(localStorage.getItem("portfoliopilot:v1"))return;
    const h={id:"s",symbol:"2330",name:"台積電",type:"stock",market:"TW",currency:"TWD",sector:"半導體",quantity:2,price:120,averageCost:100,priceSource:"TWSE",priceAsOf:"2026-12-31"};
    localStorage.setItem("portfoliopilot:layout",layout);
    localStorage.setItem("portfoliopilot:density:v1",density);
    localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[h],journal:[],activities:[],snapshots:[{date:"2026-12-30",total:220,cost:200,gain:20,usdTwd:32},{date:"2026-12-31",total:240,cost:200,gain:40,usdTwd:32}]}));
   },{layout,density});
   await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),r=>r.fulfill({json:{generatedAt:"2026-12-31T07:00:00Z",sources:[],quotes:[{market:"TWSE",code:"2330",name:"台積電",date:"2026-12-31",close:120,change:5,changePct:4.35}]}}));
   await page.goto(url,{waitUntil:"domcontentloaded"});await page.locator('[data-storage-ready=true]').waitFor();
   await page.getByTestId("asset-key-metrics").waitFor();
   const primary=page.locator('[data-ux-role="daily-key-metrics"]');await primary.waitFor();
   await page.getByTestId("daily-priority").waitFor();
   await primary.getByText("2026-12-31",{exact:false}).waitFor();
   const info=await page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s)?.getBoundingClientRect();return r?{top:Math.round(r.top),bottom:Math.round(r.bottom)}:null;};return {assets:rect('[data-testid="asset-key-metrics"]'),impact:rect('[data-ux-role="daily-key-metrics"]'),alert:rect('[data-testid="home-focus-alert"]'),oldAlert:rect('[data-testid="daily-priority"]'),nav:rect('.app-mobile-nav')};});
   console.log('Home first-screen geometry',layout,density,JSON.stringify(info));
   measurements.push({layout,density,...info});
   assert.ok(info.impact.bottom<=info.nav.top,"holding impact must fit above bottom navigation");
   assert.ok(info.alert&&info.alert.bottom<=info.nav.top,"priority alert must fit above bottom navigation");
   assert.equal(await primary.count(),1,"single official holding impact summary");
   assert.match(await primary.innerText(),/10/);
   assert.match(await primary.innerText(),/非實際損益/);
   assert.match(await primary.innerText(),/1\/1 檔台股覆蓋/);
   assert.equal(await page.getByTestId('held-event-digest').getAttribute('open'),null);
   if(layout==="workbench"){
    await page.getByRole('button',{name:'隱藏資產金額'}).click();
    assert.equal(await primary.count(),0);assert.equal(await page.getByTestId('home-focus-alert').count(),0);
    await page.getByRole('button',{name:'顯示資產金額'}).click();await primary.waitFor();
   }
   const alert=page.getByTestId('home-focus-alert');const review=alert.getByRole('button');await review.click();
   await page.locator('[data-workspace-ready="portfolio"],[data-workspace-ready="lab"]').waitFor({state:'attached'});
  }finally{await context.close();}
 }
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
 try{
  const page=await context.newPage();
  await page.addInitScript(()=>{
   if(localStorage.getItem("portfoliopilot:v1"))return;
   localStorage.setItem("portfoliopilot:layout","workbench");
   localStorage.setItem("portfoliopilot:v1",JSON.stringify({dataMode:"personal",usdTwd:32,holdings:[],journal:[],activities:[],snapshots:[]}));
  });
  await page.route(u=>u.pathname.endsWith("/data/tw-quotes.json"),r=>r.fulfill({status:503,body:"unavailable fixture"}));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.locator('[data-storage-ready=true]').waitFor();
  const metric=page.locator('[data-ux-role="daily-key-metrics"]');await metric.waitFor();
  assert.match(await metric.innerText(),/—/);
  await page.evaluate(()=>localStorage.setItem("portfoliopilot:home-modules:v1",JSON.stringify({order:["drivers","market","priority"],hidden:["drivers"]})));
  await page.reload({waitUntil:"domcontentloaded"});await page.locator('[data-storage-ready=true]').waitFor();
  assert.equal(await metric.count(),0,"hidden optional drivers remain hidden");
  assert.equal(await page.getByTestId("home-focus-alert").count(),1,"mandatory alert summary remains");
 }finally{await context.close();}
 console.log('Home first-screen all 6 modes PASS',JSON.stringify(measurements));
}
