import {decodeHtmlEntities,normalizeDate,htmlTables,textFromHtml} from "./etf-composition-data.mjs";
export const SOURCES=[
 {symbol:"00418A",name:"主動復華台灣新星",issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"},
 {symbol:"00412A",name:"主動安聯亞半導體",issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/etf-info/E0004?tab=6"},
 {symbol:"00411A",name:"主動統一前沿科技",issuer:"統一投信",kind:"pcf",url:"https://www.ezmoney.com.tw/ETF/Transaction/PCF"},
 ...[["00929","復華台灣科技優息"],["00991A","主動復華未來50"]].map(([symbol,name])=>({symbol,name,issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"})),
 ...[["00984A","主動安聯台灣高息"],["00993A","主動安聯台灣"],["00402A","主動安聯美國科技"]].map(([symbol,name])=>({symbol,name,issuer:"安聯投信",kind:"assets",url:"https://etf.allianzgi.com.tw/list-trade"})),
 ...[["006208","富邦台50"],["0052","富邦科技"],["00692","富邦公司治理"],["0057","富邦摩台"]].map(([symbol,name])=>({symbol,name,issuer:"富邦投信",kind:"assets",url:"https://websys.fsit.com.tw/FubonETF/Trade/Assets.aspx?stkId="+symbol+"&lan=TW"})),
 {symbol:"00878",name:"國泰永續高股息",issuer:"國泰投信",kind:"pcf",url:"https://www.cathaysite.com.tw/ETF/detail/ECN"},
 ...[["00730","富邦臺灣優質高息"],["00733","富邦臺灣中小"],["00892","富邦台灣半導體"],["00900","富邦特選高股息30"],["009802","富邦旗艦50"],["009809","富邦淨零ESG50"],["00405A","主動富邦台灣龍耀"]].map(([symbol,name])=>({symbol,name,issuer:"富邦投信",kind:"assets",url:"https://websys.fsit.com.tw/FubonETF/Trade/Assets.aspx?stkId="+symbol+"&lan=TW"})),
 ...[["00731","復華富時高息低波"],["00924","復華S&P500成長"],["00949","復華日本龍頭"],["00409A","主動復華全球50"],["00998A","主動復華金融股息"]].map(([symbol,name])=>({symbol,name,issuer:"復華投信",kind:"assets",url:"https://www.fhtrust.com.tw/ETF/trade_list"})),
 ...[["00939","統一台灣高息動能"],["00981A","主動統一台股增長"],["00403A","主動統一升級50"],["00757","統一FANG+"],["009811","統一美國50"],["00988A","主動統一全球創新"]].map(([symbol,name])=>({symbol,name,issuer:"統一投信",kind:"pcf",url:"https://www.ezmoney.com.tw/ETF/Transaction/PCF"})),
 {symbol:"00413A",name:"主動玉山關鍵科技",issuer:"玉山投信",kind:"assets",url:"https://www.esunam.com/ETF/trad-info",fundType:5542},
 ...[["009827","玉山未來全球算力"],["009803","玉山市值動能50"],["009810","玉山全球藍籌100"]].map(([symbol,name])=>({symbol,name,issuer:"玉山投信",kind:"assets",url:"https://www.esunam.com/ETF/trad-info"})),
 ...[["0050","元大台灣50"],["0051","元大中型100"],["0055","元大MSCI金融"],["0056","元大高股息"],["00713","元大台灣高息低波"],["00850","元大臺灣ESG永續"],["00940","元大台灣價值高息"],["00646","元大S&P500"],["00762","元大全球AI"],["009820","元大納斯達克精選"],["00990A","主動元大AI新經濟"]].map(([symbol,name])=>({symbol,name,issuer:"元大投信",kind:"assets",url:"https://www.yuantaetf.com/product/detail/"+symbol+"/ratio"}))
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

export function fromEsun(source,payload,today){
 const e=payload?.Entries;
 if(payload?.StatusCode!==0||String(e?.CFundShortName??"").trim()!==source.name||!e?.CNavDt)throw Error("E.SUN fund identity or NAV date mismatch");
 const tables=(e.DynamicTableData??[]).filter(t=>String(t.TableTitle??"").trim()==="股票");
 if(tables.length!==1)throw Error("E.SUN missing unique stock table");
 const t=tables[0],names=(t.Columns??[]).map(c=>String(c.Name??"").trim().replaceAll("（","(").replaceAll("）",")"));
 const required=["股票代號","股票名稱","股數","權重(%)"];
 const indices=required.map(label=>{const matches=names.map((n,i)=>n===label?i:-1).filter(i=>i>=0);if(matches.length!==1)throw Error("E.SUN ambiguous column "+label);return matches[0];});
 return validatedDisclosure(source,e.CNavDt,(t.Rows??[]).map(r=>({code:r[indices[0]],name:r[indices[1]],shares:r[indices[2]],weight:r[indices[3]]})),today);
}

// Only parse the dated official stock section, never the futures/ETF/region
// blocks. A visible top-five subset is NOT a full holdings table.
export function fromYuanta(source,text,today){
 const clean=String(text).replace(/\u00a0/g," ").replace(/\s+/g," ").trim();
 if(!new RegExp("(?:^|\\s)"+source.symbol+"\\s*基金簡稱").test(clean))throw Error("Yuanta fund identity missing");
 const sections=clean.split(/基金權重\s*[-－]\s*股票/);
 if(sections.length!==2)throw Error("Yuanta stock section ambiguous");
 const section=sections[1].split(/基金權重\s*[-－]|投資區域|產業分布|產業分佈/)[0];
 const dates=[...new Set([...section.matchAll(/交易日期\s*[:：]\s*(20\d{2}\/\d{2}\/\d{2})/g)].map(m=>disclosureDate(m[1])))];
 if(dates.length!==1||!dates[0])throw Error("Yuanta stock date missing");
 const rows=[];
 // Responsive display exposes either repeated field labels or a simple row grid.
 const labeled=/商品代碼\s+([\w.\-]+(?:\s+[A-Z]{2,3})?)\s+商品名稱\s+(.+?)\s+商品數量\s+([\d,.]+)\s+商品權重\s+([\d,.]+)\s*%?/g;
 for(const m of section.matchAll(labeled))rows.push({code:m[1],name:m[2],shares:m[3],weight:m[4]});
 if(!rows.length){
  const header=/商品代碼\s+商品名稱\s+商品數量\s+商品權重/;
  const body=section.split(header);
  if(body.length!==2)throw Error("Yuanta stock table header missing");
  const grid=/(?:^|\s)([\w.\-]+(?:\s+[A-Z]{2,3})?)\s+([^\d][^]*?)\s+([\d,]+(?:\.\d+)?)\s+([\d]+(?:\.\d+)?)\s*%?(?=\s|$)/g;
  for(const m of body[1].matchAll(grid))rows.push({code:m[1],name:m[2],shares:m[3],weight:m[4]});
 }
 const result=validatedDisclosure(source,dates[0],rows,today);
 // Without an explicit matching stock count we cannot attest a full list.
 // A partial or uncertain disclosure is browse-only and never projected into
 // the domestic composition/overlap engine.
 return {...result,coverageScope:"partial_or_unverified"};
}
