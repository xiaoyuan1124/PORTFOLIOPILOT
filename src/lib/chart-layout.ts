/** Coordinate system in rendered CSS pixels; never changes price observations. */
export function chartLayout(width:number,professional=false){
 const w=Math.max(200,Math.min(2400,Number.isFinite(width)?Math.floor(width):320));
 const left=8,right=w-(w<420?72:86),height=professional?(w<480?280:350):(w<480?246:300);
 return {width:w,left,right,height,font:12,tickCount:w<420?4:6,dateCount:w<420?2:4};
}
export function chartDateIndices(count:number,limit:number){if(!Number.isInteger(count)||count<=0)return [];const n=Math.max(2,Math.floor(limit));return [...new Set(Array.from({length:Math.min(count,n)},(_,i)=>Math.round(i*(count-1)/Math.max(1,Math.min(count,n)-1))))];}
