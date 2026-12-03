// Retry dates with missing market-wide candles, or security-level holes
// inside observed listing history. Never fill a suspension or invent a bar.
// Bounded oldest-first batches, with rotation through persistent gaps.
export function historyRepairDates(buckets,calendar,cutoff,end,previousAttempts={},limit=8){
 const sessions=[...new Set(calendar)].filter(d=>d>=cutoff&&d<=end).sort();
 const suspect=new Map();
 for(const bucket of buckets){
  for(const security of Object.values(bucket?.securities??{})){
   const points=(security.points??[]).map(p=>p[0]).sort();
   if(points.length<2)continue;
   const seen=new Set(points),candles=new Set((security.candles??[]).map(c=>c[0]));
   for(const date of sessions){
    if(date<points[0]||date>points.at(-1))continue;
    if(!seen.has(date)||!candles.has(date))suspect.set(date,(suspect.get(date)??0)+1);
   }
  }
 }
 return [...suspect].sort((a,b)=>(previousAttempts[a[0]]??"").localeCompare(previousAttempts[b[0]]??"")||b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,limit).map(x=>x[0]);
}

// Extend the actual observed coverage, not the metadata alone. Pick nearest
// missing historical sessions and rotate failed attempts. No prelisting bars.
export function historyExtensionDates(buckets,calendar,cutoff,end,attempts={},limit=8){
 const observed=new Set();
 for(const b of buckets)for(const s of Object.values(b?.securities??{}))for(const p of s.points??[])observed.add(p[0]);
 return [...new Set(calendar)].filter(d=>d>=cutoff&&d<=end&&!observed.has(d)).sort((a,b)=>String(attempts[a]??"").localeCompare(String(attempts[b]??""))||b.localeCompare(a)).slice(0,limit);
}

// Prefer high-yield missing real OHLCV and dates where either venue is absent.
// Never infer prelisting or suspension from market calendar; interior holes are
// lower-priority candidates, not a promise that the stock traded that day.
export function planHistoryBackfill(buckets,calendar,cutoff,end,attempts={},limit=24){
 const dates=[...new Set(calendar)].filter(d=>d>=cutoff&&d<=end).sort();
 const sessions=new Set(dates),venues=["TWSE","TPEx"];
 const observed=Object.fromEntries(venues.map(v=>[v,new Map()]));
 const missing=new Map(),holes=new Map();
 for(const b of buckets){
  if(!venues.includes(b.market))continue;
  for(const s of Object.values(b.securities??{})){
   const points=(s.points??[]).map(p=>p[0]).filter(d=>sessions.has(d)).sort();
   if(!points.length)continue;
   const seen=new Set(points),candles=new Set((s.candles??[]).map(c=>c[0]));
   for(const d of seen){observed[b.market].set(d,(observed[b.market].get(d)??0)+1);if(!candles.has(d))missing.set(d,(missing.get(d)??0)+1);}
   for(const d of dates)if(d>=points[0]&&d<=points.at(-1)&&!seen.has(d))holes.set(d,(holes.get(d)??0)+1);
  }
 }
 const compare=(a,b)=>String(attempts[a]??"").localeCompare(String(attempts[b]??""));
 const extension=dates.filter(d=>venues.some(v=>!observed[v].has(d))).sort((a,b)=>compare(a,b)||b.localeCompare(a));
 const completeMissing=dates.filter(d=>missing.has(d)&&!extension.includes(d)).sort((a,b)=>compare(a,b)||(missing.get(b)??0)-(missing.get(a)??0)||b.localeCompare(a));
 const interior=dates.filter(d=>holes.has(d)&&!extension.includes(d)&&!missing.has(d)).sort((a,b)=>compare(a,b)||(holes.get(b)??0)-(holes.get(a)??0)||b.localeCompare(a));
 const n=Math.max(0,Math.trunc(limit)), chosenExtension=extension.slice(0,Math.ceil(n/2));
 const chosenRepair=completeMissing.slice(0,n-chosenExtension.length);
 const selected=new Set([...chosenExtension,...chosenRepair]);
 for(const d of [...extension,...completeMissing,...interior]){if(selected.size>=n)break;selected.add(d);}
 return {extensionDates:[...selected].filter(d=>extension.includes(d)),repairDates:[...selected].filter(d=>!extension.includes(d)),summary:{marketMissingDates:extension.length,missingCandleDates:completeMissing.length,possibleInteriorGapDates:interior.length,missingCandles:[...missing.values()].reduce((a,b)=>a+b,0)}};
}
