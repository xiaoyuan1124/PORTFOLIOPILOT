// Local synthetic UX baseline; never transmit personal portfolios or analytics.
import {chromium} from "playwright";
import axe from "axe-core";
import {mkdir,writeFile} from "node:fs/promises";
const url=process.env.PORTFOLIOPILOT_MOBILE_URL??"http://127.0.0.1:4173/PORTFOLIOPILOT/";
const browser=await chromium.launch({headless:true});
const report={kind:"synthetic-mobile-audit",notes:["Repeated action IDs are review candidates, not deletion orders.","Axe is automated and cannot certify full accessibility.","No user data, no real-user telemetry or FPS claim."],screens:[],errors:[]};
async function measure(page,layout,theme,screen){
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.locator(".app-page-content").waitFor();
 const metrics=await page.evaluate(()=>{
  const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);if(!r.width||!r.height||s.visibility!=="visible"||el.closest("[hidden],[inert],[aria-hidden=true]"))return false;
   for(let p=el.parentElement;p;p=p.parentElement)if(p.matches("details:not([open])")&&!p.querySelector(":scope > summary")?.contains(el))return false;
   return true;};
  const els=[...document.querySelectorAll("button,summary,a[href],input:not([type=hidden]),select,textarea,[role=button]")].filter(visible);
  const controls=els.map(el=>{const r=el.getBoundingClientRect();return {tag:el.tagName.toLowerCase(),label:el.getAttribute("aria-label")||el.innerText?.trim().slice(0,100)||el.getAttribute("placeholder")||el.getAttribute("title")||"",id:el.getAttribute("data-action-id"),width:Math.round(r.width),height:Math.round(r.height),first:r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0,disabled:el.matches(":disabled,[aria-disabled=true]"),region:el.closest(".app-mobile-nav")?"bottom-nav":el.closest(".app-topbar")?"header":el.closest(".app-desktop-sidebar")?"sidebar":el.closest("[role=dialog]")?"dialog":"content"};});
  const counts={};for(const c of controls)if(c.id)(counts[c.id]??=[]).push(c.region);
  return {height:document.documentElement.scrollHeight,width:document.documentElement.scrollWidth,viewport:innerWidth,controlCount:controls.length,firstScreen:controls.filter(c=>c.first).length,smallTargets:controls.filter(c=>!c.disabled&&(c.width<44||c.height<44)),duplicateIds:Object.entries(counts).filter(([,regions])=>regions.length>1),controls};
 });
 await page.addScriptTag({content:axe.source});
 const a11y=await page.evaluate(async()=>{const r=await window.axe.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});return {violations:r.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,targets:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.map(v=>({id:v.id,count:v.nodes.length}))};});
 report.screens.push({layout,theme,screen,...metrics,a11y});
 console.log("UX runtime",layout,theme,screen,"height",metrics.height,"controls",metrics.controlCount,"first",metrics.firstScreen,"small",metrics.smallTargets.length,"axe",a11y.violations.length);
}
try{
 for(const layout of ["classic","workbench"]){
  for(const theme of ["light","dark","tradescope"]){
   const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
   try{
    await context.addInitScript(({layout,theme})=>{localStorage.setItem("portfoliopilot:layout",layout);localStorage.setItem("portfoliopilot:theme",theme);},{layout,theme});
    const page=await context.newPage();
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.locator('[data-app-layout="'+layout+'"]').waitFor();
    await page.getByRole("heading",{name:layout==="classic"?"投資總覽":"今日",exact:true}).waitFor();
    if(theme!=="light")await page.waitForFunction(()=>document.documentElement.classList.contains("dark"));
    if(theme==="tradescope")await page.waitForFunction(()=>document.documentElement.classList.contains("theme-tradescope"));
    await measure(page,layout,theme,"home");
    if(theme!=="light")continue;
    const nav=page.locator(".app-mobile-nav");
    for(const name of layout==="classic"?["投資組合","研究","策略","我的"]:["資產","探索","自選","紀錄"]){
     await nav.getByRole("button",{name,exact:true}).click();
     await page.waitForFunction(()=>window.scrollY<=2);
     if(layout==="workbench"&&name==="探索"){
      const panel=page.getByTestId("compact-market-sector");await panel.waitFor();
      await panel.getByTestId("sector-heat-tile").first().waitFor({timeout:30000});
      const list=panel.getByTestId("compact-sector-list");await list.getByTestId("compact-sector-row").first().waitFor();
      const n=await list.getByTestId("compact-sector-row").count();if(n>6)throw Error("default sector list is not compact");
      const height=await page.evaluate(()=>document.documentElement.scrollHeight);if(height>4000)throw Error("compact default explore exceeds 4000px: "+height);
      await measure(page,layout,theme,name);
      const more=list.getByRole("button",{name:/顯示更多產業/});if(await more.count()){await more.click();if(await list.getByTestId("compact-sector-row").count()<=n)throw Error("more did not reveal sector rows");await list.getByRole("button",{name:"收合至前六個產業"}).click();}
      await panel.getByTestId("sector-heat-tile").first().click();if(!await list.getByLabel("搜尋產業").inputValue())throw Error("heat tile did not filter sector list");
      await list.getByRole("button",{name:"清除搜尋"}).click();
      await panel.getByTestId("compact-sector-rotation").locator("summary").click();await panel.getByTestId("sector-rotation").waitFor();await panel.getByTestId("compact-sector-rotation").locator("summary").click();
      await page.getByRole("button",{name:"月營收基本面",exact:true}).click();const revenue=page.getByTestId("compact-revenue-sector");await revenue.getByTestId("compact-sector-row").first().waitFor({timeout:30000});if(await revenue.getByTestId("compact-sector-row").count()>6)throw Error("revenue default not compact");await measure(page,layout,theme,"探索－月營收");
     }else await measure(page,layout,theme,name);
    }
    if(layout==="workbench"){
     await page.locator(".app-topbar").getByRole("button",{name:"設定與資料"}).click();
     await page.getByRole("heading",{name:"設定與資料",exact:true}).waitFor();
     await measure(page,layout,theme,"設定");
    }
    await page.locator(".app-topbar").getByRole("button",{name:"快速搜尋"}).click();
    await page.getByRole("dialog").waitFor();
    await measure(page,layout,theme,"快速搜尋");
   }catch(e){report.errors.push({layout,theme,error:String(e)});}
   finally{await context.close();}
  }
 }
}finally{
 await browser.close();
 await mkdir("mobile-artifacts",{recursive:true});
 await writeFile("mobile-artifacts/ux-runtime-audit.json",JSON.stringify(report,null,2)+"\n");
}
if(report.errors.length){console.error(report.errors);process.exitCode=1;}
