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
