"use client";
import {useState} from "react";
import {readChartPreference,writeChartPreference} from "@/lib/chart-preferences";
/** Chart panels mount only after validated history arrives on the client. */
export function useChartPreference<T>(key:string,parse:(value:unknown)=>T){
 const [value,setValue]=useState(()=>readChartPreference(key,parse));
 function update(next:T){const safe=parse(next);setValue(safe);writeChartPreference(key,safe);}
 return [value,update] as const;
}
