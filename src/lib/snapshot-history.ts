import type {AppState,NetWorthSnapshot} from "./types";
import {snapshotSchema} from "./schema";
const DAY=86400000;
const ms=(date:string)=>Date.parse(date+"T00:00:00Z");
export function snapshotCoverage(rows:readonly NetWorthSnapshot[]){
 const dates=[...new Set(rows.map(s=>s.date))].sort();
 const gaps:{from:string;to:string;days:number}[]=[];
 for(let i=1;i<dates.length;i++){
  const days=Math.round((ms(dates[i]!)-ms(dates[i-1]!))/DAY)-1;
  if(days>0)gaps.push({from:new Date(ms(dates[i-1]!)+DAY).toISOString().slice(0,10),to:new Date(ms(dates[i]!)-DAY).toISOString().slice(0,10),days});
 }
 return {known:dates.length,missing:gaps.reduce((sum,g)=>sum+g.days,0),gaps};
}
export function snapshotPlot<T extends {date:string;value:number}>(rows:readonly T[]){
 const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
 const result:{date:string;time:number;value:number|null}[]=[];
 for(const r of sorted){const prev=result.at(-1);if(prev&&ms(r.date)-prev.time>DAY){const time=prev.time+DAY;result.push({date:new Date(time).toISOString().slice(0,10),time,value:null});}result.push({date:r.date,time:ms(r.date),value:r.value});}
 return result;
}
// Explicit midnight UTC ticks; numeric auto ticks may be fractional days and repeat labels.
export function snapshotDateTicks(rows:readonly {date:string}[],maxTicks=4){
 const dates=[...new Set(rows.map(r=>r.date))].sort();
 if(!dates.length)return [];
 const first=ms(dates[0]!),last=ms(dates.at(-1)!);
 const span=Math.round((last-first)/DAY),count=Math.min(Math.max(2,maxTicks),span+1);
 if(count===1)return [first];
 return Array.from({length:count},(_,i)=>first+Math.round(i*span/(count-1))*DAY);
}
export function snapshotComparisonLabel(rows:readonly NetWorthSnapshot[]){
 const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
 const last=sorted.at(-1),prior=sorted.at(-2);
 if(!last||!prior)return "尚無可比較的快照";
 return ms(last.date)-ms(prior.date)===DAY?"最近一日淨值變動":prior.date+" → "+last.date+" 淨值變動";
}
export function recoverMissingSnapshots(current:AppState,archived:AppState,today:string){
 if((current.dataMode??"personal")!==(archived.dataMode??"personal"))throw Error("示範與個人資料不可混合。");
 const existing=new Map(current.snapshots.map(s=>[s.date,s]));
 const added:NetWorthSnapshot[]=[],conflicts:string[]=[];
 let futureOrToday=0;
 for(const raw of archived.snapshots){
  const row=snapshotSchema.parse(raw);
  if(row.date>=today){futureOrToday++;continue;}
  const old=existing.get(row.date);
  if(old){if(old.total!==row.total||old.cost!==row.cost||old.gain!==row.gain||old.usdTwd!==row.usdTwd)conflicts.push(row.date);continue;}
  if(Math.abs(row.total-row.cost-row.gain)>0.02)throw Error("快照 "+row.date+" 的淨值、成本及損益不一致。");
  existing.set(row.date,row);added.push(row);
 }
 if(existing.size+(existing.has(today)?0:1)>1825)throw Error("合併超過 1,825 筆保存上限，已取消以免刪除既有資料。");
 return {state:{...current,snapshots:[...existing.values()].sort((a,b)=>a.date.localeCompare(b.date))},added:added.sort((a,b)=>a.date.localeCompare(b.date)),conflicts:conflicts.sort(),futureOrToday};
}
