import {INDICATOR_NAMES} from "./technical-analysis-v2";
import type {ChartPeriod} from "./workbench-chart";
export type IndicatorSetting={id:string;n:number;key:number};
export type ProChartPreferences={period:ChartPeriod;mode:"candle"|"close"|"bar";settings:IndicatorSetting[];count:number;log:boolean;showLevels:boolean};
export type SimpleChartPreferences={period:ChartPeriod;mode:"candle"|"close";count:number;mas:("ma20"|"ma60"|"ma240")[]};
export const DEFAULT_INDICATORS:IndicatorSetting[]=[{id:"ma",n:5,key:1},{id:"ma",n:20,key:2},{id:"ma",n:60,key:3},{id:"vol",n:20,key:4},{id:"macd",n:12,key:5},{id:"rsi",n:14,key:6}];
export const DEFAULT_PRO:ProChartPreferences={period:"day",mode:"candle",settings:DEFAULT_INDICATORS,count:80,log:false,showLevels:true};
export const DEFAULT_SIMPLE:SimpleChartPreferences={period:"day",mode:"candle",count:60,mas:["ma20","ma60"]};
export const CHART_KEYS={pro:"portfoliopilot:chart-pro:v1",simple:"portfoliopilot:chart-simple:v1",mode:"portfoliopilot:chart-mode:v1"} as const;
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const period=(v:unknown):ChartPeriod=>v==="week"||v==="month"?v:"day";
export function parseProPreferences(value:unknown):ProChartPreferences{
 const v=object(value);const keys=new Set<number>();
 const settings=Array.isArray(v.settings)?v.settings.slice(0,16).flatMap((entry:unknown)=>{const e=object(entry);if(typeof e.id!=="string"||!Object.hasOwn(INDICATOR_NAMES,e.id)||typeof e.n!=="number"||!Number.isInteger(e.n)||e.n<2||e.n>500||typeof e.key!=="number"||!Number.isSafeInteger(e.key)||e.key<1||e.key>100000||keys.has(e.key))return [];keys.add(e.key);return [{id:e.id,n:e.n,key:e.key}];}):DEFAULT_INDICATORS;
 return {period:period(v.period),mode:v.mode==="close"||v.mode==="bar"?v.mode:"candle",settings,count:typeof v.count==="number"&&Number.isInteger(v.count)&&v.count>=10&&v.count<=500?v.count:80,log:v.log===true,showLevels:v.showLevels!==false};
}
export function parseSimplePreferences(value:unknown):SimpleChartPreferences{
 const v=object(value);const mas=Array.isArray(v.mas)?[...new Set(v.mas.filter((m):m is SimpleChartPreferences["mas"][number]=>m==="ma20"||m==="ma60"||m==="ma240"))]:DEFAULT_SIMPLE.mas;
 return {period:period(v.period),mode:v.mode==="close"?"close":"candle",count:typeof v.count==="number"&&[30,60,120,240].includes(v.count)?v.count:60,mas};
}
export function parseChartMode(value:unknown){return value!=="simple";}
export function readChartPreference<T>(key:string,parse:(value:unknown)=>T):T{try{return parse(JSON.parse(localStorage.getItem(key)??"null"));}catch{return parse(null);}}
export function writeChartPreference(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* preferences are optional, never block research */}}
