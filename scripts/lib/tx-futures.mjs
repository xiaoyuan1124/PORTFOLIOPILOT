export const API="https://openapi.taifex.com.tw/v1/DailyMarketReportFut";
export const CSV="https://www.taifex.com.tw/cht/3/futDataDown";
export function isoDate(value){
 const s=String(value??"").trim().replaceAll("/","-");
 const d=/^\d{8}$/.test(s)?s.slice(0,4)+"-"+s.slice(4,6)+"-"+s.slice(6):s;
 const t=new Date(d+"T00:00:00Z");
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===d?d:null;
}
export function csvRows(text){
 const out=[];let row=[],cell="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===","){row.push(cell.trim());cell="";}else if(!quoted&&(c==="\n"||c==="\r")){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell.trim());if(row.some(Boolean))out.push(row);row=[];cell="";}else cell+=c;}
 if(cell||row.length){row.push(cell.trim());out.push(row);}
 if(quoted)throw Error("Unterminated CSV field");
 const header=out.shift()?.map(s=>s.replace(/^\uFEFF/,""))??[];
 if(!header.includes("交易日期")||!header.includes("契約"))throw Error("Unexpected TAIFEX CSV headers");
 return out.filter(row=>row.length>=header.length).map(row=>Object.fromEntries(header.map((h,i)=>[h,row[i]])));
}
const get=(r,...keys)=>keys.map(k=>r[k]).find(v=>v!==undefined&&v!==null);
const positive=v=>{const s=String(v??"").trim().replaceAll(",","");const n=Number(s);return s&&Number.isFinite(n)&&n>0?n:null;};
export function parseTx(rows,latest){
 const groups=new Map();
 for(const r of rows){
  const code=String(get(r,"Contract","契約")??"").trim();
  const session=String(get(r,"TradingSession","交易時段")??"").trim();
  const month=String(get(r,"ContractMonth(Week)","到期月份(週別)","到期月份（週別）","到期月份")??"").trim();
  const date=isoDate(get(r,"Date","交易日期"));
  const close=positive(get(r,"Last","收盤價"));
  if(code!=="TX"||!["一般","一般交易時段","Regular","Regular Trading Session"].includes(session)||!/^\d{6}$/.test(month)||!date||date>latest||month<date.slice(0,7).replace("-","")||!close)continue;
  const expiry=isoDate(get(r,"ExpirationDate","契約到期日"));
  if(expiry&&expiry<=date)continue;
  const key=date+":"+month;const prior=groups.get(key);
  if(prior!==undefined&&prior?.close!==close)groups.set(key,null);else if(prior===undefined)groups.set(key,{date,contract:month,close});
 }
 const result=new Map();
 for(const row of groups.values()){if(!row)continue;const prev=result.get(row.date);if(!prev||row.contract<prev.contract)result.set(row.date,row);}
 return [...result.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function mergeTx(oldRows,newRows,limit=260){
 const m=new Map();
 for(const row of [...oldRows,...newRows]){if(!isoDate(row.date)||!/^\d{6}$/.test(row.contract)||!Number.isFinite(row.close)||row.close<=0)throw Error("Invalid TX cached observation");m.set(row.date,row);}
 return [...m.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-limit);
}

// The daily report is a second official source when the monthly CSV gateway
// is unavailable. Do not parse a night report, a spread table, or a date
// silently substituted by the site.
export const DAILY="https://www.taifex.com.tw/cht/3/futDailyMarketExcel";
function cellText(html){return html.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim();}
export function parseTxDailyHtml(html,date){
 if(!isoDate(date))throw Error("Invalid requested TX date");
 const text=cellText(html);
 const header=text.match(/日期\s*[:：]\s*(\d{4}\/\d{1,2}\/\d{1,2})/);
 const normalizeSlash=s=>s.split("/").map((v,i)=>i?v.padStart(2,"0"):v).join("-");
 if(!header||normalizeSlash(header[1])!==date||!text.includes("一般交易時段行情表")||/盤後交易時段行情表/.test(text))throw Error("TX daily date/session mismatch");
 const rows=[];
 for(const table of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)){
  const trs=[...table[0].matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].map(row=>[...row[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>cellText(c[1])));
  const h=trs.find(r=>r.some(c=>c.replace(/\s/g,"")==="契約")&&r.some(c=>c.replace(/\s/g,"")==="最後成交價")&&r.some(c=>c.includes("結算價")));
  if(!h)continue;
  const contract=h.findIndex(c=>c.replace(/\s/g,"")==="契約"),month=h.findIndex(c=>c.replace(/\s/g,"").includes("到期月份")),close=h.findIndex(c=>c.replace(/\s/g,"")==="最後成交價");
  if(Math.min(contract,month,close)<0)continue;
  for(const r of trs){if(r[contract]==="TX")rows.push({Date:date,Contract:"TX","ContractMonth(Week)":r[month],TradingSession:"一般",Last:r[close]});}
 }
 const points=parseTx(rows,date);
 if(points.length!==1)throw Error("TX daily report contains no verified monthly close");
 return points;
}
