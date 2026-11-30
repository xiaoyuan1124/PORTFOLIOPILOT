"use client";
import {useState,type ReactNode} from "react";
import {percent} from "@/lib/utils";
import {GhostButton} from "./ui";
const PAGE_SIZE=6;
export function sectorHighlights<T>(rows:readonly T[]){return rows.length<=6?[...rows]:[...rows.slice(0,3),...rows.slice(-3)];}
export function CompactSectorList<T extends {industry:string}>({title,rows,query,setQuery,heldOnly,setHeldOnly,loading,primaryLabel,primary,held,secondary,detail}:{title:string;rows:readonly T[];query:string;setQuery:(q:string)=>void;heldOnly:boolean;setHeldOnly:(value:boolean)=>void;loading:boolean;primaryLabel:string;primary:(row:T)=>number;held:(row:T)=>boolean;secondary:(row:T)=>string;detail:(row:T)=>ReactNode}){
 const [count,setCount]=useState(PAGE_SIZE);
 const [filterKey,setFilterKey]=useState("");
 const key=JSON.stringify([query,heldOnly]);
 const limit=filterKey===key?count:PAGE_SIZE;
 function changeQuery(q:string){setFilterKey(JSON.stringify([q,heldOnly]));setCount(PAGE_SIZE);setQuery(q);}
 function changeHeld(value:boolean){setFilterKey(JSON.stringify([query,value]));setCount(PAGE_SIZE);setHeldOnly(value);}
 const visible=rows.slice(0,limit);
 return <section className="space-y-2" data-testid="compact-sector-list">
  <h3 className="text-sm font-semibold">{title}</h3>
  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input className="field min-w-0" aria-label="搜尋產業" placeholder="搜尋產業" value={query} onChange={e=>changeQuery(e.target.value)}/><GhostButton type="button" aria-pressed={heldOnly} className="text-xs" onClick={()=>changeHeld(!heldOnly)}>只看持股</GhostButton></div>
  {query&&<GhostButton type="button" className="text-xs" onClick={()=>changeQuery("")}>清除搜尋</GhostButton>}
  <p className="text-xs opacity-90" role="status">顯示 {visible.length} / {rows.length} 個產業 · {primaryLabel}由高到低</p>
  {visible.map(row=>{const value=primary(row);return <details key={row.industry} className="rounded-lg border border-current/15 px-3" data-testid="compact-sector-row"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 py-2"><div className="min-w-0"><strong className="block break-words text-sm">{row.industry}{held(row)&&<span className="ml-1 text-xs font-normal">· 持股相關</span>}</strong><span className="block break-words text-xs opacity-90">{secondary(row)}</span></div><strong className={"shrink-0 text-sm tabular-nums "+(value>0?"wb-price-up":value<0?"wb-price-down":"")}>{percent(value,2)}</strong></summary><div className="space-y-1 border-t border-current/10 py-2 text-xs">{detail(row)}</div></details>;})}
  {!loading&&!rows.length&&<p className="py-4 text-center text-sm opacity-90">沒有符合目前篩選條件的產業。</p>}
  {loading&&!rows.length&&<p role="status" className="py-4 text-center text-sm">載入官方資料中…</p>}
  {visible.length<rows.length&&<GhostButton type="button" className="w-full text-xs" onClick={()=>{setFilterKey(key);setCount(limit+PAGE_SIZE);}}>顯示更多產業（剩餘 {rows.length-visible.length}）</GhostButton>}
  {limit>PAGE_SIZE&&rows.length>PAGE_SIZE&&<GhostButton type="button" className="w-full text-xs" onClick={()=>{setFilterKey(key);setCount(PAGE_SIZE);}}>收合至前六個產業</GhostButton>}
 </section>;
}
