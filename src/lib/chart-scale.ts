// Keep the scale separate from the actual values: ticks may be rounded,
 // tooltip/selected data always uses the original stored observation.
export function chartScale(values:readonly number[],target=6,minStep=0){
 const v=values.filter(Number.isFinite);
 if(!v.length)return {domain:[0,1] as [number,number],ticks:[0,1],step:1};
 const lo=Math.min(...v),hi=Math.max(...v);
 const span=hi-lo||Math.max(Math.abs(lo)*.001,minStep,0.01);
 const raw=Math.max(span/Math.max(2,target-1),minStep,1e-10);
 const magnitude=10**Math.floor(Math.log10(raw));
 const step=([1,2,2.5,5,10].find(n=>n*magnitude>=raw)??10)*magnitude;
 let bottom=Math.floor(lo/step)*step,top=Math.ceil(hi/step)*step;
 if(bottom===top){bottom-=step;top+=step;}
 const ticks=Array.from({length:Math.min(20,Math.round((top-bottom)/step)+1)},(_,i)=>Number((bottom+i*step).toPrecision(12)));
 return {domain:[ticks[0]!,ticks.at(-1)!] as [number,number],ticks,step};
}
export function formatAxis(v:number,step:number){
 const digits=Math.min(8,Math.max(0,Math.ceil(-Math.log10(step))+1));
 return v.toLocaleString("zh-TW",{maximumFractionDigits:digits});
}
export const exactMoney=(v:number)=>"NT$ "+v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
