// Point-in-time, equal-stock-weight sector research on current official company
// classifications. No historical constituent or total-return claims.
const positive=n=>typeof n==="number"&&Number.isFinite(n)&&n>0;
const key=(m,c)=>m+":"+c;
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2:null;};
const ret=(a,b)=>(b/a-1)*100;
function unique(items,getKey){
 const m=new Map();for(const row of items){const k=getKey(row);m.set(k,m.has(k)?null:row);}return m;
}
export function calculateSectorRotation({quotes,revenue,benchmark,index,buckets,archive,today}){
 const asOf=index.endDate;
 if(!asOf||asOf>today||benchmark?.asOf!==asOf)throw Error("Benchmark and history dates not aligned");
 const bm=unique(benchmark.points.filter(p=>p.date<=asOf),p=>p.date);
 const dates=[...bm.keys()].sort().slice(-21);
 if(dates.length!==21||dates.at(-1)!==asOf||dates.some(d=>!positive(bm.get(d)?.value)))throw Error("Missing or conflicting benchmark dates");
 const bmReturn=(a,b)=>ret(bm.get(dates[a]).value,bm.get(dates[b]).value);
 const bm5=bmReturn(15,20),bm20=bmReturn(0,20),bmPrev5=bmReturn(10,15);
 // The closing-quote snapshot can advance one exchange before the other.
 // Never mix dates: for a newer snapshot only, use the matching dated official
 // history candle, never the newer quote as the earlier closing price.
 const historicalCloseMarkets=new Set();
 for(const m of ["TWSE","TPEx"]){
  const marketQuotes=quotes.quotes.filter(q=>q.market===m&&q.date<=today);
  const latest=marketQuotes.map(q=>q.date).sort().at(-1);
  if(latest===asOf)continue;
  if(latest>asOf&&index.tradingDates?.includes(asOf)&&index.sources?.some(s=>s.market===m)){
   if(!marketQuotes.some(q=>q.date===asOf))historicalCloseMarkets.add(m);
   continue;
  }
  throw Error(m+" quote date mismatch");
 }
 const period=revenue.rows.map(r=>r.period).sort().at(-1);
 const companies=unique(revenue.rows.filter(r=>r.period===period&&r.industry?.trim()&&!["未分類","其他","其它"].includes(r.industry.trim())),r=>key(r.market,r.code));
 const closing=unique(quotes.quotes.filter(q=>q.date===asOf),q=>key(q.market,q.code));
 const history=new Map();
 for(const b of buckets){
  if(b.generatedAt!==index.generatedAt)throw Error("Inconsistent history generation");
  for(const [code,s] of Object.entries(b.securities??{})){const k=key(b.market,code);history.set(k,history.has(k)?null:s);}
 }
 const failed=new Set((index.failed??[]).map(x=>key(x.market,x.date)));
 const flowDays=unique(archive?.days??[],d=>d.date);
 const dayRows=new Map(dates.slice(1).map(date=>[date,unique(flowDays.get(date)?.rows??[],r=>key(r[0],r[1]))]));
 const sectors=new Map();
 for(const [k,c] of companies){
  if(!c)continue;
  const industry=c.industry.trim();
  const s=sectors.get(industry)??{industry,universe:0,prices:[],f5:[],f20:[]};sectors.set(industry,s);s.universe++;
  const h=history.get(k),q=closing.get(k);
  if(!h)continue;
  const p=unique(h.points??[],r=>r[0]);
  const candles=unique(h.candles??[],r=>r[0]);
  const close=historicalCloseMarkets.has(c.market)?candles.get(asOf)?.[4]:q?.close;
  if(!positive(close)||dates.some(d=>!positive(p.get(d)?.[1])||failed.has(key(c.market,d)))||p.get(asOf)[1]!==close)continue;
  const price=i=>p.get(dates[i])[1];
  const r5=ret(price(15),price(20)),r20=ret(price(0),price(20)),prev5=ret(price(10),price(15));
  s.prices.push({r5,r20,momentum:(r5-bm5)-(prev5-bmPrev5)});
  for(const n of [5,20]){
   let f=0,t=0,volume=0,valid=true;
   for(const d of dates.slice(-n)){
    const row=dayRows.get(d)?.get(k),bar=candles.get(d);
    if(!row||!bar||!Number.isSafeInteger(row[2])||!Number.isSafeInteger(row[3])||!Number.isSafeInteger(bar[5])||bar[5]<=0||bar[4]!==p.get(d)[1]||Math.abs(row[2])>bar[5]||Math.abs(row[3])>bar[5]){valid=false;break;}
    f+=row[2];t+=row[3];volume+=bar[5];
   }
   if(valid&&volume>0)s[n===5?"f5":"f20"].push({foreign:f/volume*100,trust:t/volume*100});
  }
 }
 const summarize=(rows,total)=>({sample:rows.length,foreignPct:rows.length>=5&&rows.length/total>=.6?median(rows.map(r=>r.foreign)):null,trustPct:rows.length>=5&&rows.length/total>=.6?median(rows.map(r=>r.trust)):null});
 const rows=[...sectors.values()].map(s=>{
  const n=s.prices.length,valid=n>=5&&n/s.universe>=.6;
  const r5=valid?median(s.prices.map(r=>r.r5)):null,r20=valid?median(s.prices.map(r=>r.r20)):null,momentum=valid?median(s.prices.map(r=>r.momentum)):null;
  const relative20=r20===null?null:r20-bm20;
  return {industry:s.industry,universe:s.universe,sample:n,return5:r5,return20:r20,relative20,momentum,quadrant:relative20===null||momentum===null?null:relative20>=0?(momentum>=0?"leading":"weakening"):(momentum>=0?"improving":"lagging"),flow5:summarize(s.f5,s.universe),flow20:summarize(s.f20,s.universe)};
 }).sort((a,b)=>(b.relative20??-Infinity)-(a.relative20??-Infinity)||a.industry.localeCompare(b.industry,"zh-Hant"));
 if(!rows.some(r=>r.quadrant))throw Error("No sector meets verified history coverage");
 return {version:1,asOf,historyGeneration:index.generatedAt,classificationPeriod:period,benchmark5:bm5,benchmark20:bm20,archiveAsOf:archive?.days?.map(d=>d.date).sort().at(-1)??null,rows};
}
