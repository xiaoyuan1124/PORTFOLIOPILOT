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
