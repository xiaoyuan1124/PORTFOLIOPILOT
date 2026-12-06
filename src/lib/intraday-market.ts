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
export function intradayPlot(series:IntradaySeries,maxGapSeconds:number):{time:number;value:number|null;observedTime:string|null}[]{
 if(!Number.isFinite(maxGapSeconds)||maxGapSeconds<=0)throw Error("Invalid source gap threshold");
 const plot:{time:number;value:number|null;observedTime:string|null}[]=[];
 for(const p of series.points){
  const time=secondsSinceMidnight(p.time),prev=plot.at(-1);
  if(prev&&time-prev.time>maxGapSeconds)plot.push({time:prev.time+(time-prev.time)/2,value:null,observedTime:null});
  plot.push({time,value:p.value,observedTime:p.time});
 }
 return plot;
}
