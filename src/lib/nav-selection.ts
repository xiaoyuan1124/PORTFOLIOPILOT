import type {NetWorthSnapshot} from "./types";
export type NavPoint={date:string;value:number};
/** Recharts may report a numeric timestamp or its string representation.
 * Only select a real observation: null gap sentinels are not valuations. */
export function navDateFromChartLabel(label:unknown,points:readonly NavPoint[]):string|null{
 if(typeof label!=="number"&&typeof label!=="string")return null;
 if(typeof label==="string"&&!/^\d{10,16}$/.test(label))return null;
 const time=Number(label);
 if(!Number.isFinite(time))return null;
 return points.find(p=>Date.parse(p.date+"T00:00:00Z")===time&&Number.isFinite(p.value))?.date??null;
}
export function navSelectionIndex(points:readonly NavPoint[],date:string|null){
 const index=date===null?-1:points.findIndex(p=>p.date===date);
 return index>=0?index:points.length-1;
}
export function navSnapshotLabel(snapshot:NetWorthSnapshot|undefined){
 if(snapshot?.origin==="reconstructed")return snapshot.inventoryBasis==="confirmed_inventory"?"歷史收盤回推（庫存已確認）":"歷史收盤回推";
 return snapshot?.provisional?"暫估（待收盤）":"";
}

/** Difference between observed records, not time-weighted investment return. */
export function navObservedChange(points:readonly NavPoint[],index:number){
 if(!Number.isInteger(index)||index<=0||index>=points.length)return null;
 const current=points[index],previous=points[index-1];
 if(!current||!previous||!Number.isFinite(current.value)||!Number.isFinite(previous.value)||current.date<=previous.date)return null;
 const days=(Date.parse(current.date+"T00:00:00Z")-Date.parse(previous.date+"T00:00:00Z"))/86_400_000;
 const amount=current.value-previous.value;
 if(!Number.isInteger(days)||days<1||!Number.isFinite(amount))return null;
 // A zero or negative starting value has no meaningful conventional growth percentage.
 const pct=previous.value>0?amount/previous.value*100:null;
 return {from:previous.date,to:current.date,days,amount,pct:pct!==null&&Number.isFinite(pct)?pct:null};
}

/** Convert a screen coordinate on the linear UTC calendar axis into a real observation.
 * Round to the nearest calendar day, not the nearest observed record: missing days
 * remain unselectable rather than silently jumping across a gap. */
export function navDateAtPosition(x:number,first:{x:number;time:number},last:{x:number;time:number},points:readonly NavPoint[]){
 if(![x,first.x,last.x,first.time,last.time].every(Number.isFinite)||last.x<=first.x||last.time<=first.time||x<first.x-1||x>last.x+1)return null;
 const fraction=Math.max(0,Math.min(1,(x-first.x)/(last.x-first.x)));
 const day=86_400_000;
 return navDateFromChartLabel(Math.round((first.time+fraction*(last.time-first.time))/day)*day,points);
}
