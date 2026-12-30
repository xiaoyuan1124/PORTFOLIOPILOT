import {normalizeDate,textFromHtml} from "./etf-composition-data.mjs";

// Nuxt SSR encodes a data object with aliases to primitive arguments. Parse
// only the finite literal grammar needed for the published StockWeights.
// Never execute the remote script, its assignments, or function calls.
const atom=String.raw`"(?:\\.|[^"\\])*"|[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|null|true|false`;
const ident=String.raw`[A-Za-z_$][A-Za-z0-9_$]*`;
const val=`(?:${atom}|${ident})`;
const argPattern=new RegExp(`\\s*(${atom}|void 0|Array\\(\\d+\\)|\\{\\}|\\[\\])\\s*(,|$)`,"y");
function literal(token){
 if(token.startsWith('"'))return JSON.parse(token);
 if(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token))return Number(token);
 if(token==="null")return null;
 if(token==="true"||token==="false")return token==="true";
 // Non-scalar Nuxt placeholders are not usable as a stock field.
 if(/^(?:void 0|Array\(\d+\)|\{\}|\[\])$/.test(token))return undefined;
 throw Error("Unrecognized serialized value");
}
function decodeArguments(raw,params){
 const aliases=new Map();let position=0,index=0;
 if(new Set(params).size!==params.length||params.some(p=>!new RegExp("^"+ident+"$").test(p)))throw Error("Invalid serialized aliases");
 while(position<raw.length){
  argPattern.lastIndex=position;const match=argPattern.exec(raw);
  if(!match||position===argPattern.lastIndex||index>=params.length)throw Error("Unsupported literal in issuer data");
  aliases.set(params[index++],literal(match[1]));position=argPattern.lastIndex;
 }
 if(index!==params.length)throw Error("Issuer alias count differs");
 return token=>aliases.has(token)?aliases.get(token):literal(token);
}
function singleMatches(text,pattern,label){
 const matches=[...text.matchAll(pattern)];
 if(matches.length!==1)throw Error("No unique "+label);
 return matches[0];
}
function visibleValues(section,label){
 const re=new RegExp(`<span\\b[^>]*>\\s*${label}\\s*<\\/span>\\s*<span\\b[^>]*>([^<]*)<\\/span>`,"gi");
 return [...section.matchAll(re)].map(x=>textFromHtml(x[1]));
}
export function parseYuantaStockComposition({html,etfSymbol,etfName,sourceName,sourceUrl,fundId,minStocks=45}){
 if(typeof html!=="string"||html.length>4_000_000||!/^\d{4,6}$/.test(etfSymbol))throw Error("Invalid Yuanta response or fund");
 const heading=[...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map(m=>textFromHtml(m[1])).filter(t=>t.startsWith(etfSymbol)&&t.includes("基金簡稱"));
 if(heading.length!==1)throw Error("Issuer visible identity mismatch");
 const title=singleMatches(html,/<h3\b[^>]*>\s*基金權重-股票\s*<\/h3>/g,"stock weights heading");
 const after=html.slice(title.index+title[0].length),nextHeading=after.search(/<h3\b/i);
 const section=after.slice(0,nextHeading>=0?nextHeading:after.indexOf("<script"));
 const date=normalizeDate(textFromHtml(section).match(/交易日期\s*[:：]\s*(20\d{2}[/-]\d{2}[/-]\d{2})/)?.[1]);
 if(!date)throw Error("Issuer stock weights date missing");
 const script=singleMatches(html,/<script\b[^>]*>\s*(window\.__NUXT__=\(function\(([\s\S]*?)\)[\s\S]*?\);)\s*<\/script>/g,"Nuxt holdings data");
 const raw=script[1],params=script[2].split(","),boundary=raw.lastIndexOf("}(");
 if(boundary<0||!raw.endsWith("));"))throw Error("Issuer state data boundary missing");
 const resolve=decodeArguments(raw.slice(boundary+2,-3),params);
 const summary=singleMatches(raw,new RegExp(`FundWeights:\\{Summary:\\{code:(${val})(?:,|\\})`,"g"),"fund weights identity");
 const route=singleMatches(raw,new RegExp(`routePath:(${val})\\}`,"g"),"issuer route");
 if(resolve(summary[1])!==fundId||resolve(route[1])!=="/product/detail/"+etfSymbol+"/ratio")throw Error("Issuer serialized fund identity mismatch");
 const rowsMatch=singleMatches(raw,/StockWeights:\[([\s\S]*?)\],FutureWeights:/g,"expanded stock weights");
 const rowPattern=new RegExp(`\\{code:(${val}),ym:${val},name:(${val}),ename:${val},weights:(${val}),qty:(${val})\\}`,"y");
 const rows=[];const rowText=rowsMatch[1];let pos=0;const symbols=new Set();
 while(pos<rowText.length){
  rowPattern.lastIndex=pos;const m=rowPattern.exec(rowText);
  if(!m)throw Error("Unexpected stock weight row");
  const [symbol,name,weightPct,quantity]=m.slice(1).map(resolve);
  if(typeof symbol!=="string"||!/^\d{4}$/.test(symbol)||typeof name!=="string"||!name.trim()||symbols.has(symbol)||typeof weightPct!=="number"||!Number.isFinite(weightPct)||weightPct<0||weightPct>100||!Number.isSafeInteger(quantity)||quantity<0)throw Error("Invalid or duplicate issuer stock row");
  symbols.add(symbol);rows.push({symbol,name,weightPct,quantity});
  pos=rowPattern.lastIndex;
  if(pos<rowText.length&&rowText[pos++]!==",")throw Error("Unexpected stock row separator");
 }
 const codes=visibleValues(section,"商品代碼"),names=visibleValues(section,"商品名稱"),quantities=visibleValues(section,"商品數量"),weights=visibleValues(section,"商品權重");
 if(codes.length<5||codes.length>rows.length||[names,quantities,weights].some(a=>a.length!==codes.length)||!codes.every((code,i)=>code===rows[i].symbol&&names[i]===rows[i].name&&Number(quantities[i].replaceAll(",",""))===rows[i].quantity&&Number(weights[i].replace("%",""))===rows[i].weightPct))throw Error("Expanded and visible issuer stock data disagree");
 const totalWeight=rows.reduce((sum,r)=>sum+r.weightPct,0);
 if(rows.filter(r=>r.weightPct>0).length<minStocks||totalWeight<80||totalWeight>100.5)throw Error("Issuer stock coverage insufficient or invalid");
 return {id:"composition:TW:"+etfSymbol,etfMarket:"TW",etfSymbol,etfName,asOf:date,sourceName,sourceUrl,sourceType:"official_issuer",constituents:rows.filter(r=>r.weightPct>0).map(({symbol,name,weightPct})=>({market:"TW",symbol,name,weightPct,sector:"未分類"}))};
}

