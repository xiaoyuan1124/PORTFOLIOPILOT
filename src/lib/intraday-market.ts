import {validDate} from "./stock-decision";

export type IntradayInstrument="TAIEX"|"TX";
export type IntradayPoint={time:string;value:number};
export type IntradaySeries={instrument:IntradayInstrument;date:string;contract:string|null;session:"regular";points:IntradayPoint[]};

/** Normalized observation boundary only; no source fetch or guessed values. */
export function validateIntradaySeries(raw:unknown,asOfDate:string):IntradaySeries|null{
 if(!raw||typeof raw!=="object"||!validDate(asOfDate))return null;
 const s=raw as Partial<IntradaySeries>;
 if((s.instrument!=="TAIEX"&&s.instrument!=="TX")||typeof s.date!=="string"||!validDate(s.date)||s.date>asOfDate||s.session!=="regular")return null;
 if(s.instrument==="TAIEX"?s.contract!==null:typeof s.contract!=="string"||!/^\d{4}(0[1-9]|1[0-2])$/.test(s.contract))return null;
 if(!Array.isArray(s.points)||!s.points.length)return null;
 const start=s.instrument==="TAIEX"?"09:00:00":"08:45:00",end=s.instrument==="TAIEX"?"13:30:00":"13:45:00";
 const points:IntradayPoint[]=[];
 for(const p of s.points){
  if(!p||typeof p.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(p.time)||p.time<start||p.time>end||typeof p.value!=="number"||!Number.isFinite(p.value)||p.value<=0)return null;
  const previous=points.at(-1);
  if(previous&&p.time<previous.time)return null;
  if(previous&&p.time===previous.time){if(p.value!==previous.value)return null;continue;}
  points.push({time:p.time,value:p.value});
 }
 return {instrument:s.instrument,date:s.date,contract:s.contract??null,session:"regular",points};
}

export function secondsSinceMidnight(time:string){const [h,m,s]=time.split(":").map(Number);return h!*3600+m!*60+s!;}

/** Return observed points plus null gap markers for plotting with connectNulls=false.
 * The caller must choose a maximum gap based on the verified source cadence.
 */
export function intradayPlot(series:IntradaySeries,maxGapSeconds:number,bucketSeconds?:number):{time:number;value:number|null;observedTime:string|null}[]{
 if(!Number.isFinite(maxGapSeconds)||maxGapSeconds<=0||(bucketSeconds!==undefined&&(!Number.isInteger(bucketSeconds)||bucketSeconds<=0)))throw Error("Invalid source gap threshold");
 const plot:{time:number;value:number|null;observedTime:string|null}[]=[];
 for(const p of series.points){
  const time=secondsSinceMidnight(p.time),prev=plot.at(-1);
  if(prev&&(time-prev.time>maxGapSeconds||(bucketSeconds!==undefined&&Math.floor(time/bucketSeconds)-Math.floor(prev.time/bucketSeconds)>1)))plot.push({time:prev.time+(time-prev.time)/2,value:null,observedTime:null});
  plot.push({time,value:p.value,observedTime:p.time});
 }
 return plot;
}

/** Screen position -> nearest real observation; a missing interval is not a price.
 * Only select within half the source gap threshold and within the observed range.
 */
export function intradayTimeAtPosition(x:number,first:{x:number;time:number},last:{x:number;time:number},points:readonly IntradayPoint[],maxGapSeconds:number,bucketSeconds?:number):string|null{
 if(![x,first.x,last.x,first.time,last.time,maxGapSeconds].every(Number.isFinite)||last.x<=first.x||last.time<=first.time||maxGapSeconds<=0||x<first.x-1||x>last.x+1||!points.length)return null;
 const time=first.time+Math.max(0,Math.min(1,(x-first.x)/(last.x-first.x)))*(last.time-first.time);
 const earliest=secondsSinceMidnight(points[0]!.time),latest=secondsSinceMidnight(points.at(-1)!.time);
 // A touch coordinate is quantized to screen pixels. Permit only half a pixel
 // of rounding at the first/last actual point, never extrapolate a price.
 const edgeTolerance=Math.min(maxGapSeconds/2,Math.max(.5,(last.time-first.time)/(last.x-first.x)/2));
 if(time<earliest-edgeTolerance||time>latest+edgeTolerance)return null;
 let lo=0,hi=points.length-1;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(secondsSinceMidnight(points[mid]!.time)<time)lo=mid+1;else hi=mid;}
 const after=points[lo]!,before=points[Math.max(0,lo-1)]!;
 if(bucketSeconds!==undefined){
  if(!Number.isInteger(bucketSeconds)||bucketSeconds<=0)return null;
  const bucket=Math.floor(time/bucketSeconds);
  if(![before,after].some(p=>Math.floor(secondsSinceMidnight(p.time)/bucketSeconds)===bucket))return null;
 }
 const nearest=Math.abs(secondsSinceMidnight(before.time)-time)<=Math.abs(secondsSinceMidnight(after.time)-time)?before:after;
 return Math.abs(secondsSinceMidnight(nearest.time)-time)<=maxGapSeconds/2?nearest.time:null;
}

/** Lock to the dominant gesture after a small dead zone. Vertical swipes belong to the page. */
export function intradayGesture(dx:number,dy:number):"pending"|"scrub"|"scroll"{
 if(!Number.isFinite(dx)||!Number.isFinite(dy))return "scroll";
 if(Math.hypot(dx,dy)<=10)return "pending";
 return Math.abs(dx)>Math.abs(dy)*1.25?"scrub":"scroll";
}
