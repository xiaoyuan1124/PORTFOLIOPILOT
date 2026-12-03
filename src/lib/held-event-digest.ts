import type {Holding} from "./types";
import type {MaterialEventCache,MaterialEventRow,MaterialEventSummaryCache,MaterialEventSummaryRow} from "./material-events-data";
import {twSecurityKey} from "./research-holdings";
function taipeiDay(value:string):string|null{
 if(!value||!/(Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const d=new Date(value);if(!Number.isFinite(d.getTime()))return null;
 return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
}
export function heldEventDigest(cache:MaterialEventCache|MaterialEventSummaryCache|null,holdings:readonly Holding[],today:string){
 const known=new Set<string>(),markets=new Set<"TWSE"|"TPEx">();let unknown=0;
 for(const h of holdings){if(h.market!=="TW"||h.type==="cash"||!Number.isFinite(h.quantity)||h.quantity<=0)continue;
  if(h.priceSource==="TWSE"||h.priceSource==="TPEx"){known.add(twSecurityKey(h.priceSource,h.symbol));markets.add(h.priceSource);}else unknown++;
 }
 const seeded=!cache||cache.generatedAt.startsWith("1970-01-01");
 const sourceDates=[...markets].map(m=>({market:m,day:cache?.sources.filter(s=>s.market===m).map(s=>taipeiDay(s.fetchedAt)).filter((x):x is string=>!!x&&x<=today).sort().at(-1)??null}));
 const seen=new Set<string>();const rows:(MaterialEventRow|MaterialEventSummaryRow)[]=[];
 for(const row of seeded?[]:cache!.rows){if(row.publishedDate>today||!known.has(twSecurityKey(row.market,row.code)))continue;
  const key="eventId" in row?String(row.eventId):JSON.stringify([row.market,row.code,row.publishedDate,row.publishedTime,row.subject,row.detail]);if(seen.has(key))continue;seen.add(key);rows.push(row);
 }
 rows.sort((a,b)=>b.publishedDate.localeCompare(a.publishedDate)||b.publishedTime.localeCompare(a.publishedTime)||a.code.localeCompare(b.code));
 const todayRows=rows.filter(r=>r.publishedDate===today);
 const complete=!seeded&&!cache?.offlineFallback&&unknown===0&&known.size>0&&sourceDates.every(x=>x.day===today);
 return {todayRows,preview:(todayRows.length?todayRows:rows).slice(0,3),knownCount:known.size,unknown,sourceDates,complete,seeded,latestDate:rows[0]?.publishedDate??null};
}
