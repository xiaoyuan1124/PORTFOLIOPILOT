"use client";
import {useState,type ReactNode} from "react";
import {ChevronDown} from "lucide-react";
import {Card,CardContent,GhostButton} from "./ui";
type RankRow={id:string;title:string;subtitle:string;held:boolean;value:number;valueText:string;detail:ReactNode};
export function SectorRankList({title,metric,rows,loading}:{title:string;metric:string;rows:RankRow[];loading:boolean}){
 const [all,setAll]=useState(false);
 const shown=all?rows:rows.slice(0,6);
 return <Card><CardContent className="space-y-2 p-3" data-testid="sector-rank-list">
  <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{title}</h3><p className="text-xs">共 {rows.length} 個 · {metric}</p></div>
  {loading&&<p role="status" className="text-xs">讀取官方資料中…</p>}
  {!loading&&!rows.length&&<p className="py-2 text-xs">沒有符合條件的產業。</p>}
  {shown.map(row=><details key={row.id} data-testid="sector-rank-row" className="border-t border-current/15"><summary className="group flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2 marker:hidden"><div className="min-w-0"><strong className="block break-words text-sm">{row.title}</strong><span className="block text-xs opacity-90">{row.subtitle}{row.held?" · 持股相關":""}</span></div><strong className={"shrink-0 text-sm tabular-nums "+(row.value>0?"wb-price-up":row.value<0?"wb-price-down":"")}>{row.valueText}</strong><ChevronDown aria-hidden="true" size={15} className="shrink-0 group-open:rotate-180"/></summary><div className="pb-2">{row.detail}</div></details>)}
  {rows.length>6&&<GhostButton className="w-full text-xs" type="button" aria-expanded={all} onClick={()=>setAll(v=>!v)}>{all?"收合為前六個":"顯示全部 "+rows.length+" 個產業"}</GhostButton>}
 </CardContent></Card>;
}
