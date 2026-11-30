import {decodeHtmlEntities,normalizeDate} from "./etf-composition-data.mjs";
export const SOURCES=[
 {symbol:"00418A",name:"主動復華台灣新星",issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"},
 {symbol:"00412A",name:"主動安聯亞半導體",issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/etf-info/E0004?tab=6"},
 {symbol:"00411A",name:"主動統一前沿科技",issuer:"統一投信",kind:"pcf",url:"https://www.ezmoney.com.tw/ETF/Transaction/PCF"},
 ...[["00929","復華台灣科技優息"],["00991A","主動復華未來50"]].map(([symbol,name])=>({symbol,name,issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"})),
 ...[["00984A","主動安聯台灣高息"],["00993A","主動安聯台灣"],["00402A","主動安聯美國科技"]].map(([symbol,name])=>({symbol,name,issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/list-trade"}))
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
