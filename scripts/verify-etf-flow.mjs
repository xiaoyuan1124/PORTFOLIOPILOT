import {readFile} from "node:fs/promises";
import {dealerNet} from "./lib/institutional-dealer.mjs";
const q=JSON.parse(await readFile("public/data/tw-quotes.json","utf8"));
const b=JSON.parse(await readFile("public/data/tw-benchmarks.json","utf8"));
const latest=q.quotes.filter(r=>r.market==="TWSE").map(r=>r.date).sort().at(-1);
const dates=b.benchmarks.find(s=>s.id==="TWSE:TAIEX-PRICE").points.map(p=>p.date).filter(d=>d<=latest).sort().slice(-10);
if(dates.length!==10||dates.at(-1)!==latest)throw Error("Cannot align 10 official sessions");
const codes=["0050","009816","00412A","00418A"],totals=Object.fromEntries([...codes,"00411A"].map(c=>[c,{foreign:0,trust:0,dealer:0,n:0}]));
const int=v=>{const s=String(v??"").replaceAll(",","").trim();return /^[-+]?\d+$/.test(s)?Number(s):NaN;};
async function request(url,label){
 let last;
 for(let attempt=0;attempt<3;attempt++){
  try{const r=await fetch(url,{headers:{"user-agent":"Mozilla/5.0 PortfolioPilot/official-data-verification",accept:"application/json,text/plain,*/*"},signal:AbortSignal.timeout(22000)});if(!r.ok){const err=Error(label+" HTTP "+r.status);if([401,403,429].includes(r.status))throw err;last=err;}else return await r.json();}catch(e){last=e;if(/HTTP (401|403|429)/.test(String(e)))throw e;}
  console.warn(label+" attempt "+(attempt+1)+": "+String(last));if(attempt<2)await new Promise(r=>setTimeout(r,1200*(attempt+1)));
 }
 throw Error(label+": "+String(last));
}
for(const date of dates){
 console.log("Verify TWSE session",date);
 const u="https://www.twse.com.tw/rwd/zh/fund/T86?date="+date.replaceAll("-","")+"&selectType=ALLBUT0999&response=json";
 const p=await request(u,"TWSE "+date);if(p.stat!=="OK")throw Error("Official data not OK "+date);
 const f=p.fields.findIndex(x=>x.includes("外陸資買賣超股數")&&x.includes("不含")),t=p.fields.findIndex(x=>x==="投信買賣超股數");
 if(f<0||t<0)throw Error("Official fields changed");
 for(const code of codes){const match=p.data.filter(row=>String(row[0]).trim()===code);if(match.length!==1){console.warn("Missing official ETF",date,code);continue;}const row=match[0],foreign=int(row[f]),trust=int(row[t]),dealer=dealerNet(p.fields,row,foreign,trust);if(!Number.isSafeInteger(foreign)||!Number.isSafeInteger(trust)||dealer===null)throw Error("Unverified ETF "+date+" "+code);if(date===latest)console.log(date,code,"foreign",foreign,"trust",trust,"dealer",dealer);const a=totals[code];a.foreign+=foreign;a.trust+=trust;a.dealer+=dealer;a.n++;}
 await new Promise(r=>setTimeout(r,1000));
}
// 00411A trades on TPEx, not TWSE. Query the actual market for every session.
for(const day of dates){
 const roc=(Number(day.slice(0,4))-1911)+"/"+day.slice(5).replaceAll("-","/");
 const p=await request("https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=AL&date="+encodeURIComponent(roc)+"&response=json","TPEx "+day);
 const table=(p.tables??[]).find(t=>String(t.title??"").includes("三大法人")&&Array.isArray(t.data));
 if(!table||table.fields?.length!==24||table.fields[23]!=="三大法人買賣超股數合計")throw Error("Unexpected TPEx institutional schema");
 const match=table.data.filter(row=>String(row[0]).trim()==="00411A");
 if(match.length!==1)throw Error("Missing TPEx ETF 00411A "+day);
 const row=match[0],foreign=int(row[4]),trust=int(row[13]),own=int(row[16]),hedge=int(row[19]),dealer=int(row[22]),total=int(row[23]);
 // Independently check the total and the dealer components, not merely subtract.
 if(![foreign,trust,own,hedge,dealer,total].every(Number.isSafeInteger)||own+hedge!==dealer||foreign+trust+dealer!==total||dealerNet(table.fields,row,foreign,trust)!==dealer)throw Error("TPEx institutional arithmetic mismatch "+day);
 const a=totals["00411A"];a.foreign+=foreign;a.trust+=trust;a.dealer+=dealer;a.n++;
 if(day===latest)console.log("TPEx",day,"00411A",foreign,trust,dealer);
 await new Promise(r=>setTimeout(r,1000));
}
console.log("Verified 10 sessions",dates[0],dates.at(-1),JSON.stringify(totals));
for(const code of [...codes,"00411A"])if(totals[code].n!==10)throw Error("Missing complete 10 sessions: "+code);
