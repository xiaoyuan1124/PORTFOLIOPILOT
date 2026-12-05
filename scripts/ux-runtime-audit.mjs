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
 await page.locator("[data-storage-ready=true]").waitFor();
 const expected=screen==="home"?"home":screen==="快速搜尋"?null:["投資組合","資產","紀錄"].includes(screen)?"portfolio":["研究","探索","自選"].includes(screen)?"research":screen==="策略"?"lab":"settings";
 if(expected)await page.locator(`[data-workspace-ready="${expected}"]`).waitFor({state:"attached",timeout:30000});
 if(await page.getByTestId("workspace-loading").isVisible())throw Error("Measured loading placeholder: "+screen);
 const company=page.getByTestId("company-snapshot-research");
 if(await company.count())await company.locator("xpath=self::*[@aria-busy='false']").waitFor({timeout:30000});
 const metrics=await page.evaluate(()=>{
  const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);if(!r.width||!r.height||s.visibility!=="visible"||el.closest("[hidden],[inert],[aria-hidden=true]"))return false;
   for(let p=el.parentElement;p;p=p.parentElement)if(p.matches("details:not([open])")&&!p.querySelector(":scope > summary")?.contains(el))return false;
   return true;};
  const els=[...document.querySelectorAll("button,summary,a[href],input:not([type=hidden]),select,textarea,[role=button]")].filter(visible);
  const controls=els.map(el=>{const r=el.getBoundingClientRect();const label=el.matches("input[type=checkbox],input[type=radio]")?Array.from(el.labels??[]).find(visible):null;const hit=label?.getBoundingClientRect()??r;return {tag:el.tagName.toLowerCase(),label:el.getAttribute("aria-label")||el.innerText?.trim().slice(0,100)||el.getAttribute("placeholder")||el.getAttribute("title")||"",id:el.getAttribute("data-action-id"),width:Math.round(r.width),height:Math.round(r.height),hitWidth:Math.round(hit.width),hitHeight:Math.round(hit.height),first:r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0,disabled:el.matches(":disabled,[aria-disabled=true]"),region:el.closest(".app-mobile-nav")?"bottom-nav":el.closest(".app-topbar")?"header":el.closest(".app-desktop-sidebar")?"sidebar":el.closest("[role=dialog]")?"dialog":"content"};});
  const counts={};for(const c of controls)if(c.id)(counts[c.id]??=[]).push(c.region);
  return {height:document.documentElement.scrollHeight,width:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,controlCount:controls.length,contentControls:controls.filter(c=>c.region==="content").length,contentFirstScreen:controls.filter(c=>c.region==="content"&&c.first).length,scrollPixels:Math.max(0,document.documentElement.scrollHeight-innerHeight),firstScreen:controls.filter(c=>c.first).length,smallTargets:controls.filter(c=>!c.disabled&&(c.hitWidth<44||c.hitHeight<44)),duplicateIds:Object.entries(counts).filter(([,regions])=>regions.length>1),controls};
 });
 // Use real settings surfaces and actual component classes in all six layout/theme combinations.
 if(screen==="我的"||screen==="設定"){
  const styles=await page.evaluate(()=>{
   const card=document.getElementById("settings-appearance");
   if(!card)throw Error("Missing settings appearance card");
   const sample={radius:getComputedStyle(card).borderTopLeftRadius,shadow:getComputedStyle(card).boxShadow,buttons:[]};
   for(const cls of ["pp-primary-button","pp-ghost-button"]){
    const source=document.querySelector("button."+cls);
    if(!source)throw Error("Missing shared button "+cls);
    const probe=source.cloneNode(true);
    probe.disabled=true;
    card.appendChild(probe);
    const style=getComputedStyle(probe);
    sample.buttons.push({kind:cls,radius:style.borderTopLeftRadius,opacity:style.opacity,scale:style.scale,transform:style.transform});
    probe.remove();
   }
   return sample;
  });
  const radius=layout==="workbench"?"12px":"14px",buttonRadius=layout==="workbench"?"8px":"10px";
  if(styles.radius!==radius||styles.buttons.some(b=>b.radius!==buttonRadius||Number(b.opacity)!==.5||b.scale!=="none"||b.transform!=="none")||((layout==="workbench"||theme!=="light")&&styles.shadow!=="none"))throw Error("Shared card/button style mismatch "+JSON.stringify({layout,theme,styles}));
  console.log("Shared geometry and disabled state PASS",layout,theme,JSON.stringify(styles));
 }
 await page.addScriptTag({content:axe.source});
 const a11y=await page.evaluate(async()=>{const r=await window.axe.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});return {violations:r.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,targets:v.nodes.map(n=>n.target),elements:v.nodes.map(n=>({target:n.target,html:n.html.slice(0,240),summary:n.failureSummary?.slice(0,500)}))})),incomplete:r.incomplete.map(v=>({id:v.id,count:v.nodes.length}))};});
 report.screens.push({layout,theme,screen,...metrics,a11y});
 console.log("UX runtime",layout,theme,screen,"height",metrics.height,"controls",metrics.controlCount,"content",metrics.contentControls,"scrollPx",metrics.scrollPixels,"first",metrics.firstScreen,"small",metrics.smallTargets.length,"axe",a11y.violations.length);
 console.log("UX details",layout,theme,screen,JSON.stringify({small:metrics.smallTargets.map(c=>({label:c.label||c.id||c.tag,region:c.region,width:c.hitWidth,height:c.hitHeight})),duplicates:metrics.duplicateIds,accessibility:a11y.violations.map(v=>({id:v.id,impact:v.impact,targets:v.targets,elements:v.elements}))}));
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
    const nav=page.locator(".app-mobile-nav");
    for(const name of layout==="classic"?["投資組合","研究","策略","我的"]:["資產","探索","自選","紀錄"]){
     await nav.getByRole("button",{name,exact:true}).click();
     await page.waitForFunction(()=>window.scrollY<=2);
     await measure(page,layout,theme,name);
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
const blocking=report.screens.flatMap(s=>[...(s.layout==="classic"&&s.screen==="策略"&&s.height>2100?[{layout:s.layout,theme:s.theme,screen:s.screen,kind:"strategy-height-budget",height:s.height,limit:2100}]:[]),...s.smallTargets.map(c=>({layout:s.layout,theme:s.theme,screen:s.screen,kind:"touch-target",label:c.label||c.id||c.tag})),...s.a11y.violations.filter(v=>v.impact==="serious"||v.impact==="critical").map(v=>({layout:s.layout,theme:s.theme,screen:s.screen,kind:v.id,targets:v.targets}))]);
if(report.errors.length||blocking.length){console.error("Web release UX gate",JSON.stringify({errors:report.errors,blocking}));process.exitCode=1;}
