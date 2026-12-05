import {readFile,writeFile,rename} from "node:fs/promises";
import {validateOfficialEtfAsOf,applySectorMap} from "./lib/etf-composition-data.mjs";
import {mergeEtfCompositionHistory} from "./lib/etf-composition-history.mjs";
import {SOURCES,fromFuhhwa,fromAllianz,fromPresident,mergeDisclosures,presidentFundList,fromFubon,fromCathay,fromEsun,fromYuanta} from "./lib/etf-global-disclosures.mjs";
import {textFromHtml} from "./lib/etf-composition-data.mjs";
const dir="public/data",path=dir+"/tw-etf-disclosures.json",compositionPath=dir+"/tw-etf-compositions.json";
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const prior=async p=>{try{return JSON.parse(await readFile(p,"utf8"));}catch(e){if(e.code==="ENOENT")return null;throw e;}};
const previous=await prior(path)??{history:[],sources:[]};
const previousCompositions=await prior(compositionPath);
const dates=Array.from({length:8},(_,i)=>{const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-i);return d.toISOString().slice(0,10);});
const slash=s=>s.replaceAll("-","/");
const roc=s=>String(Number(s.slice(0,4))-1911)+"/"+slash(s.slice(5));
// Ordinary public-site sessions only. Respect HTTP failures; no CAPTCHA or WAF bypass.
const updateDeadline=Date.now()+195_000;
function session(origin){
 const jar=new Map(),deadline=Math.min(Date.now()+45_000,updateDeadline);
 return async (url,{json,headers={}}={})=>{
  let current=new URL(url),body=json;
  for(let redirects=0;redirects<=3;redirects++){
   if(current.origin!==origin)throw Error("Unexpected issuer redirect origin");
   let r;
   for(let attempt=0;attempt<2;attempt++){
    try{
     const remaining=deadline-Date.now();if(remaining<=0)throw Error("Issuer deadline exceeded");
     r=await fetch(current,{method:body===undefined?"GET":"POST",redirect:"manual",headers:{"user-agent":"PortfolioPilot public research (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",accept:body===undefined?"application/json,text/html":"application/json",...(body===undefined?{}:{"content-type":"application/json"}),...(jar.size?{cookie:[...jar].map(([k,v])=>k+"="+v).join("; ")}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(Math.min(12_000,remaining))});
     break;
    }catch(e){
     if(attempt===1)throw Error("Issuer network "+current.hostname+current.pathname+": "+String(e)+" ("+String(e.cause?.code??e.cause?.message??"unknown")+")");
     await new Promise(resolve=>setTimeout(resolve,700));
    }
   }
   for(const raw of r.headers.getSetCookie()){const pair=raw.split(";")[0];const i=pair.indexOf("=");if(i>0)jar.set(pair.slice(0,i),pair.slice(i+1));}
   if([301,302,303,307,308].includes(r.status)){
    const location=r.headers.get("location");if(!location)throw Error("Issuer redirect missing location");
    current=new URL(location,current);
    if(r.status===303||((r.status===301||r.status===302)&&body!==undefined))body=undefined;
    continue;
   }
   if(!r.ok)throw Error("Issuer HTTP "+r.status+" "+current.pathname);
   return r;
  }
  throw Error("Issuer redirect limit");
 };
}
function unique(rows,pred,label){const matches=rows.filter(pred);if(matches.length!==1)throw Error("No unique "+label);return matches[0];}
async function recent(fetchDate){const errors=[];for(const date of dates){try{return await fetchDate(date);}catch(e){errors.push(String(e));if(/HTTP (401|403|429)|Issuer network|Issuer deadline/.test(String(e)))throw e;}}throw Error(errors.at(-1)??"No recent disclosure");}
async function fetchFuhhwa(source){
 const base="https://www.fhtrust.com.tw",get=session(base),list=await (await get(base+"/api/fundList?ec001=3")).json();
 const fund=unique(list.result??[],x=>String(x.etf002).trim()===source.symbol,"Fuhhwa fund");
 return recent(async date=>{const q=new URLSearchParams({fundID:fund.fundID,qDate:slash(date)});return fromFuhhwa(source,await (await get(base+"/api/assets?"+q)).json(),today);});
}
async function fetchAllianz(source){
 const base="https://etf.allianzgi.com.tw",page=base+"/list-trade",api=base+"/webapi/api/",request=session(base);
 await request(page);const token=(await (await request(api+"AntiForgery/GetAntiForgeryToken")).json()).token;
 if(typeof token!=="string"||!token)throw Error("Public antiforgery token unavailable");
 const post=async (endpoint,json)=>await (await request(api+endpoint,{json,headers:{"X-XSRF-TOKEN":token,referer:page,origin:base}})).json();
 const types=await post("Category/GetFundTypeDropdownOptions",{});
 const type=unique(types.Entries??[],x=>String(x.Name).includes("主動"),"Allianz active fund type");
 const list=await post("Category/GetFundDropdownOptions",{TypeId:type.Id});
 const fund=unique(list.Entries??[],x=>String(x.SecuritiesCode).trim()===source.symbol,"Allianz fund");
 return recent(async date=>fromAllianz(source,await post("Fund/GetFundTradeInfo",{Type:1,Keyword:"",FundNo:fund.FundNo,Date:date}),today));
}
async function fetchPresident(source){
 const base="https://www.ezmoney.com.tw",page=source.url,request=session(base);
 const html=await (await request(page)).text();
 const list=presidentFundList(html);
 const fund=unique(list,x=>String(x.sStockNo).trim()===source.symbol,"President fund");
 return recent(async date=>fromPresident(source,await (await request(base+"/ETF/Transaction/GetPCF",{json:{fundCode:fund.sFundCode,date:roc(date),specificDate:true},headers:{referer:page,origin:base}})).json(),today));
}
async function fetchFubon(source){
 const get=session("https://websys.fsit.com.tw");
 return fromFubon(source,await (await get(source.url)).text(),today);
}
async function fetchCathay(source){
 const base="https://cwapi.cathaysite.com.tw",get=session(base);
 async function read(path,params){const r=await (await get(base+"/api/"+path+"?"+new URLSearchParams(params))).json();if(r.success!==true)throw Error("Cathay "+path+" failed");return r.result;}
 const list=await read("ETF/GetETFList",{FundType:"",PerPageCount:"9999",status:"1"});
 const fund=unique(Array.isArray(list)?list:list?.list??[],r=>String(r.stockCode).trim()===source.symbol,"Cathay fund");
 if(!fund.fundCode)throw Error("Missing Cathay fund code");
 const params={FundCode:fund.fundCode,IsTest:"false",status:"1"};
 const pcf=await read("BuySale/GetBuySale",params);
 const [stocks,weights]=await Promise.all([read("BuySale/GetStocksList",{...params,SearchDate:String(pcf.date)}),read("ETF/GetIndexStockWeights",{fundCode:fund.fundCode,status:"1"})]);
 return fromCathay(source,pcf,stocks,weights,today);
}
async function fetchEsun(source){
 const base="https://www.esunam.com",get=session(base);
 const post=async (method,json)=>{const result=await (await get(base+"/ETFAPI/"+method,{json,headers:{referer:base+"/ETF/trad-info",origin:base}})).json();if(result.StatusCode!==0)throw Error("E.SUN "+method+" failed");return result;};
 let types=source.fundType?[source.fundType]:[];
 if(!types.length){const entries=(await post("GetETFFundTypes",{})).Entries;if(!Array.isArray(entries)||entries.length>12)throw Error("E.SUN fund types schema changed");types=[...new Set(entries.map(t=>t.TypeID??t.TypeId??t.ID??t.Id).map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))];if(!types.length)throw Error("E.SUN no valid fund type IDs");}
 const found=new Map(),names=new Set();for(const TypeID of types){const entries=(await post("GetETFFundSelectList",{TypeID})).Entries;if(!Array.isArray(entries))throw Error("E.SUN fund directory invalid");for(const e of entries){const name=String(e.FundShortName??"").trim();if(name)names.add(name);if([source.name,...(source.fundAliases??[])].includes(name)&&e.FundNo){const fund=String(e.FundNo);if(found.has(fund)&&found.get(fund)!==name)throw Error("E.SUN conflicting directory names");found.set(fund,name);}}}
 if(found.size!==1)throw Error("E.SUN no unique exact fund name "+source.name+"; issuer directory names: "+[...names].slice(0,30).join(" / "));
 const [FundNo,matchedName]=[...found.entries()][0];const payload=await post("GetFundTradeInfo",{FundNo,Date:null});
 if(String(payload.Entries?.CFundShortName??"").trim()!==matchedName)throw Error("E.SUN directory/response identity mismatch");
 return fromEsun(source,payload,today);
}
async function fetchYuanta(source){const base="https://www.yuantaetfs.com",get=session(base);return fromYuanta(source,textFromHtml(await (await get(source.url)).text()),today);}
const only=process.env.ETF_DISCLOSURE_SYMBOLS?.split(",").map(s=>s.trim()).filter(Boolean);
if(only?.some(code=>!SOURCES.some(s=>s.symbol===code)))throw Error("Unknown requested issuer");
const selected=only?SOURCES.filter(s=>only.includes(s.symbol)):SOURCES;
const fetched=[],statuses=(previous.sources??[]).filter(s=>!selected.some(x=>x.symbol===s.symbol));
async function refreshSource(source){
 try{
  if(Date.now()>=updateDeadline)throw Error("ETF update time budget exhausted");
  const result=await (source.issuer==="玉山投信"?fetchEsun(source):source.issuer==="元大投信"?fetchYuanta(source):source.issuer==="復華投信"?fetchFuhhwa(source):source.issuer==="安聯投信"?fetchAllianz(source):source.issuer==="富邦投信"?fetchFubon(source):source.issuer==="國泰投信"?fetchCathay(source):fetchPresident(source));
  const latest=previous.history.filter(d=>d.symbol===source.symbol).sort((a,b)=>b.asOf.localeCompare(a.asOf))[0];
  if(latest&&latest.asOf>result.asOf)throw Error("Issuer returned older date");
  fetched.push(result);statuses.push({...source,status:"ok",asOf:result.asOf});
  console.log(source.symbol,result.asOf,result.holdings.length,"stock rows",result.stockWeightPct.toFixed(2),"%");
 }catch(e){statuses.push({...source,status:previous.history.some(d=>d.symbol===source.symbol)?"stale":"error",error:String(e)});console.warn(source.symbol,String(e));if(/HTTP (401|403|429)/.test(String(e)))return "blocked";}
}
// Bound concurrency across issuers; never send parallel requests to the same issuer.
const issuerGroups=Map.groupBy(selected,s=>s.issuer);
await Promise.all([...issuerGroups.values()].map(async group=>{for(const source of group){const outcome=await refreshSource(source);if(outcome==="blocked"){for(const rest of group.slice(group.indexOf(source)+1))statuses.push({...rest,status:previous.history.some(d=>d.symbol===rest.symbol)?"stale":"error",error:"Issuer access denied or rate limited; no further requests attempted"});break;}}}));
statuses.sort((a,b)=>a.symbol.localeCompare(b.symbol));fetched.sort((a,b)=>a.symbol.localeCompare(b.symbol));
const history=mergeDisclosures(previous.history,fetched);
const atomic=async (p,data)=>{await writeFile(p+".tmp",JSON.stringify(data)+"\n","utf8");await rename(p+".tmp",p);};
await atomic(path,{version:1,generatedAt:new Date().toISOString(),sources:statuses,history});
// Existing Taiwan-only composition engine: only the domestic fund, only
// unambiguous official Taiwan securities, never truncate foreign rows.
let compositionCache=previousCompositions;
const domesticCodes=new Set(["00418A","006208","0052","00692","0057","00929","00991A","00984A","00993A","00730","00733","00892","00900","009802","009809","00405A","00731","00998A","00413A","009803"]);
for(const domestic of fetched.filter(d=>d.kind==="assets"&&!d.coverageScope&&domesticCodes.has(d.symbol))){
 if(!compositionCache)break;
 try{
 const rev=await prior(dir+"/tw-revenue.json"),q=await prior(dir+"/tw-quotes.json");
 const known=new Map();for(const row of q?.quotes??[]){const code=row.code;known.set(code,(known.get(code)??0)+1);}
 const mapped=domestic.holdings.map(r=>({...r,symbol:r.code.replace(/\s+(TT|TW)$/i,"")}));
 if(mapped.every(r=>/^\d{4}$/.test(r.symbol)&&known.get(r.symbol)===1)&&new Set(mapped.map(r=>r.symbol)).size===mapped.length&&domestic.stockWeightPct<=100.5){
  const sectors=new Map((rev?.rows??[]).map(r=>[r.code,r.industry]));
  const composition=validateOfficialEtfAsOf(applySectorMap({id:"composition:TW:"+domestic.symbol,etfMarket:"TW",etfSymbol:domestic.symbol,etfName:domestic.name,asOf:domestic.asOf,sourceName:domestic.issuer,sourceUrl:domestic.url,sourceType:"official_issuer",constituents:mapped.filter(r=>r.weightPct>0).map(r=>({market:"TW",symbol:r.symbol,name:r.name,weightPct:r.weightPct,sector:"未分類"}))},sectors),today,compositionCache.compositions.find(c=>c.etfSymbol===domestic.symbol));
  const compositions=[...compositionCache.compositions.filter(c=>c.etfSymbol!==domestic.symbol),composition];
  const sources=[...compositionCache.sources.filter(s=>s.symbol!==domestic.symbol),{symbol:domestic.symbol,name:domestic.name,sourceName:domestic.issuer,sourceUrl:domestic.url,fetchedAt:new Date().toISOString(),status:"ok"}];
  compositionCache={...compositionCache,compositions,sources,history:mergeEtfCompositionHistory([...compositionCache.history,...compositionCache.compositions],compositions)};
  await atomic(compositionPath,compositionCache);
  console.log(domestic.symbol+" integrated into domestic composition cache");
 }else throw Error("Domestic identity or stock-weight mapping not fully verified; raw disclosure retained");
 }catch(e){console.warn(domestic.symbol+" domestic mapping: "+String(e));if(compositionCache.sources.some(s=>s.symbol===domestic.symbol)){compositionCache={...compositionCache,sources:compositionCache.sources.map(s=>s.symbol===domestic.symbol?{...s,status:"stale",error:String(e),fetchedAt:new Date().toISOString()}:s)};}}
}
if(compositionCache){const failed=new Map(statuses.filter(s=>domesticCodes.has(s.symbol)&&s.status!=="ok").map(s=>[s.symbol,s]));
 compositionCache={...compositionCache,sources:compositionCache.sources.map(s=>failed.has(s.symbol)?{...s,status:"stale",error:failed.get(s.symbol).error,fetchedAt:new Date().toISOString()}:s)};
 await atomic(compositionPath,compositionCache);
}
