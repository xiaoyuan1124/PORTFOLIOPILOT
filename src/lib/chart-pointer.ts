/** Select an observed bar, never interpolate dates or prices. */
export function observedBarIndex(x:number,start:number,end:number,count:number):number{
 if(!Number.isFinite(x)||!Number.isFinite(start)||!Number.isFinite(end)||!Number.isSafeInteger(count)||count<1||end<=start)return -1;
 return Math.max(0,Math.min(count-1,Math.floor((x-start)/(end-start)*count)));
}
