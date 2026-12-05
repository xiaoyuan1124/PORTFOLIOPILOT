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
