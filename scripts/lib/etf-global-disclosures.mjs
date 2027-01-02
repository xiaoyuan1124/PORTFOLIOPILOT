import {decodeHtmlEntities,normalizeDate,htmlTables,textFromHtml} from "./etf-composition-data.mjs";
export const SOURCES=[
 {symbol:"00418A",name:"主動復華台灣新星",issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"},
 {symbol:"00412A",name:"主動安聯亞半導體",issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/etf-info/E0004?tab=6"},
 {symbol:"00411A",name:"主動統一前沿科技",issuer:"統一投信",kind:"pcf",url:"https://www.ezmoney.com.tw/ETF/Transaction/PCF"},
 ...[["00929","復華台灣科技優息"],["00991A","主動復華未來50"]].map(([symbol,name])=>({symbol,name,issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"})),
 ...[["00984A","主動安聯台灣高息"],["00993A","主動安聯台灣"],["00402A","主動安聯美國科技"]].map(([symbol,name])=>({symbol,name,issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/list-trade"})),
 ...[["006208","富邦台50"],["0052","富邦科技"],["00692","富邦公司治理"],["0057","富邦摩台"]].map(([symbol,name])=>({symbol,name,issuer:"富邦投信",kind:"assets",url:"https://websys.fsit.com.tw/FubonETF/Trade/Assets.aspx?stkId="+symbol+"&lan=TW"})),
 {symbol:"00878",name:"國泰永續高股息",issuer:"國泰投信",kind:"pcf",url:"https://www.cathaysite.com.tw/ETF/detail/ECN"}
];
export function disclosureDate(v){
 const s=String(v??"");
 const ms=s.match(/^\/?Date\((-?\d+)(?:[+-]\d{4})?\)\/?$/);
 if(ms){const d=new Date(Number(ms[1]));return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(d):"";}
 return normalizeDate(s);
}
const number=v=>{const s=String(v??"").trim().replaceAll(",","").replace(/%$/,"").trim();return s&&/^\d+(?:\.\d+)?$/.test(s)?Number(s):NaN;};
export function validatedDisclosure(source,date,rows,today){
 const asOf=disclosureDate(date);
 if(!asOf||asOf>today)throw Error("Missing or future disclosure date");
 const seen=new Set();
 const holdings=rows.map(r=>{
  const code=String(r.code??"").trim().toUpperCase(),name=decodeHtmlEntities(r.name).trim(),shares=number(r.shares),weightPct=number(r.weight);
  if(!code||code.length>60||!name||seen.has(code)||!Number.isFinite(shares)||shares<0||!Number.isFinite(weightPct)||weightPct<0||weightPct>100)throw Error("Invalid/duplicate security row");
  seen.add(code);
  return {code,name,shares,weightPct};
 });
 const weight=holdings.reduce((sum,r)=>sum+r.weightPct,0);
 if(holdings.length<5||weight<10||weight>105)throw Error("Unverified stock coverage");
 return {...source,asOf,holdings:holdings.sort((a,b)=>b.weightPct-a.weightPct||a.code.localeCompare(b.code)),stockWeightPct:weight};
}
export function fromFuhhwa(source,payload,today){
 const r=payload?.result;
 if(!Array.isArray(r)||r.length!==1||!r[0]?.dDate)throw Error("No unique Fuhhwa asset date");
 return validatedDisclosure(source,r[0].dDate,(r[0].detail??[]).filter(x=>x.ftype==="股票").map(x=>({code:x.stockid,name:x.stockname,shares:x.qshare,weight:x.prate_addaccint})),today);
}
export function fromAllianz(source,payload,today){
 const e=payload?.Entries;
 const tables=e?.DynamicTableData?.filter(t=>String(t.TableTitle??"").startsWith("股票"))??[];
 if(!tables.length||!e.CNavDt)throw Error("No Allianz stock disclosure");
 return validatedDisclosure(source,e.CNavDt,tables.flatMap(t=>(t.Rows??[]).map(r=>({code:r[1],name:r[2],shares:r[3],weight:r[4]}))),today);
}
export function fromPresident(source,payload,today){
 const dates=[...new Set((payload?.pcf??[]).map(r=>disclosureDate(r.TranDate)).filter(Boolean))];
 if(dates.length!==1)throw Error("No unique PCF disclosure date");
 const rows=(payload?.asset??[]).filter(a=>a.AssetCode==="ST").flatMap(a=>a.Details??[]);
 return validatedDisclosure(source,dates[0],rows.map(r=>({code:r.DetailCode,name:r.DetailName,shares:r.Share,weight:r.NavRate})),today);
}
export function mergeDisclosures(previous,next,limit=60){
 const by=new Map();
 for(const d of [...previous,...next]){
  if(!d?.symbol||!normalizeDate(d.asOf)||!Array.isArray(d.holdings))throw Error("Malformed existing disclosure archive");
  by.set(d.symbol+":"+d.asOf,d);
 }
 const funds=[...new Set([...by.values()].map(x=>x.symbol))];
 return funds.flatMap(s=>[...by.values()].filter(x=>x.symbol===s).sort((a,b)=>b.asOf.localeCompare(a.asOf)).slice(0,limit));
}

// Decode HTML attributes exactly once. Re-decoding &amp;quot; changes
// legitimate JSON string contents and can break the issuer fund directory.
export function decodeAttributeOnce(s){
 const named={amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" "};
 return s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(whole,k)=>{
  if(k.startsWith("#")){const n=k[1].toLowerCase()==="x"?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):whole;}
  return named[k.toLowerCase()]??whole;
 });
}
export function presidentFundList(html){
 // Tokenize quoted tag attributes instead of stopping at a literal > inside a value.
 const tags=html.match(/<[a-zA-Z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/g)??[];
 for(const tag of tags){
  const attrs=new Map();
  for(const m of tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))attrs.set(m[1].toLowerCase(),m[2]??m[3]);
  if(attrs.get("id")!=="DataFundList")continue;
  const raw=attrs.get("data-content");
  if(!raw)throw Error("Official fund list attribute empty");
  let list;
  try{list=JSON.parse(decodeAttributeOnce(raw));}catch(err){throw Error("Official fund directory JSON invalid: "+err.message);}
  if(!Array.isArray(list))throw Error("Official fund directory format invalid");
  return list;
 }
 throw Error("Official fund list not found");
}

export function fromFubon(source,html,today){
 const text=textFromHtml(html);
 const title=new RegExp("(?:^|\\s)"+source.symbol+"\\s+"+source.name.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&"));
 if(!title.test(text))throw Error("Fubon fund identity missing");
 const dates=[...new Set([...text.matchAll(/資料日期\s*[:：]\s*(20\d{2}\/\d{2}\/\d{2})/g)].map(m=>disclosureDate(m[1])))];
 if(dates.length!==1||!dates[0])throw Error("Fubon asset date ambiguous");
 const candidates=[];
 for(const table of htmlTables(html)){
  const at=table.rows.findIndex(r=>r.map(c=>c.replace(/\s/g,"").replaceAll("（","(").replaceAll("）",")")).join("|")==="股票代碼|股票名稱|股數|金額|權重(%)");
  if(at<0)continue;
  const rows=[];let total=null;
  for(const r of table.rows.slice(at+1)){
   if(r[0]==="股票合計"){const weight=number(r.at(-1));if(Number.isFinite(weight))total=weight;break;}
   if(r.length!==5||!/^\d{4}$/.test(r[0])||!Number.isSafeInteger(number(r[2]))||!Number.isFinite(number(r[3])))throw Error("Unexpected Fubon stock table row");
   rows.push({code:r[0],name:r[1],shares:r[2],weight:r[4]});
  }
  const result=validatedDisclosure(source,dates[0],rows,today);
  if(total!==null&&Math.abs(result.stockWeightPct-total)>.1)throw Error("Fubon stock total mismatch");
  candidates.push(result);
 }
 if(candidates.length!==1)throw Error("No unique Fubon asset stock table");
 const nav=number(text.match(/基金每單位淨值\s*[\(（]新台幣[\)）]\s*([\d,.]+)/)?.[1]);
 const aum=number(text.match(/基金淨資產\s*[\(（]新台幣[\)）]\s*([\d,.]+)/)?.[1]);
 const units=number(text.match(/基金在外流通單位數\s*[\(（]單位[\)）]\s*([\d,.]+)/)?.[1]);
 const d=candidates[0];
 // NAV and units must belong to the same asset date and currency.
 if(nav>0&&aum>0&&units>0&&Math.abs(aum/units-nav)<=.03)d.fundMeta={nav,aum,units,currency:"TWD",asOf:d.asOf};
 return d;
}
export function fromCathay(source,pcf,stocks,weights,today){
 const date=disclosureDate(pcf?.preDateC),weightDate=disclosureDate(weights?.date);
 if(!date||date!==weightDate||!Array.isArray(stocks)||!Array.isArray(weights?.stockWeights))throw Error("Cathay PCF and weight dates differ");
 const byCode=new Map();
 for(const r of weights.stockWeights){
  const c=String(r.stockCode??"").trim();if(!c||byCode.has(c))throw Error("Duplicate Cathay weight");byCode.set(c,r.weights);
 }
 if(stocks.length!==byCode.size)throw Error("Cathay PCF and weight universe differs");
 const rows=stocks.map(r=>{
  const c=String(r.prod??"").trim();if(!byCode.has(c))throw Error("Cathay PCF security missing weight");
  return {code:c,name:r.prodName,shares:r.basketShares,weight:byCode.get(c)};
 });
 return validatedDisclosure({...source,kind:"pcf",shareBasis:"basket",weightBasis:"issuer_table"},date,rows,today);
}


// A raw issuer disclosure can fail or be incompatible with the domestic
// composition engine. Keep the old dated composition, but do not mislabel
// that specific source as freshly synchronized. Independent adapters are
// never relabeled (both issuer and URL must match).
export function reconcileDomesticCompositionSources(cache, attempted, integrated) {
 if(!cache)return cache;
 let changed=false;
 const sources=cache.sources.map(source=>{
  const result=attempted.find(r=>r.symbol===source.symbol&&r.issuer===source.sourceName&&r.url===source.sourceUrl&&r.kind==="assets");
  if(!result||integrated.has(source.symbol))return source;
  const status=cache.compositions.some(c=>c.etfMarket==="TW"&&c.etfSymbol===source.symbol)?"stale":"error";
  const error=result.status==="ok"?"Official disclosure received; domestic composition could not be verified":result.error??"Official disclosure refresh failed";
  if(source.status===status&&source.error===error)return source;
  changed=true;return {...source,status,error};
 });
 return changed?{...cache,sources}:cache;
}

// Ordinary public issuer sessions; bounded retries only.
export function publicIssuerSession(origin,{fetchFn=fetch,now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const jar=new Map(),deadline=now()+45_000;
 return async (url,{json,headers={}}={})=>{
  let current=new URL(url),body=json;
  for(let redirects=0;redirects<=3;redirects++){
   if(current.origin!==origin)throw Error("Unexpected issuer redirect origin");
   let r;
   for(let attempt=0;attempt<2;attempt++){
    try{
     const remaining=deadline-now();if(remaining<=0)throw Error("Issuer deadline exceeded");
     r=await fetchFn(current,{method:body===undefined?"GET":"POST",redirect:"manual",headers:{"user-agent":"PortfolioPilot public research (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",accept:body===undefined?"application/json,text/html":"application/json",...(body===undefined?{}:{"content-type":"application/json"}),...(jar.size?{cookie:[...jar].map(([k,v])=>k+"="+v).join("; ")}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(Math.min(12_000,remaining))});
     // A public GET can fail transiently even when the issuer is reachable.
     // Retry at most once within the existing deadline; never retry HTTP
     // authentication, rate limits, or an explicit Retry-After instruction.
     if(attempt===0&&body===undefined&&[408,502,503,504].includes(r.status)&&
        !r.headers.has("retry-after")&&deadline-now()>1_000){
      try{await r.body?.cancel();}catch{/* response is already unusable */}
      await sleep(700);continue;
     }
     break;
    }catch(e){
     if(attempt===1)throw Error("Issuer network "+current.hostname+current.pathname+": "+String(e)+" ("+String(e.cause?.code??e.cause?.message??"unknown")+")");
     await sleep(700);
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
